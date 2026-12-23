import type { TreeDesignation, TreeSummaryDto } from '@kinfolk/shared/schemas/tree';
import { useQuery } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { inputClasses } from '../../components/fieldStyles';
import { LoadingRegion } from '../../components/LoadingRegion';
import { Skeleton } from '../../components/Skeleton';
import { cx } from '../../lib/cx';
import { useCurrentUser } from '../auth/sessionQuery';
import { DeleteTreeDialog } from '../tree/header/DeleteTreeDialog';
import { findTrees, TREE_SORTS, type TreeSort } from './findTrees';
import { Inbox } from './Inbox';
import { NewTreeDialog } from './NewTreeDialog';
import { TreeCard } from './TreeCard';
import { treesQuery } from './treesApi';

type DesignationFilter = 'all' | TreeDesignation;

const DESIGNATION_FILTERS: Array<{ key: DesignationFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'client', label: 'Client' },
  { key: 'prospect', label: 'Prospect' },
  { key: 'referral', label: 'Referral' },
];

export function Component() {
  const user = useCurrentUser();
  const [creating, setCreating] = useState(false);
  const [deletingTree, setDeletingTree] = useState<TreeSummaryDto | null>(null);
  const trees = useQuery(treesQuery);
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [designation, setDesignation] = useState<DesignationFilter>('all');
  const [sort, setSort] = useState<TreeSort>('recent');
  const total = trees.data?.length ?? 0;
  const filteredByDesignation = useMemo(
    () => (designation === 'all' ? (trees.data ?? []) : (trees.data ?? []).filter((tree) => tree.designation === designation)),
    [trees.data, designation],
  );
  const visible = useMemo(() => findTrees(filteredByDesignation, { query, sort }), [filteredByDesignation, query, sort]);
  const owned = visible.filter((tree) => tree.role === 'owner');
  const shared = visible.filter((tree) => tree.role !== 'owner');
  const searching = query.trim() !== '' || designation !== 'all';

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-screen-xl flex-1 px-4 py-8 outline-none sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Welcome, {user.firstName}</h1>
          <p className="mt-1 text-lg text-ink-muted">Your client family trees, and the ones colleagues have shared with you.</p>
        </div>
        {trees.data && trees.data.length > 0 ? (
          <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
            New family tree
          </Button>
        ) : null}
      </div>

      <div className="mt-6">
        <Inbox onCreateTree={() => setCreating(true)} />
      </div>

      <div className="mt-8">
        {trees.isPending ? (
          <LoadingRegion label="Loading your family trees">
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((key) => (
                <li key={key} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-11 rounded-full" />
                    <Skeleton className="h-5 w-40" />
                  </div>
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-6 w-48" />
                </li>
              ))}
            </ul>
          </LoadingRegion>
        ) : trees.isError ? (
          <ErrorState error={trees.error} title="Your family trees didn’t load" onRetry={() => void trees.refetch()} retrying={trees.isRefetching} />
        ) : trees.data.length === 0 ? (
          <EmptyState
            icon="tree"
            title="Start your first family tree"
            className="rounded-card border border-line bg-surface"
            action={
              <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
                New family tree
              </Button>
            }
          >
            A family tree maps the people in a client’s family — parents, partners, children, and in-laws — so everyone working with them can
            see who’s who. Start with the client and grow it in any direction. Trees colleagues share with you appear here too.
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-10">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1 basis-64 sm:max-w-md">
                <label htmlFor={searchId} className="mb-1 block text-sm font-semibold text-ink-muted">
                  Find a family tree
                </label>
                <input
                  id={searchId}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Family name, note, or owner"
                  className={inputClasses(false)}
                  autoComplete="off"
                />
              </div>
              <div role="group" aria-label="Filter family trees by designation" className="inline-flex overflow-hidden rounded-control border border-line-strong">
                {DESIGNATION_FILTERS.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={designation === option.key}
                    onClick={() => setDesignation(option.key)}
                    className={cx('min-h-11 px-3 text-sm font-semibold', designation === option.key ? 'bg-accent text-on-accent' : 'bg-surface text-ink hover:bg-sunken')}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <div role="group" aria-label="Sort family trees by" className="inline-flex overflow-hidden rounded-control border border-line-strong">
                {TREE_SORTS.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={sort === option.key}
                    onClick={() => setSort(option.key)}
                    className={cx('min-h-11 px-3 text-sm font-semibold', sort === option.key ? 'bg-accent text-on-accent' : 'bg-surface text-ink hover:bg-sunken')}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <p role="status" className="basis-full text-sm text-ink-muted">
                {searching ? `${visible.length} of ${total} family ${total === 1 ? 'tree' : 'trees'} match your filters.` : ''}
              </p>
            </div>
            {searching && visible.length === 0 ? (
              <div className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-5">
                <p className="text-base">No family tree matches that. Check the spelling, or try part of the family name.</p>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setDesignation('all');
                  }}
                >
                  Clear filters
                </Button>
              </div>
            ) : null}
            {owned.length > 0 ? (
              <section aria-labelledby="owned-trees-heading">
                <h2 id="owned-trees-heading" className="mb-3 text-xl font-semibold">
                  Your trees
                </h2>
                <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {owned.map((tree) => (
                    <TreeCard key={tree.id} tree={tree} onDelete={setDeletingTree} />
                  ))}
                </ul>
              </section>
            ) : null}
            {shared.length > 0 ? (
              <section aria-labelledby="shared-trees-heading">
                <h2 id="shared-trees-heading" className="mb-3 text-xl font-semibold">
                  Shared with you
                </h2>
                <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {shared.map((tree) => (
                    <TreeCard key={tree.id} tree={tree} />
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        )}
      </div>
      <NewTreeDialog open={creating} onOpenChange={setCreating} />
      {deletingTree ? (
        <DeleteTreeDialog
          tree={deletingTree}
          peopleCount={deletingTree.peopleCount}
          open={Boolean(deletingTree)}
          onOpenChange={(open) => {
            if (!open) setDeletingTree(null);
          }}
        />
      ) : null}
    </main>
  );
}