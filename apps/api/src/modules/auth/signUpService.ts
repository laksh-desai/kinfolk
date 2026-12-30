import { Prisma, type User } from '@prisma/client';
import type { SignUpInput } from '@kinfolk/shared/schemas/auth';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createHmac, randomUUID } from 'node:crypto';
import { COOKIE, baseCookie } from '../../lib/cookies';
import { deriveKey, hashPassword, randomOtp, safeEqual, signToken, verifyToken } from '../../lib/crypto';
import type { AppDeps } from '../../lib/deps';
import { AppError, ConflictError, ValidationError } from '../../lib/errors';

const CODE_TTL_MS = 30 * 60_000;
const MAX_ATTEMPTS = 5;
const MAX_SENDS = 5;

const WRONG_CODE = "That code isn't right. Check the email, or send a new code.";
const TOO_MANY_ATTEMPTS = 'Too many incorrect codes. Send a new code and try that one.';
const EXPIRED = 'This code has expired. Create your account again to get a new one.';

interface SignUpFlow {
  pid: string;
  exp: number;
}

const cookiePath = '/api/auth/signup';

function flowKey(deps: AppDeps): Buffer {
  return deriveKey(deps.env.SESSION_SECRET, 'sign-up-flow');
}

function codeHash(deps: AppDeps, pendingId: string, code: string): string {
  return createHmac('sha256', deriveKey(deps.env.SESSION_SECRET, 'sign-up-code'))
    .update(`${pendingId}:${code}`)
    .digest('base64url');
}

function setFlowCookie(deps: AppDeps, reply: FastifyReply, flow: SignUpFlow): void {
  reply.setCookie(COOKIE.signUp, signToken(flowKey(deps), flow), {
    ...baseCookie(deps.env),
    sameSite: 'strict',
    path: cookiePath,
    maxAge: Math.floor((flow.exp - deps.now().getTime()) / 1000),
  });
}

function readFlow(deps: AppDeps, request: FastifyRequest): SignUpFlow | null {
  const raw = request.cookies[COOKIE.signUp];
  return raw ? verifyToken<SignUpFlow>(flowKey(deps), raw, deps.now().getTime()) : null;
}

async function readPending(deps: AppDeps, request: FastifyRequest) {
  const flow = readFlow(deps, request);
  const pending = flow ? await deps.prisma.pendingSignUp.findUnique({ where: { id: flow.pid } }) : null;
  return pending && pending.expiresAt > deps.now() ? pending : null;
}

function emailTaken(): ConflictError {
  const message = 'An account with this email already exists. Sign in instead.';
  return new ConflictError(message, 'email_taken', { email: message });
}

/**
 * The person typed the name, so it is left out: anyone could otherwise have us send their words to
 * someone else's inbox. A failed send is said plainly, because without the email they are stuck.
 */
async function sendCode(deps: AppDeps, request: FastifyRequest, to: string, code: string): Promise<void> {
  try {
    await deps.mailer.send({
      to,
      subject: `Your Mango Enterprises confirmation code: ${code}`,
      text: [
        'Hello,',
        '',
        `Your code to finish creating your Mango Enterprises account is ${code}.`,
        'It expires in 30 minutes. If you did not ask for this, you can ignore this email —',
        'no account has been created.',
      ].join('\n'),
    });
  } catch (error) {
    // The provider's message can quote the address, so only its codes are logged.
    const { code: reason, responseCode } = error as { code?: unknown; responseCode?: unknown };
    request.log.error({ reason, responseCode }, 'sign-up confirmation email failed');
    throw new AppError(
      502,
      'mail_failed',
      "We couldn't send your confirmation email, so your account isn't created yet. Please try again in a few minutes.",
    );
  }
}

/** Holds the details and emails a code. No account exists until `confirmSignUp` (ADR 049). */
export async function startSignUp(
  deps: AppDeps,
  request: FastifyRequest,
  reply: FastifyReply,
  input: Required<SignUpInput>,
): Promise<void> {
  if (await deps.prisma.user.findUnique({ where: { email: input.email } })) throw emailTaken();
  const id = randomUUID();
  const code = randomOtp();
  const now = deps.now();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS);
  const passwordHash = await hashPassword(input.password);
  await deps.prisma.$transaction([
    // Abandoned sign-ups hold a password hash, so they do not linger.
    deps.prisma.pendingSignUp.deleteMany({ where: { expiresAt: { lte: now } } }),
    deps.prisma.pendingSignUp.create({
      data: {
        id,
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        passwordHash,
        codeHash: codeHash(deps, id, code),
        expiresAt,
        createdAt: now,
      },
    }),
  ]);
  await sendCode(deps, request, input.email, code);
  setFlowCookie(deps, reply, { pid: id, exp: expiresAt.getTime() });
}

/** The address is echoed only to the browser that typed it, so a typo can be spotted. */
export async function signUpStatus(
  deps: AppDeps,
  request: FastifyRequest,
): Promise<{ stage: 'none' } | { stage: 'pending'; email: string }> {
  const pending = await readPending(deps, request);
  return pending ? { stage: 'pending', email: pending.email } : { stage: 'none' };
}

export async function resendSignUpCode(deps: AppDeps, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const pending = await readPending(deps, request);
  if (!pending) throw new ValidationError(EXPIRED);
  const code = randomOtp();
  const expiresAt = new Date(deps.now().getTime() + CODE_TTL_MS);
  const updated = await deps.prisma.pendingSignUp.updateMany({
    where: { id: pending.id, sendCount: { lt: MAX_SENDS } },
    data: { codeHash: codeHash(deps, pending.id, code), attempts: 0, sendCount: { increment: 1 }, expiresAt },
  });
  if (updated.count === 0) {
    throw new ValidationError('We’ve sent several codes already. Check your spam folder, or create your account again.');
  }
  await sendCode(deps, request, pending.email, code);
  setFlowCookie(deps, reply, { pid: pending.id, exp: expiresAt.getTime() });
}

export async function confirmSignUp(
  deps: AppDeps,
  request: FastifyRequest,
  reply: FastifyReply,
  code: string,
): Promise<User> {
  const pending = await readPending(deps, request);
  if (!pending) throw new ValidationError(EXPIRED, { code: EXPIRED });

  // Counted before the code is compared, in one statement, so parallel guesses can't share a try.
  const counted = await deps.prisma.pendingSignUp.updateMany({
    where: { id: pending.id, attempts: { lt: MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count === 0) throw new ValidationError(TOO_MANY_ATTEMPTS, { code: TOO_MANY_ATTEMPTS });
  if (!safeEqual(codeHash(deps, pending.id, code), pending.codeHash)) {
    throw new ValidationError(WRONG_CODE, { code: WRONG_CODE });
  }

  try {
    const user = await deps.prisma.$transaction(async (tx) => {
      const { count } = await tx.pendingSignUp.deleteMany({ where: { id: pending.id } });
      if (count === 0) throw new ValidationError(EXPIRED, { code: EXPIRED });
      const { email, firstName, lastName, passwordHash } = pending;
      return tx.user.create({ data: { email, firstName, lastName, passwordHash } });
    });
    reply.clearCookie(COOKIE.signUp, { ...baseCookie(deps.env), sameSite: 'strict', path: cookiePath });
    return user;
  } catch (error) {
    // Someone confirmed the same address from another browser first.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw emailTaken();
    throw error;
  }
}
