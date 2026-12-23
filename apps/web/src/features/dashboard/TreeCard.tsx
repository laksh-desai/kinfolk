import type { TreeSummaryDto } from '@kinfolk/shared/schemas/tree';
import { Link } from 'react-router-dom';
import { Avatar } from '../../components/Avatar';
import { Icon } from '../../components/Icon';
import { Pill } from '../../components/Pill';
import { StatusBadge } from '../../components/StatusBadge';
import { relativeTime } from '../../lib/relativeTime';

const ROLE_WORD = { owner: null, editor: 'Editor', viewer: 'Viewer', reviewer: 'Reviewer' } as const;
const DESIGNATION_LABEL = { client: 'Client', prospect: 'Prospect', referral: 'Referral' } as const;

interface TreeCardProps {
  tree: TreeSummaryDto;
  onDelete?: (tree: TreeSummaryDto) => void;
}

export function TreeCard({ tree, onDelete }: TreeCardProps) {
  const role = ROLE_WORD[tree.role];
  const designation = tree.designation ? DESIGNATION_LABEL[tree.designation] : null;
  const canDelete = tree.role === 'owner' && Boolean(onDelete);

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
        {designation ? <Pill>{designation}</Pill> : null}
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