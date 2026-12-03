import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, latestMailTo, signUpUser, type TestClient, type TestContext } from './testApp';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});

afterAll(async () => {
  await ctx.close();
});

/** An owner with one tree, and a colleague who has accepted `role` on it. */
async function sharedTree(role: 'editor' | 'viewer' = 'viewer') {
  const owner = ctx.client();
  const { email: ownerEmail, user: ownerUser } = await signUpUser(owner, { firstName: 'Olive', lastName: 'Owner' });
  const tree = (await owner.post('/api/trees', { name: 'Sharma family' })).json().tree as { id: string };
  const colleague = ctx.client();
  const { email, user } = await signUpUser(colleague, { firstName: 'Cal', lastName: 'Colleague' });
  const accessId = (await owner.post(`/api/trees/${tree.id}/access`, { email, name: 'Cal Colleague', role })).json().access.id as string;
  expect((await colleague.post(`/api/me/access-invites/${accessId}/accept`, {})).statusCode).toBe(204);
  return { owner, ownerEmail, ownerUser, colleague, email, user, tree, accessId };
}

const transfer = (client: TestClient, treeId: string, accessId: string) =>
  client.post(`/api/trees/${treeId}/access/${accessId}/make-owner`, {});

describe('handing a tree to a colleague', () => {
  it('makes the colleague the owner and keeps the previous owner on as an editor', async () => {
    const { owner, ownerEmail, colleague, email, user, tree, accessId } = await sharedTree();

    const response = await transfer(owner, tree.id, accessId);
    expect(response.statusCode).toBe(200);

    expect((await colleague.get(`/api/trees/${tree.id}/graph`)).json().tree.role).toBe('owner');
    expect((await owner.get(`/api/trees/${tree.id}/graph`)).json().tree.role).toBe('editor');
    expect((await ctx.deps.prisma.tree.findUniqueOrThrow({ where: { id: tree.id } })).ownerId).toBe(user.id);

    // The list reads the right way round for both, and the new owner now manages it.
    const list = (await colleague.get(`/api/trees/${tree.id}/access`)).json();
    expect(list.canManage).toBe(true);
    expect(list.owner.email).toBe(email);
    expect(list.members).toEqual([expect.objectContaining({ email: ownerEmail, role: 'editor', status: 'active' })]);
    expect((await owner.get(`/api/trees/${tree.id}/access`)).json().canManage).toBe(false);

    // Each dashboard files it where it now belongs.
    const mine = (await colleague.get('/api/trees')).json().trees as Array<{ id: string; role: string }>;
    expect(mine.find((item) => item.id === tree.id)?.role).toBe('owner');
    const theirs = (await owner.get('/api/trees')).json().trees as Array<{ id: string; role: string }>;
    expect(theirs.find((item) => item.id === tree.id)?.role).toBe('editor');

    const event = await ctx.deps.prisma.auditEvent.findFirstOrThrow({ where: { treeId: tree.id, action: 'tree.transfer' } });
    expect(event.after).toMatchObject({ ownerId: user.id });
    expect((await latestMailTo(ctx.mailer, email)).subject).toMatch(/made you the owner of “Sharma family”/);
  });

  it('means the tree survives the previous owner deleting their account', async () => {
    const { owner, ownerEmail, colleague, tree, accessId } = await sharedTree('editor');
    expect((await transfer(owner, tree.id, accessId)).statusCode).toBe(200);

    const summary = (await owner.get('/api/account/deletion-summary')).json();
    expect(summary.ownedTrees).toEqual([]);
    expect((await owner.delete('/api/account', { confirmEmail: ownerEmail })).statusCode).toBeLessThan(300);

    expect((await colleague.get(`/api/trees/${tree.id}/graph`)).json().tree.role).toBe('owner');
  });

  it('can be handed back: the two simply swap', async () => {
    const { owner, ownerEmail, colleague, tree, accessId } = await sharedTree();
    expect((await transfer(owner, tree.id, accessId)).statusCode).toBe(200);
    const back = ((await colleague.get(`/api/trees/${tree.id}/access`)).json().members as Array<{ id: string; email: string }>).find(
      (member) => member.email === ownerEmail,
    );
    expect((await transfer(colleague, tree.id, back?.id ?? '')).statusCode).toBe(200);
    expect((await owner.get(`/api/trees/${tree.id}/graph`)).json().tree.role).toBe('owner');
    expect((await colleague.get(`/api/trees/${tree.id}/graph`)).json().tree.role).toBe('editor');
    // One row each way, not a pile of them.
    expect(await ctx.deps.prisma.access.count({ where: { treeId: tree.id, status: 'active' } })).toBe(1);
  });

  it('is the owner’s to do, and nobody else’s', async () => {
    const { owner, colleague, tree, accessId } = await sharedTree('editor');
    expect((await transfer(colleague, tree.id, accessId)).statusCode).toBe(403);
    const stranger = ctx.client();
    await signUpUser(stranger);
    expect((await transfer(stranger, tree.id, accessId)).statusCode).toBe(404);
    expect((await ctx.client().post(`/api/trees/${tree.id}/access/${accessId}/make-owner`, {})).statusCode).toBe(401);
    expect((await owner.get(`/api/trees/${tree.id}/graph`)).json().tree.role).toBe('owner');
  });

  it('goes only to someone who has accepted access to this tree', async () => {
    const owner = ctx.client();
    await signUpUser(owner);
    const tree = (await owner.post('/api/trees', { name: 'Okafor family' })).json().tree as { id: string };
    const other = (await owner.post('/api/trees', { name: 'Another family' })).json().tree as { id: string };

    // Invited but not accepted: there is no account to hand it to yet.
    const pending = (await owner.post(`/api/trees/${tree.id}/access`, { email: 'not.yet@example.com', name: 'Not Yet', role: 'editor' })).json().access.id;
    const refused = await transfer(owner, tree.id, pending);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.message).toMatch(/accepted/);

    // Revoked, unknown, and another tree's member are all "no such person here".
    const colleague = ctx.client();
    const { email } = await signUpUser(colleague);
    const elsewhere = (await owner.post(`/api/trees/${other.id}/access`, { email, name: 'Elsewhere', role: 'editor' })).json().access.id;
    await colleague.post(`/api/me/access-invites/${elsewhere}/accept`, {});
    expect((await transfer(owner, tree.id, elsewhere)).statusCode).toBe(404);
    await owner.delete(`/api/trees/${tree.id}/access/${pending}`);
    expect((await transfer(owner, tree.id, pending)).statusCode).toBe(404);
    expect((await transfer(owner, tree.id, '00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
    expect((await owner.get(`/api/trees/${tree.id}/graph`)).json().tree.role).toBe('owner');
  });
});
