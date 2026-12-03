import type { TreeSummaryDto } from '@kinfolk/shared/schemas/tree';

export type TreeSort = 'recent' | 'name';

export const TREE_SORTS: ReadonlyArray<{ key: TreeSort; label: string }> = [
  { key: 'recent', label: 'Last edited' },
  { key: 'name', label: 'Name' },
];

/** Lower-cased and without accents, so "muller" finds "Müller" and "SHARMA" finds "Sharma". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * The trees to show for a search and a sort. Every word typed must appear somewhere in the
 * tree's name, its description, or its owner's name, in any order. Pure: same input, same
 * output, and the list passed in is never reordered.
 */
export function findTrees(trees: readonly TreeSummaryDto[], options: { query: string; sort: TreeSort }): TreeSummaryDto[] {
  const words = fold(options.query).split(/\s+/).filter(Boolean);
  const matching = trees.filter((tree) => {
    if (words.length === 0) return true;
    const haystack = fold(`${tree.name} ${tree.description ?? ''} ${tree.owner.name}`);
    return words.every((word) => haystack.includes(word));
  });
  return [...matching].sort((a, b) =>
    options.sort === 'name'
      ? byName.compare(a.name, b.name) || a.id.localeCompare(b.id)
      : b.updatedAt.localeCompare(a.updatedAt) || byName.compare(a.name, b.name) || a.id.localeCompare(b.id),
  );
}
