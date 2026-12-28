import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe';
import { mockApi, testUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

const summary = (ownedTrees: Array<{ id: string; name: string; peopleCount: number }>) => ({
  'GET /api/auth/me': () => ({ body: { user: testUser } }),
  'GET /api/account/deletion-summary': () => ({ body: { email: testUser.email, ownedTrees, sharedTreeCount: 0 } }),
});

async function openDeleteDialog() {
  const user = userEvent.setup();
  await renderApp('/account');
  await user.click(await screen.findByRole('button', { name: 'Delete account…' }));
  return { user, dialog: await screen.findByRole('dialog', { name: 'Delete your HearthNest account?' }) };
}

describe('deleting an account that owns trees (ADR 046)', () => {
  it('says the trees go with it unless they are handed over, with a way to do that for each', async () => {
    mockApi(
      summary([
        { id: 't1', name: 'Sharma family', peopleCount: 12 },
        { id: 't2', name: 'Okafor family', peopleCount: 1 },
      ]),
    );
    const { dialog } = await openDeleteDialog();
    const warning = await within(dialog).findByRole('group', { name: 'Family trees that will be deleted' });
    expect(warning).toHaveTextContent('2 family trees you own will be deleted with your account, 13 people in all');
    expect(warning).toHaveTextContent('To keep one, make a colleague its owner first');
    expect(within(warning).getByRole('link', { name: 'Hand over “Sharma family”' })).toHaveAttribute('href', '/trees/t1/access');
    expect(within(warning).getByRole('link', { name: 'Hand over “Okafor family”' })).toHaveAttribute('href', '/trees/t2/access');
    // Still allowed: the warning informs, it does not block.
    expect(within(dialog).getByRole('button', { name: 'Delete my account forever' })).toBeEnabled();
    await expectNoAxeViolations();
  }, 60_000);

  it('says nothing of the kind to someone who owns no trees', async () => {
    mockApi(summary([]));
    const { dialog } = await openDeleteDialog();
    await waitFor(() => expect(dialog).toHaveTextContent('No family trees — you don’t own any'));
    expect(within(dialog).queryByRole('group', { name: 'Family trees that will be deleted' })).not.toBeInTheDocument();
  }, 60_000);
});
