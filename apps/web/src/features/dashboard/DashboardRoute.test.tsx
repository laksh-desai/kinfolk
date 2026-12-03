import type { TreeSummaryDto } from '@kinfolk/shared/schemas/tree';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe';
import { mockApi, testUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';
import { TREE_ID, treeDto } from '../../test/treeFixtures';

const summary = (overrides: Partial<TreeSummaryDto>): TreeSummaryDto => ({ ...treeDto(), peopleCount: 60, updatedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), ...overrides });

describe('dashboard (SPEC §5.2, §6.13)', () => {
  it('lists owned and shared trees with people count, status, last edit, and a role badge for shared ones', async () => {
    mockApi({
      'GET /api/auth/me': () => ({ body: { user: testUser } }),
      'GET /api/me/inbox': () => ({ body: { accessInvites: [], linkRequests: [], invitations: [], changeRequests: [] } }),
      'GET /api/trees': () => ({
        body: {
          trees: [
            summary({}),
            summary({ id: '22222222-2222-4222-8222-222222222222', name: 'Rao family', role: 'editor', status: 'in_review', peopleCount: 1, owner: { id: 'x', name: 'Lakshmi Rao' } }),
          ],
        },
      }),
    });
    await renderApp('/');
    const owned = await screen.findByRole('region', { name: 'Your trees' });
    const card = within(owned).getByRole('listitem');
    expect(within(card).getByRole('link', { name: 'Sharma family' })).toHaveAttribute('href', `/trees/${TREE_ID}`);
    expect(card).toHaveTextContent('60 people');
    expect(card).toHaveTextContent('Status: Draft');
    expect(card).toHaveTextContent('Edited 2 hours ago');
    const shared = screen.getByRole('region', { name: 'Shared with you' });
    expect(shared).toHaveTextContent('Rao family');
    expect(shared).toHaveTextContent('1 person');
    expect(shared).toHaveTextContent('Editor · shared by Lakshmi Rao');
    expect(shared).toHaveTextContent('In review');
    await expectNoAxeViolations();
  }, 60_000);

  it('has a real empty state that explains trees and creates one', async () => {
    const user = userEvent.setup();
    const created = { ...treeDto({ name: 'Osei family' }) };
    const api = mockApi({
      'GET /api/auth/me': () => ({ body: { user: testUser } }),
      'GET /api/me/inbox': () => ({ body: { accessInvites: [], linkRequests: [], invitations: [], changeRequests: [] } }),
      'GET /api/trees': () => ({ body: { trees: [] } }),
      'POST /api/trees': () => ({ status: 201, body: { tree: created } }),
      [`GET /api/trees/${TREE_ID}/graph`]: () => ({ body: { tree: created, graph: { people: [], unions: [], parentChildren: [], focusPersonId: null } } }),
    });
    const { router } = await renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Start your first family tree' })).toBeInTheDocument();
    expect(screen.getByText(/A family tree maps the people in a client’s family/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'New family tree' }));
    const dialog = await screen.findByRole('dialog', { name: 'New family tree' });
    await user.click(within(dialog).getByRole('button', { name: 'Create tree' }));
    const name = within(dialog).getByRole('textbox', { name: 'Tree name' });
    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toHaveAccessibleDescription('Give the tree a name.');
    await user.type(name, 'Osei family');
    await user.click(within(dialog).getByRole('button', { name: 'Create tree' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/trees/${TREE_ID}`));
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({ name: 'Osei family' });
    expect(await screen.findByRole('link', { name: 'Add the first person' })).toBeInTheDocument();
  }, 60_000);

  it('shows skeletons while loading and a retry when loading fails', async () => {
    const user = userEvent.setup();
    let attempts = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mockApi({
      'GET /api/auth/me': () => ({ body: { user: testUser } }),
      'GET /api/me/inbox': () => ({ body: { accessInvites: [], linkRequests: [], invitations: [], changeRequests: [] } }),
      'GET /api/trees': async () => {
        attempts += 1;
        if (attempts === 1) {
          await gate;
          return { status: 404, body: { error: { code: 'not_found', message: 'That page could not be found.' } } };
        }
        return { body: { trees: [summary({})] } };
      },
    });
    await renderApp('/');
    expect(await screen.findByText('Loading your family trees')).toBeInTheDocument();
    release();
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('heading', { name: 'Your family trees didn’t load' })).toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Sharma family' })).toBeInTheDocument();
  }, 60_000);
});

describe('finding a tree on the dashboard (ADR 046)', () => {
  const manyTrees = () =>
    mockApi({
      'GET /api/auth/me': () => ({ body: { user: testUser } }),
      'GET /api/me/inbox': () => ({ body: { accessInvites: [], linkRequests: [], invitations: [], changeRequests: [] } }),
      'GET /api/trees': () => ({
        body: {
          trees: [
            summary({ name: 'Sharma family', updatedAt: '2026-10-01T10:00:00.000Z' }),
            summary({ id: '22222222-2222-4222-8222-222222222222', name: 'Okafor family', updatedAt: '2026-12-01T10:00:00.000Z' }),
            summary({ id: '33333333-3333-4333-8333-333333333333', name: 'Müller household', updatedAt: '2026-11-01T10:00:00.000Z', description: 'Zurich trust' }),
            summary({ id: '44444444-4444-4444-8444-444444444444', name: 'Abara family', role: 'viewer', owner: { id: 'x', name: 'Lakshmi Rao' }, updatedAt: '2026-09-01T10:00:00.000Z' }),
          ],
        },
      }),
    });

  const cardNames = (region: HTMLElement) => within(region).getAllByRole('listitem').map((card) => within(card).getByRole('link').textContent);

  it('opens with the most recently edited first, and sorts by name on request', async () => {
    const user = userEvent.setup();
    manyTrees();
    await renderApp('/');
    const owned = await screen.findByRole('region', { name: 'Your trees' });
    expect(cardNames(owned)).toEqual(['Okafor family', 'Müller household', 'Sharma family']);
    expect(screen.getByRole('button', { name: 'Last edited' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Name' }));
    expect(cardNames(screen.getByRole('region', { name: 'Your trees' }))).toEqual(['Müller household', 'Okafor family', 'Sharma family']);
    await expectNoAxeViolations();
  }, 60_000);

  it('narrows both lists as you type, says how many match, and offers a way back from nothing', async () => {
    const user = userEvent.setup();
    manyTrees();
    await renderApp('/');
    await screen.findByRole('region', { name: 'Your trees' });
    const search = screen.getByRole('searchbox', { name: 'Find a family tree' });

    await user.type(search, 'muller');
    expect(cardNames(screen.getByRole('region', { name: 'Your trees' }))).toEqual(['Müller household']);
    expect(screen.queryByRole('region', { name: 'Shared with you' })).not.toBeInTheDocument();
    expect(screen.getByText('1 of 4 family trees matches “muller”.')).toBeInTheDocument();

    // The owner's name finds a shared tree.
    await user.clear(search);
    await user.type(search, 'lakshmi');
    expect(cardNames(screen.getByRole('region', { name: 'Shared with you' }))).toEqual(['Abara family']);
    expect(screen.queryByRole('region', { name: 'Your trees' })).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'nobody');
    expect(screen.getByText('No family tree matches that.', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('0 of 4 family trees match “nobody”.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(cardNames(screen.getByRole('region', { name: 'Your trees' }))).toHaveLength(3);
    expect(search).toHaveValue('');
  }, 60_000);
});
