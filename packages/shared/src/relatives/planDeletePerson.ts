import type { ChangeOp } from '../schemas/changeSet';
import type { TreeGraph } from '../schemas/graph';
import type { Gender, Person } from '../schemas/person';

export type DeleteMode = 'detach' | 'delete_subtree';

export interface DeletionImpact {
  person: Person;
  unionIds: string[];
  parentChildIds: string[];
  descendants: Person[];
  orphanedChildren: Person[];
}

export interface DeletePlan {
  ops: ChangeOp[];
  impact: DeletionImpact;
  headline: string;
  summary: string;
}

const SPOUSE_LABEL: Record<Gender, string> = {
  male: 'Husband',
  female: 'Wife',
  other: 'Partner',
  pet: 'Partner',
  unknown: 'Partner',
};

const CHILD_LABEL: Record<Gender, string> = {
  male: 'Son',
  female: 'Daughter',
  other: 'Child',
  pet: 'Pet',
  unknown: 'Child',
};

const PARENT_LABEL: Record<Gender, string> = {
  male: 'Father',
  female: 'Mother',
  other: 'Parent',
  pet: 'Parent',
  unknown: 'Parent',
};

export function spouseLabel(gender: Gender): string {
  return SPOUSE_LABEL[gender];
}

export function childLabel(gender: Gender): string {
  return CHILD_LABEL[gender];
}

export function parentLabel(gender: Gender): string {
  return PARENT_LABEL[gender];
}

function collectDescendants(graph: TreeGraph, rootId: string): Person[] {
  const peopleById = new Map(graph.people.map((person) => [person.id, person]));
  const visited = new Set<string>();
  const queue: string[] = [rootId];

  while (queue.length > 0) {
    const currentId = queue.shift() as string;
    const unionIds = new Set(
      graph.unions
        .filter((union) => union.partnerAId === currentId || union.partnerBId === currentId)
        .map((union) => union.id),
    );
    for (const edge of graph.parentChildren) {
      if (unionIds.has(edge.unionId) && edge.childId !== rootId && !visited.has(edge.childId)) {
        visited.add(edge.childId);
        queue.push(edge.childId);
      }
    }
  }

  return [...visited]
    .map((id) => peopleById.get(id))
    .filter((person): person is Person => Boolean(person));
}

export function deletionImpact(graph: TreeGraph, personId: string): DeletionImpact {
  const peopleById = new Map(graph.people.map((person) => [person.id, person]));
  const person = peopleById.get(personId) as Person;
  const unionIds = graph.unions
    .filter((union) => union.partnerAId === personId || union.partnerBId === personId)
    .map((union) => union.id);
  const unionIdSet = new Set(unionIds);
  const parentChildIds = graph.parentChildren
    .filter((edge) => edge.childId === personId || unionIdSet.has(edge.unionId))
    .map((edge) => edge.id);
  const descendants = collectDescendants(graph, personId);

  const remainingEdges = graph.parentChildren.filter((edge) => !parentChildIds.includes(edge.id));
  const childIdsFromUnions = new Set(
    graph.parentChildren.filter((edge) => unionIdSet.has(edge.unionId)).map((edge) => edge.childId),
  );
  const orphanedChildren = [...childIdsFromUnions]
    .filter((childId) => !remainingEdges.some((edge) => edge.childId === childId))
    .map((childId) => peopleById.get(childId))
    .filter((candidate): candidate is Person => Boolean(candidate));

  return { person, unionIds, parentChildIds, descendants, orphanedChildren };
}

export function planDeletePerson(graph: TreeGraph, personId: string, mode: DeleteMode = 'detach'): DeletePlan {
  const impact = deletionImpact(graph, personId);
  const ops: ChangeOp[] = [];
  const personIdsToDelete = new Set<string>([personId]);

  if (mode === 'delete_subtree') {
    for (const descendant of impact.descendants) personIdsToDelete.add(descendant.id);
  }

  const unionsToRemove = graph.unions.filter(
    (union) =>
      union.partnerAId === personId ||
      union.partnerBId === personId ||
      (mode === 'delete_subtree' &&
        (personIdsToDelete.has(union.partnerAId) || (union.partnerBId !== null && personIdsToDelete.has(union.partnerBId)))),
  );
  const unionIdsToRemove = new Set(unionsToRemove.map((union) => union.id));

  for (const edge of graph.parentChildren) {
    if (
      edge.childId === personId ||
      unionIdsToRemove.has(edge.unionId) ||
      (mode === 'delete_subtree' && personIdsToDelete.has(edge.childId))
    ) {
      ops.push({ op: 'parentChild.remove', id: edge.id });
    }
  }

  for (const union of unionsToRemove) {
    if (mode === 'detach' && union.partnerBId !== null) {
      const remainingPartner = union.partnerAId === personId ? union.partnerBId : union.partnerAId;
      ops.push({
        op: 'union.update',
        id: union.id,
        patch: { partnerAId: remainingPartner, partnerBId: null },
      });
    } else {
      ops.push({ op: 'union.remove', id: union.id });
    }
  }

  for (const id of personIdsToDelete) {
    ops.push({ op: 'person.remove', id });
  }

  const name = personDisplayNameFallback(impact.person);
  return {
    ops,
    impact,
    headline: `Remove ${name}`,
    summary:
      mode === 'delete_subtree'
        ? `Removes ${name} and ${impact.descendants.length} descendant(s).`
        : `Removes ${name} from the tree.`,
  };
}

function personDisplayNameFallback(person: Person): string {
  return [person.firstName, person.lastName].filter(Boolean).join(' ').trim() || 'this person';
}