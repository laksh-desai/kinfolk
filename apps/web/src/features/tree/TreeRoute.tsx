import { useQuery } from '@tanstack/react-query';
import { needsDetailCount } from '@kinfolk/shared/graph/needsDetail';
import type { TreeGraph } from '@kinfolk/shared/schemas/graph';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLoaderData, useMatch, useNavigate, useSearchParams, type LoaderFunctionArgs } from 'react-router-dom';
import { buttonClasses } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { Menu, MenuItem } from '../../components/Menu';
import { Pill } from '../../components/Pill';
import { getTreeViewPreference, setTreeViewPreference, type TreeViewPreference } from '../../lib/preferences';
import { queryClient } from '../../lib/queryClient';
import type { CardMenuItem } from '../../canvas/CardMenu';
import { TreeCanvas } from '../../canvas/TreeCanvas';
import { useCanvasStore, useCollapsed } from '../../canvas/useCanvasStore';
import { ExportMenu } from '../export/ExportMenu';
import { setFocusPerson } from './editing/focusPerson';
import { SaveIndicator } from './editing/SaveIndicator';
import { UndoRedoButtons } from './editing/UndoRedoButtons';
import { DeleteTreeDialog } from './header/DeleteTreeDialog';
import { TreePageHeader } from './header/TreePageHeader';
import { TreeSearch } from './header/TreeSearch';
import { TreeSettingsMenu } from './header/TreeSettingsMenu';
import { TreeTitle } from './header/TreeTitle';
import { ViewSwitch } from './header/ViewSwitch';
import { TreeOutline } from './list/TreeOutline';
import { PRIMITIVES } from './people/PersonActions';
import { usePersonDialogs } from './people/personDialogStore';
import { canEditTree } from './treePermissions';
import { treeGraphQuery, type TreeGraphResponse } from './treeQueries';
import { useTreeView } from './useTreeView';
import { CLIENT_SELF_SERVICE } from '../../lib/audience';
import { relationLabel } from './useTreeView';

export async function loader({ params }: LoaderFunctionArgs) {
  return queryClient.ensureQueryData(treeGraphQuery(params.treeId ?? ''));
}

const ROLE_LABEL = { owner: null, editor: 'You can edit', viewer: 'View only', reviewer: 'Reviewing' } as const;

const DeletePersonDialog = lazy(() => import('./people/DeletePersonDialog').then((module) => ({ default: module.DeletePersonDialog })));
const LinkedTreeBreadcrumb = lazy(() => import('../collaboration/LinkedTreeBreadcrumb').then((module) => ({ default: module.LinkedTreeBreadcrumb })));
const ReviewBanner = lazy(() => import('../review/ReviewBanner').then((module) => ({ default: module.ReviewBanner })));

function buildSubtreeGraph(graph: TreeGraph, rootId: string): TreeGraph {
  const includedPeople = new Set<string>([rootId]);
  const includedUnions = new Set<string>();
  const queue: string[] = [rootId];

  while (queue.length > 0) {
    const currentId = queue.shift() as string;
    for (const union of graph.unions) {
      if (union.partnerAId === currentId || union.partnerBId === currentId) {
        includedUnions.add(union.id);
        const partnerId = union.partnerAId === currentId ? union.partnerBId : union.partnerAId;
        if (partnerId) includedPeople.add(partnerId);
      }
    }
    for (const edge of graph.parentChildren) {
      if (includedUnions.has(edge.unionId) && !includedPeople.has(edge.childId)) {
        includedPeople.add(edge.childId);
        queue.push(edge.childId);
      }
    }
  }

  return {
    people: graph.people.filter((person) => includedPeople.has(person.id)),
    unions: graph.unions.filter((union) => includedUnions.has(union.id)),
    parentChildren: graph.parentChildren.filter((edge) => includedUnions.has(edge.unionId) && includedPeople.has(edge.childId)),
    focusPersonId: rootId,
  };
}

export function Component() {
  const initial = useLoaderData() as TreeGraphResponse;
  const treeId = initial.tree.id;
  const { data } = useQuery({ ...treeGraphQuery(treeId), initialData: initial });
  const collapsed = useCollapsed(treeId);
  const toggleCollapsed = useCanvasStore((state) => state.toggleCollapsed);
  const setHelpOpen = useCanvasStore((state) => state.setHelpOpen);
  const navigate = useNavigate();
  const personMatch = useMatch('/trees/:treeId/people/:personId/*');
  const compareMatch = useMatch('/trees/:treeId/compare');
  const [searchParams] = useSearchParams();
  const subtreeId = searchParams.get('subtree');
  const activeGraph = useMemo(() => {
    if (!subtreeId || !data.graph.people.some((person) => person.id === subtreeId)) return data.graph;
    return buildSubtreeGraph(data.graph, subtreeId);
  }, [data.graph, subtreeId]);
  const isSubtree = activeGraph !== data.graph;

  const view = useTreeView(activeGraph, collapsed);
  const selectedId = personMatch?.params.personId ?? null;
  const { tree } = data;
  const editable = canEditTree(tree);
  const deletingId = usePersonDialogs((state) => state.deletingId);
  const openDelete = usePersonDialogs((state) => state.openDelete);
  const closeDelete = usePersonDialogs((state) => state.close);
  const [renaming, setRenaming] = useState(false);
  const [deletingTree, setDeletingTree] = useState(false);

  const viewParam = searchParams.get('view');
  const requestedView: TreeViewPreference | null = viewParam === 'list' || viewParam === 'canvas' ? viewParam : null;
  const [savedView, setSavedView] = useState(getTreeViewPreference);
  const viewMode = requestedView ?? savedView;
  useEffect(() => {
    if (!requestedView) return;
    setTreeViewPreference(requestedView);
    setSavedView(requestedView);
  }, [requestedView]);

  const onSelect = useCallback(
    (personId: string | null, options?: { openPanel?: boolean }) => {
      const suffix = subtreeId ? `?subtree=${subtreeId}` : '';
      if (!personId) {
        navigate(`/trees/${treeId}${suffix}`, { replace: true });
        return;
      }
      navigate(`/trees/${treeId}/people/${personId}${suffix}`, { replace: true, state: options?.openPanel ? { focusPanel: true } : undefined });
    },
    [navigate, treeId, subtreeId],
  );

  const fromTreeId = searchParams.get('from');
  const personHref = useCallback((personId: string) => `/trees/${treeId}/people/${personId}${subtreeId ? `?subtree=${subtreeId}` : ''}`, [treeId, subtreeId]);

  const compareA = compareMatch ? searchParams.get('a') : null;
  const compareB = compareMatch ? searchParams.get('b') : null;
  const highlightPath = useMemo(() => {
    if (!compareA || !compareB || compareA === compareB || !view.index.person(compareA) || !view.index.person(compareB)) return null;
    return view.resolve(compareA, compareB).path;
  }, [compareA, compareB, view]);

  const cardMenuItems = useCallback(
    (personId: string): CardMenuItem[] => {
      const name = view.names.get(personId) ?? 'this person';
      const base = `/trees/${treeId}/people/${personId}`;
      const focusId = view.graph.focusPersonId;
      const node = view.layout.nodes.find((candidate) => candidate.personId === personId);
      const isCollapsed = collapsed.includes(personId);
      const items: CardMenuItem[] = [{ label: 'Open details', icon: 'user', movesFocus: true, onSelect: () => navigate(base, { state: { focusPanel: true } }) }];
      if (editable) {
        items.push({ separator: true, key: 'add' });
        for (const primitive of PRIMITIVES) {
          items.push({ label: primitive.label, icon: 'user-plus', movesFocus: true, onSelect: () => navigate(`${base}/add/${primitive.relation}`) });
        }
        items.push({ label: 'More relatives…', icon: 'users', movesFocus: true, onSelect: () => navigate(`${base}/add`) });
        items.push({ separator: true, key: 'edit' });
        items.push({ label: 'Edit details', icon: 'pencil', movesFocus: true, onSelect: () => navigate(`${base}/edit`) });
        items.push({ label: 'Relationships', icon: 'link', movesFocus: true, onSelect: () => navigate(`${base}/relationships`) });
        if (focusId !== personId) {
          items.push({ label: 'Set as focus', icon: 'target', onSelect: () => setFocusPerson(treeId, personId, name) });
        }
      }
      items.push({ label: 'View sub-tree', icon: 'tree', onSelect: () => navigate(`/trees/${treeId}?subtree=${personId}`) });
      items.push({ separator: true, key: 'view' });
      items.push({
        label: 'Compare…',
        icon: 'compare',
        movesFocus: true,
        onSelect: () => navigate(`/trees/${treeId}/compare?a=${personId}${focusId && focusId !== personId ? `&b=${focusId}` : ''}`),
      });
      if (node?.hasDescendants || isCollapsed) {
        items.push({ label: isCollapsed ? 'Show descendants' : 'Hide descendants', icon: isCollapsed ? 'expand' : 'collapse', onSelect: () => toggleCollapsed(treeId, personId) });
      }
      if (editable) {
        items.push({ label: 'Merge with…', icon: 'merge', movesFocus: true, onSelect: () => navigate(`${base}/merge`) });
        items.push({ label: 'Delete…', icon: 'trash', tone: 'danger', movesFocus: true, onSelect: () => openDelete(personId) });
      }
      return items;
    },
    [view, treeId, collapsed, editable, navigate, toggleCollapsed, openDelete],
  );

  const roleLabel = ROLE_LABEL[tree.role];
  const needsDetail = needsDetailCount(activeGraph.people);
  const count = activeGraph.people.length;
  const subtreeName = subtreeId ? (view.names.get(subtreeId) ?? 'this person') : '';

  return (
    <main id="main" tabIndex={-1} className="flex h-[calc(100dvh-4rem)] min-h-0 flex-col outline-none">
      <TreePageHeader
        title={<TreeTitle tree={tree} editing={renaming} onEditingChange={setRenaming} />}
        afterTitle={
          tree.role === 'owner' && !renaming ? (
            <TreeSettingsMenu
              treeName={tree.name}
              onRename={() => setRenaming(true)}
              onDelete={() => setDeletingTree(true)}
              onLinkRequests={CLIENT_SELF_SERVICE ? () => navigate(`/trees/${treeId}/link-requests`) : null}
            />
          ) : null
        }
        status={tree.status}
        pills={roleLabel ? <Pill icon={tree.role === 'viewer' ? 'eye' : 'users'}>{roleLabel}</Pill> : null}
        peopleCount={count}
      >
        {count > 0 ? <ViewSwitch view={viewMode} /> : null}
        {editable ? <SaveIndicator treeId={treeId} /> : null}
        {editable ? <UndoRedoButtons treeId={treeId} /> : null}
        {editable && count > 0 ? (
          <Link to={`/trees/${treeId}/add`} className={buttonClasses('primary', 'px-3')}>
            <Icon name="user-plus" />
            Add person
          </Link>
        ) : null}
        <Link to={`/trees/${treeId}/access`} className={buttonClasses('secondary', 'px-3')}>
          <Icon name="share" />
          {tree.role === 'owner' ? 'Share' : 'People with access'}
        </Link>
        {CLIENT_SELF_SERVICE && tree.role === 'owner' && (tree.status === 'draft' || tree.status === 'approved') && count > 0 ? (
          <Link to={`/trees/${treeId}/review`} className={buttonClasses('secondary', 'px-3')}>
            <Icon name="shield" />
            Send for review
          </Link>
        ) : null}
        {count > 0 ? (
          <ExportMenu
            input={{
              graph: view.graph,
              layout: view.layout,
              treeName: tree.name,
              relationOf: (personId) => (view.index.person(personId)?.gender === 'pet' ? null : (relationLabel(view, personId) ?? null)),
            }}
          />
        ) : null}
        {count > 0 || editable ? (
          <Menu
            trigger={
              <button type="button" className={buttonClasses('secondary', 'px-3')}>
                <Icon name="more" />
                Tools
              </button>
            }
            label="Tools"
            labelHidden
          >
            {count > 0 ? (
              <MenuItem icon="list" onSelect={() => navigate(`/trees/${treeId}/needs-detail`)}>
                Needs detail{needsDetail > 0 ? ` (${needsDetail})` : ''}
              </MenuItem>
            ) : null}
            {count > 0 ? (
              <MenuItem icon="compare" onSelect={() => navigate(`/trees/${treeId}/compare${selectedId ? `?a=${selectedId}` : ''}`)}>
                Compare two people
              </MenuItem>
            ) : null}
            {editable ? (
              <MenuItem icon="import" onSelect={() => navigate(`/trees/${treeId}/import`)}>
                Import from a file
              </MenuItem>
            ) : null}
            {count > 0 ? (
              <MenuItem icon="keyboard" onSelect={() => setHelpOpen(true)}>
                Keyboard shortcuts
              </MenuItem>
            ) : null}
          </Menu>
        ) : null}
      </TreePageHeader>
      {isSubtree ? (
        <div className="flex items-center justify-between gap-3 border-b border-line bg-sunken px-4 py-2 text-sm">
          <p className="font-medium text-ink">
            Viewing <span className="font-semibold">{subtreeName}</span>’s sub-tree (spouse(s) and descendants only).
          </p>
          <Link to={`/trees/${treeId}`} className={buttonClasses('secondary', 'px-3 py-1.5 text-sm')}>
            Back to full tree
          </Link>
        </div>
      ) : null}
      {fromTreeId ? (
        <Suspense fallback={null}>
          <LinkedTreeBreadcrumb fromTreeId={fromTreeId} personId={searchParams.get('person')} />
        </Suspense>
      ) : null}
      {tree.status !== 'draft' ? (
        <Suspense fallback={null}>
          <ReviewBanner tree={tree} />
        </Suspense>
      ) : null}
      <div className="flex min-h-0 flex-1">
        <div className="relative min-h-0 min-w-0 flex-1">
          {count > 0 ? <TreeSearch view={view} onChoose={onSelect} showTrigger={viewMode === 'list'} /> : null}
          {count === 0 ? (
            <EmptyState
              icon="tree"
              title="No one in this family tree yet"
              className="py-16"
              action={
                editable ? (
                  <>
                    <Link to={`/trees/${treeId}/add`} className={buttonClasses('primary')}>
                      <Icon name="user-plus" />
                      Add the first person
                    </Link>
                    <Link to={`/trees/${treeId}/import`} className={buttonClasses('secondary')}>
                      <Icon name="import" />
                      Import from a file
                    </Link>
                  </>
                ) : null
              }
            >
              {editable
                ? 'Start with one person — usually the client. From them you can add parents, partners, children, and siblings, and grow the tree in any direction.'
                : 'The owner hasn’t added anyone yet. People will appear here as soon as they do.'}
            </EmptyState>
          ) : viewMode === 'list' ? (
            <TreeOutline view={view} selectedId={selectedId} personHref={personHref} editTreeId={editable ? treeId : null} />
          ) : (
            <TreeCanvas treeId={treeId} view={view} selectedId={selectedId} onSelect={onSelect} highlightPath={highlightPath} cardMenuItems={cardMenuItems} />
          )}
        </div>
        <Outlet context={{ view, tree, onSelect }} />
      </div>
      {tree.role === 'owner' ? <DeleteTreeDialog tree={tree} peopleCount={count} open={deletingTree} onOpenChange={setDeletingTree} /> : null}
      {deletingId && editable ? (
        <Suspense fallback={null}>
          <DeletePersonDialog tree={tree} view={view} personId={deletingId} onClose={closeDelete} />
        </Suspense>
      ) : null}
    </main>
  );
}