import type { Prisma, SignInMethod } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import type { AppDeps } from '../../lib/deps';

/** Where a sign-in came from, as far as the request says. Evidence, not proof: a caller can forge both. */
export interface SignInOrigin {
  ip: string | null;
  userAgent: string | null;
}

const MAX_USER_AGENT = 400;

export function signInOrigin(request: FastifyRequest): SignInOrigin {
  return {
    ip: request.ip || null,
    userAgent: request.headers['user-agent']?.slice(0, MAX_USER_AGENT) ?? null,
  };
}

interface SignInEventInput {
  userId: string | null;
  email: string;
  method: SignInMethod;
  succeeded: boolean;
  origin: SignInOrigin;
  at: Date;
}

export function signInEventData({ origin, at, ...event }: SignInEventInput): Prisma.SignInEventCreateInput {
  return { ...event, ip: origin.ip, userAgent: origin.userAgent, createdAt: at };
}

export async function recordFailedSignIn(
  deps: AppDeps,
  event: Omit<SignInEventInput, 'succeeded' | 'at'>,
): Promise<void> {
  await deps.prisma.signInEvent.create({ data: signInEventData({ ...event, succeeded: false, at: deps.now() }) });
}
