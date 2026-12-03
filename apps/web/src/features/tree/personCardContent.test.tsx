import type { Kinship } from '@kinfolk/shared/kinship/resolveKinship';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../test/renderApp';
import { TREE_ID } from '../../test/treeFixtures';
import { mockTreeServer } from '../../test/treeServer';
import { relationLabel } from './useTreeView';

/**
 * ADR 047: what a person's card and panel say. No "Self" for the focus person, an age rather
 * than a year of birth, and the photo control beside the name.
 */
describe('relationLabel', () => {
  const kin = (label: string, category: Kinship['category']) => ({ label, category }) as Kinship;
  const view = {
    relationToFocus: new Map<string, Kinship>([
      ['focus', kin('Self', 'self')],
      ['mum', kin('Mother', 'blood')],
    ]),
  };

  it('never calls the focus person "Self"', () => {
    expect(relationLabel(view, 'focus')).toBeNull();
  });

  it('passes every other relationship through, and has nothing for a stranger', () => {
    expect(relationLabel(view, 'mum')).toBe('Mother');
    expect(relationLabel(view, 'nobody')).toBeNull();
  });
});

describe('a person’s panel', () => {
  it('describes the focus person without the word "Self", and by age rather than birth year', async () => {
    const server = mockTreeServer();
    await renderApp(`/trees/${TREE_ID}/people/${server.seed.people.ravi.id}`);
    const panel = await screen.findByRole('complementary', { name: /Ravi Sharma/ });
    expect(panel).not.toHaveTextContent(/\bSelf\b/);
    expect(panel).toHaveTextContent('Focus of this tree');
    // Under the name: an age, not "b. 1988". The full date of birth stays in the facts below.
    expect(panel).toHaveTextContent(/Age (about )?\d+/);
    expect(panel).not.toHaveTextContent(/\bb\. \d{4}/);
    expect(within(panel).getByText('Born')).toBeInTheDocument();
    // And nothing on the canvas says it either.
    expect(screen.queryByText('Self')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Ravi Sharma, focus person/ })).toBeInTheDocument();
  }, 60_000);

  it('keeps the relationship for everyone else', async () => {
    const server = mockTreeServer();
    await renderApp(`/trees/${TREE_ID}/people/${server.seed.people.kiran.id}`);
    const panel = await screen.findByRole('complementary', { name: /Kiran Rao/ });
    expect(panel).toHaveTextContent('Maternal uncle');
  }, 60_000);

  it('offers an editor the photo beside the name, and a viewer nothing to change', async () => {
    const server = mockTreeServer();
    await renderApp(`/trees/${TREE_ID}/people/${server.seed.people.kiran.id}`);
    const panel = await screen.findByRole('complementary', { name: /Kiran Rao/ });
    expect(within(panel).getByRole('button', { name: 'Add a photo' })).toBeInTheDocument();
  }, 60_000);

  it('shows a viewer no photo control', async () => {
    const server = mockTreeServer({ tree: { role: 'viewer' } });
    await renderApp(`/trees/${TREE_ID}/people/${server.seed.people.kiran.id}`);
    const panel = await screen.findByRole('complementary', { name: /Kiran Rao/ });
    expect(within(panel).queryByRole('button', { name: /photo/i })).not.toBeInTheDocument();
  }, 60_000);
});
