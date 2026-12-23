import type { TreeDesignation, TreeSummaryDto } from '@kinfolk/shared/schemas/tree';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '../../components/Avatar';
import { Icon } from '../../components/Icon';
import { Pill } from '../../components/Pill';
import { StatusBadge } from '../../components/StatusBadge';
import { relativeTime } from '../../lib/relativeTime';
import { toast } from '../../lib/toast';
import { storeTreeDetails, treesApi } from './treesApi';

const ROLE_WORD = { owner: null, editor: 'Editor', viewer: 'Viewer', reviewer: 'Reviewer' } as const;
const DESIGNATION_LABEL = { client: 'Client', prospect: 'Prospect', referral: 'Referral' } as const;

interface TreeCardProps {
  tree: TreeSummaryDto;
  onDelete?: (tree: TreeSummaryDto) => void;
}

export function TreeCard({ tree, onDelete }: TreeCardProps) {
  const [savingDesignation, setSavingDesignation] = useState(false);
  const role = ROLE_WORD[tree.role];
  const designation = tree.designation ? DESIGNATION_LABEL[tree.designation] : null;
  const isOwner = tree.role === 'owner';
  const canDelete = isOwner && Boolean(onDelete);

  async function handleDesignationChange(nextValue: string) {
    const nextDesignation = (nextValue || null) as TreeDesignation | null;
    setSavingDesignation(true);
    try {
      const { tree: updated } = await treesApi.update(tree.id, { designation: nextDesignation });
      storeTreeDetails(updated);
    } catch {
      toast({ title: 'Could not update designation', tone: 'error' });
    } finally {
      setSavingDesignation(false);
    }
  }

  return (
    <li className="relative flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-5 shadow-card focus-within:ring-4 focus-within:ring-accent/30 hover:border-accent">
      <div className="flex min-w-0 items-start gap-3">
        <Avatar name={tree.name} src={tree.thumbnailUrl} size="md" />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold leading-snug">
            <Link to={`/trees/${tree.id}`} className="break-words outline-none after:absolute after:inset-0 after:content-['']">
              {tree.name}
            </Link>
          </h3>
          <p className="text-base text-ink-muted">
            {tree.peopleCount} {tree.peopleCount === 1 ? 'person' : 'people'}
          </p>
        </div>
        {canDelete ? (
          <button
            type="button"
            aria-label={`Delete ${tree.name}`}
            title={`Delete ${tree.name}`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onDelete?.(tree);
            }}
            className="relative z-10 -mr-2 -mt-1 inline-flex size-10 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-sunken hover:text-danger focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <Icon name="trash" />
          </button>
        ) : null}
      </div>
      {tree.description ? <p className="line-clamp-2 text-base text-ink-muted">{tree.description}</p> : null}
      <div className="mt-auto flex flex-wrap items-center gap-2 text-sm">
        {isOwner ? (
          <select
            aria-label={`Designation for ${tree.name}`}
            value={tree.designation ?? ''}
            disabled={savingDesignation}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onChange={(event) => {
              event.stopPropagation();
              void handleDesignationChange(event.target.value);
            }}
            className="relative z-10 min-h-8 rounded-full border border-line-strong bg-surface px-2.5 py-1 text-sm font-semibold text-ink hover:bg-sunken focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="">No designation</option>
            <option value="client">Client</option>
            <option value="prospect">Prospect</option>
            <option value="referral">Referral</option>
          </select>
        ) : designation ? (
          <Pill>{designation}</Pill>
        ) : null}
        <StatusBadge status={tree.status} />
        {role ? (
          <Pill icon="users">
            {role} · shared by {tree.owner.name}
          </Pill>
        ) : null}
        <span className="text-ink-muted">Edited {relativeTime(tree.updatedAt)}</span>
      </div>
    </li>
  );
}