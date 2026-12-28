import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../test/renderApp';
import { TREE_ID } from '../../test/treeFixtures';
import { mockTreeServer } from '../../test/treeServer';

/**
 * ADR 046: staff build the trees, so nothing on screen leads to the client self-service screens.
 * The screens themselves keep their own tests; this is the guard on the ways in.
 */
describe('a staff product: no way in to client self-service', () => {
  it('offers sharing and export on the tree, but not review or link requests', async () => {
    const user = userEvent.setup();
    mockTreeServer();
    await renderApp(`/trees/${TREE_ID}`);
    await screen.findByRole('heading', { level: 1, name: 'Sharma family' });
    expect(screen.getByRole('link', { name: 'Share' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Send for review' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Settings for Sharma family' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Rename tree' })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: 'Link requests' })).not.toBeInTheDocument();
  }, 60_000);

  it('offers editing a person, but not inviting them to fill in their own details', async () => {
    const server = mockTreeServer();
    await renderApp(`/trees/${TREE_ID}/people/${server.seed.people.kiran.id}`);
    expect(await screen.findByRole('link', { name: /Merge with/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Invite to HearthNest' })).not.toBeInTheDocument();
  }, 60_000);
});
