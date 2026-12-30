import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/lib/crypto';
import { confirmEmail, createTestContext, latestMailTo, signUpUser, uniqueEmail, type TestContext } from './testApp';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

afterAll(async () => {
  await ctx.close();
});

const PASSWORD = 'long enough password';
const details = (email: string) => ({ firstName: 'Asha', lastName: 'Rao', email, password: PASSWORD });

async function codeFor(email: string): Promise<string> {
  return /\b(\d{6})\b/.exec((await latestMailTo(ctx.mailer, email)).text)?.[1] ?? '';
}

const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

describe('confirming the email address at sign-up (ADR 049)', () => {
  it('creates no account and no session until the emailed code is entered', async () => {
    const client = ctx.client();
    const email = uniqueEmail();
    const started = await client.post('/api/auth/signup', details(email));
    expect(started.statusCode).toBe(202);
    expect(client.jar.has('kf_at')).toBe(false);
    expect(await ctx.deps.prisma.user.count({ where: { email } })).toBe(0);
    expect((await ctx.client().post('/api/auth/login', { email, password: PASSWORD })).statusCode).toBe(401);
    expect((await client.get('/api/auth/signup/status')).json()).toEqual({ stage: 'pending', email });

    const code = await codeFor(email);
    const refused = await client.post('/api/auth/signup/verify', { code: wrong(code) });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error.fields.code).toMatch(/isn't right/);

    const confirmed = await client.post('/api/auth/signup/verify', { code });
    expect(confirmed.statusCode).toBe(201);
    expect((await client.get('/api/auth/me')).json().user.email).toBe(email);
    expect(await ctx.deps.prisma.pendingSignUp.count({ where: { email } })).toBe(0);
    expect((await ctx.client().post('/api/auth/login', { email, password: PASSWORD })).statusCode).toBe(200);
  });

  it('is bound to the browser that started it: the code alone is no use elsewhere', async () => {
    const email = uniqueEmail();
    await ctx.client().post('/api/auth/signup', details(email));
    const other = ctx.client();
    expect((await other.post('/api/auth/signup/verify', { code: await codeFor(email) })).statusCode).toBe(400);
    expect((await other.get('/api/auth/signup/status')).json()).toEqual({ stage: 'none' });
  });

  it('locks after five wrong codes, even sent at once, until a new code is sent', async () => {
    const client = ctx.client();
    const email = uniqueEmail();
    await client.post('/api/auth/signup', details(email));
    const code = await codeFor(email);
    await Promise.all(Array.from({ length: 8 }, () => client.post('/api/auth/signup/verify', { code: wrong(code) })));
    const locked = await client.post('/api/auth/signup/verify', { code });
    expect(locked.json().error.fields.code).toMatch(/Too many/);

    expect((await client.post('/api/auth/signup/resend')).statusCode).toBe(202);
    expect((await confirmEmail(client, email)).statusCode).toBe(201);
  });

  it('stops sending after five emails', async () => {
    const client = ctx.client();
    const email = uniqueEmail();
    await client.post('/api/auth/signup', details(email));
    for (let i = 0; i < 4; i += 1) expect((await client.post('/api/auth/signup/resend')).statusCode).toBe(202);
    expect((await client.post('/api/auth/signup/resend')).statusCode).toBe(400);
    expect((await ctx.mailer.list()).filter((mail) => mail.to === email)).toHaveLength(5);
  });

  it('expires after 30 minutes, and the abandoned details are deleted', async () => {
    const client = ctx.client();
    const email = uniqueEmail();
    await client.post('/api/auth/signup', details(email));
    const code = await codeFor(email);
    ctx.setNow(new Date(Date.now() + 31 * 60_000));
    try {
      expect((await client.post('/api/auth/signup/verify', { code })).statusCode).toBe(400);
      await ctx.client().post('/api/auth/signup', details(uniqueEmail()));
      expect(await ctx.deps.prisma.pendingSignUp.count({ where: { email } })).toBe(0);
    } finally {
      ctx.setNow(null);
    }
  });

  it('gives the address to whoever confirms it, not whoever typed it first', async () => {
    const email = uniqueEmail();
    const squatter = ctx.client();
    await squatter.post('/api/auth/signup', { ...details(email), firstName: 'Squatter' });
    const owner = ctx.client();
    await owner.post('/api/auth/signup', { ...details(email), firstName: 'Owner' });
    const code = await codeFor(email);
    expect((await owner.post('/api/auth/signup/verify', { code })).json().user.firstName).toBe('Owner');
  });

  it('says plainly when the email could not be sent, and creates nothing', async () => {
    const email = uniqueEmail();
    const send = ctx.mailer.send.bind(ctx.mailer);
    ctx.mailer.send = () => Promise.reject(new Error('smtp down'));
    try {
      const response = await ctx.client().post('/api/auth/signup', details(email));
      expect(response.statusCode).toBe(502);
      expect(response.json().error.message).toMatch(/couldn't send your confirmation email/);
    } finally {
      ctx.mailer.send = send;
    }
    expect(await ctx.deps.prisma.user.count({ where: { email } })).toBe(0);
  });

  it('never puts the typed name in the email', async () => {
    const email = uniqueEmail();
    await ctx.client().post('/api/auth/signup', { ...details(email), firstName: 'Win at evil.example' });
    expect((await latestMailTo(ctx.mailer, email)).text).not.toContain('evil.example');
  });
});

describe('accounts that existed before email confirmation', () => {
  it('sign in with their password as before, with email switched off and no code asked for', async () => {
    const email = uniqueEmail('existing');
    await ctx.deps.prisma.user.create({
      data: { email, firstName: 'Long', lastName: 'Standing', passwordHash: await hashPassword(PASSWORD) },
    });
    const send = ctx.mailer.send.bind(ctx.mailer);
    ctx.mailer.send = () => Promise.reject(new Error('smtp down'));
    try {
      const client = ctx.client();
      expect((await client.post('/api/auth/login', { email, password: PASSWORD })).statusCode).toBe(200);
      expect((await client.get('/api/trees')).statusCode).toBe(200);
      expect((await client.post('/api/auth/refresh')).statusCode).toBe(200);
    } finally {
      ctx.mailer.send = send;
    }
  });
});

describe('sign-in records (ADR 049)', () => {
  const events = (email: string) => ctx.deps.prisma.signInEvent.findMany({ where: { email }, orderBy: { createdAt: 'asc' } });

  it('records every way in, and failed tries, with when, where and what device', async () => {
    const client = ctx.client();
    const { email, user } = await signUpUser(client);
    const headers = { 'user-agent': 'TestBrowser/1.0', 'x-forwarded-for': '203.0.113.7' };
    await ctx.client().post('/api/auth/login', { email, password: 'not the password' }, { headers });
    await ctx.client().post('/api/auth/login', { email, password: PASSWORD }, { headers });
    await client.post('/api/auth/password/forgot', { email });
    await client.post('/api/auth/password/verify', { code: await codeFor(email) });
    await client.post('/api/auth/password/reset', { password: 'another long password', confirmPassword: 'another long password' });

    const rows = await events(email);
    expect(rows.map((row) => [row.method, row.succeeded])).toEqual([
      ['sign_up', true],
      ['password', false],
      ['password', true],
      ['password_reset', true],
    ]);
    expect(rows.every((row) => row.userId === user.id)).toBe(true);
    expect(rows[1]).toMatchObject({ ip: '203.0.113.7', userAgent: 'TestBrowser/1.0' });
    expect(JSON.stringify(rows)).not.toContain('not the password');
  });

  it('records a try at an address with no account', async () => {
    const email = uniqueEmail('nobody');
    await ctx.client().post('/api/auth/login', { email, password: 'whatever it is' });
    expect(await events(email)).toMatchObject([{ userId: null, succeeded: false }]);
  });

  it('shows people their own history and nobody else’s', async () => {
    const client = ctx.client();
    await signUpUser(client);
    const other = ctx.client();
    await signUpUser(other);
    const { signIns } = (await client.get('/api/account/sign-ins')).json();
    expect(signIns).toHaveLength(1);
    expect(signIns[0]).toMatchObject({ method: 'sign_up', succeeded: true });
    expect((await ctx.client().get('/api/account/sign-ins')).statusCode).toBe(401);
  });

  it('keeps the record when the account is deleted', async () => {
    const client = ctx.client();
    const { email } = await signUpUser(client);
    expect((await client.delete('/api/account', { confirmEmail: email })).statusCode).toBe(204);
    expect(await events(email)).toHaveLength(1);
  });
});
