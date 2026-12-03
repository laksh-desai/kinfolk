import type { TreeSummaryDto } from '@kinfolk/shared/schemas/tree';
import { describe, expect, it } from 'vitest';
import { treeDto } from '../../test/treeFixtures';
import { findTrees } from './findTrees';

const tree = (id: string, name: string, updatedAt: string, extra: Partial<TreeSummaryDto> = {}): TreeSummaryDto => ({
  ...treeDto(),
  peopleCount: 3,
  id,
  name,
  updatedAt,
  ...extra,
});

const trees = [
  tree('a', 'Sharma family', '2026-11-01T10:00:00.000Z'),
  tree('b', 'Müller household', '2026-12-01T10:00:00.000Z', { description: 'Zurich branch, trust review' }),
  tree('c', 'okafor family', '2026-10-01T10:00:00.000Z', { owner: { id: 'u2', name: 'Lakshmi Rao' } }),
  tree('d', 'Family 10', '2026-09-01T10:00:00.000Z'),
  tree('e', 'Family 9', '2026-09-01T10:00:00.000Z'),
];

const names = (list: TreeSummaryDto[]) => list.map((item) => item.name);

describe('findTrees', () => {
  it('shows everything, most recently edited first, when nothing is typed', () => {
    expect(names(findTrees(trees, { query: '  ', sort: 'recent' }))).toEqual(['Müller household', 'Sharma family', 'okafor family', 'Family 9', 'Family 10']);
  });

  it('sorts by name without regard to case, and puts 9 before 10', () => {
    expect(names(findTrees(trees, { query: '', sort: 'name' }))).toEqual(['Family 9', 'Family 10', 'Müller household', 'okafor family', 'Sharma family']);
  });

  it('finds by any part of the name, ignoring case and accents', () => {
    expect(names(findTrees(trees, { query: 'SHARMA', sort: 'name' }))).toEqual(['Sharma family']);
    expect(names(findTrees(trees, { query: 'muller', sort: 'name' }))).toEqual(['Müller household']);
    expect(names(findTrees(trees, { query: 'kafo', sort: 'name' }))).toEqual(['okafor family']);
  });

  it('needs every word, in any order, across the name, the description and the owner', () => {
    expect(names(findTrees(trees, { query: 'review zurich', sort: 'name' }))).toEqual(['Müller household']);
    expect(names(findTrees(trees, { query: 'family lakshmi', sort: 'name' }))).toEqual(['okafor family']);
    expect(findTrees(trees, { query: 'sharma zurich', sort: 'name' })).toEqual([]);
  });

  it('leaves the list it was given as it was', () => {
    const before = names(trees);
    findTrees(trees, { query: '', sort: 'name' });
    expect(names(trees)).toEqual(before);
  });

  it('gives the same order every time for trees edited at the same moment', () => {
    const once = names(findTrees(trees, { query: 'family', sort: 'recent' }));
    expect(names(findTrees([...trees].reverse(), { query: 'family', sort: 'recent' }))).toEqual(once);
  });
});
