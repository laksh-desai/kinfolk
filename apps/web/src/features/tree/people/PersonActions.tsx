import type { Person } from '@kinfolk/shared/schemas/person';
import type { TreeDto } from '@kinfolk/shared/schemas/tree';
import { Link } from 'react-router-dom';
import { Button, buttonClasses } from '../../../components/Button';
import { Icon } from '../../../components/Icon';
import { useCanvasStore, useCollapsed } from '../../../canvas/useCanvasStore';
import { setFocusPerson } from '../editing/focusPerson';
import { canEditTree } from '../treePermissions';
import { usePersonDialogs } from './personDialogStore';
import { CLIENT_SELF_SERVICE } from '../../../lib/audience';

interface PersonActionsProps {
  tree: TreeDto;
  person: Person;
  name: string;
  isFocus: boolean;
  focusId: string | null;
  hasDescendants: boolean;
}

export const PRIMITIVES = [
  { relation: 'parent', label: 'Add parent' },
  { relation: 'partner', label: 'Add partner' },
  { relation: 'child', label: 'Add child' },
  { relation: 'sibling', label: 'Add sibling' },
] as const;

export function PersonActions({ tree, person, name, isFocus, focusId, hasDescendants }: PersonActionsProps) {
  const editable = canEditTree(tree);
  const base = `/trees/${tree.id}/people/${person.id}`;
  const collapsed = useCollapsed(tree.id).includes(person.id);
  const toggleCollapsed = useCanvasStore((state) => state.toggleCollapsed);
  const openDelete = usePersonDialogs((state) => state.openDelete);
  const compareWith = focusId && focusId !== person.id ? focusId : '';

  return (
    <div className="flex flex-col gap-4 border-t border-line px-5 py-4">
      {editable ? (
        <section aria-labelledby="add-relative-heading" className="flex flex-col gap-2">
          <h3 id="add-relative-heading" className="text-base font-semibold">
            Add a relative of {name}
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {PRIMITIVES.map((primitive) => (
              <Link key={primitive.relation} to={`${base}/add/${primitive.relation}`} className={buttonClasses('secondary', 'justify-start px-3')}>
                <Icon name="user-plus" />
                {primitive.label}
              </Link>
            ))}
            <Link to={`${base}/add/child?pet=1`} className={buttonClasses('secondary', 'justify-start px-3')}>
              <Icon name="user-plus" />
              Add pet
            </Link>
          </div>
          <Link to={`${base}/add`} className={buttonClasses('ghost', 'justify-start px-3')}>
            <Icon name="users" />
            More relatives — grandparent, cousin, in-law…
          </Link>
        </section>
      ) : null}
      <section aria-label={`Other actions for ${name}`} className="flex flex-wrap gap-2">
        {editable ? (
          <>
            <Link to={`${base}/edit`} className={buttonClasses('primary')}>
              <Icon name="pencil" />
              Edit details
            </Link>
            <Link to={`${base}/relationships`} className={buttonClasses('secondary')}>
              <Icon name="link" />
              Relationships
            </Link>
            {!isFocus ? (
              <Button icon="target" onClick={() => setFocusPerson(tree.id, person.id, name)}>
                Set as focus
              </Button>
            ) : null}
          </>
        ) : null}
        <Link to={`/trees/${tree.id}?subtree=${person.id}`} className={buttonClasses('secondary')}>
          <Icon name="tree" />
          View sub-tree
        </Link>
        <Link to={`/trees/${tree.id}/compare?a=${person.id}${compareWith ? `&b=${compareWith}` : ''}`} className={buttonClasses('secondary')}>
          <Icon name="compare" />
          Compare
        </Link>
        {hasDescendants || collapsed ? (
          <Button icon={collapsed ? 'expand' : 'collapse'} onClick={() => toggleCollapsed(tree.id, person.id)}>
            {collapsed ? 'Show descendants' : 'Hide descendants'}
          </Button>
        ) : null}
        {editable ? (
          <>
            {CLIENT_SELF_SERVICE ? (
              <Link to={`${base}/invite`} className={buttonClasses('secondary')}>
                <Icon name="mail" />
                Invite to HearthNest
              </Link>
            ) : null}
            <Link to={`${base}/merge`} className={buttonClasses('secondary')}>
              <Icon name="merge" />
              Merge with…
            </Link>
            <Button variant="danger-quiet" icon="trash" onClick={() => openDelete(person.id)}>
              Delete
            </Button>
          </>
        ) : null}
      </section>
    </div>
  );
}