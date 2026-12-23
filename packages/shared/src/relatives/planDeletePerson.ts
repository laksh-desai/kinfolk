import type { ChangeOp } from '../schemas/changeSet';
import type { TreeGraph } from '../schemas/graph';
import type { Gender, Person } from '../schemas/person';

export type DeleteMode = 'remove' | 'placeholder' | 'with-descendants';

export interface NamedPerson {
  id: string;
  name: string;
}

export interface DeletionRelationship {
  id: string;
  name: string;
  label: string;
}

export interface DeletionImpact {
  name: string;
  relationships: DeletionRelationship[];
  descendants: NamedPerson[];
  wouldOrphan: NamedPerson[];
  modes: DeleteMode[];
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

function displayName(person: Person): string {
  return [person.firstName, person.lastName].filter(Boolean).join(' ').trim() || 'Unnamed person';
}

function collectDescendants(graph: TreeGraph, rootId: string): NamedPerson[] {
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
    .filter((person): person is Person => Boolean(person))
    .map((person) => ({ id: person.id, name: displayName(person) }));
}

export function deletionImpact(graph: TreeGraph, personId: string): DeletionImpact {
  const peopleById = new Map(graph.people.map((person) => [person.id, person]));
  const person = peopleById.get(personId);
  const name = person ? displayName(person) : 'Unnamed person';

  const relationships: DeletionRelationship[] = [];
  const personUnions = graph.unions.filter((union) => union.partnerAId === personId || union.partnerBId === personId);
  const personUnionIds = new Set(personUnions.map((union) => union.id));

  for (const union of personUnions) {
    const partnerId = union.partnerAId === personId ? union.partnerBId : union.partnerAId;
    const partner = partnerId ? peopleById.get(partnerId) : undefined;
    if (partner) {
      relationships.push({ id: partner.id, name: displayName(partner), label: SPOUSE_LABEL[partner.gender] });
    }
  }

  for (const edge of graph.parentChildren) {
    if (personUnionIds.has(edge.unionId)) {
      const child = peopleById.get(edge.childId);
      if (child) {
        relationships.push({ id: child.id, name: displayName(child), label: CHILD_LABEL[child.gender] });
      }
    } else if (edge.childId === personId) {
      const union = graph.unions.find((candidate) => candidate.id === edge.unionId);
      if (union) {
        for (const parentId of [union.partnerAId, union.partnerBId]) {
          const parent = parentId ? peopleById.get(parentId) : undefined;
          if (parent) {
            relationships.push({ id: parent.id, name: displayName(parent), label: PARENT_LABEL[parent.gender] });
          }
        }
      }
    }
  }

  const descendants = collectDescendants(graph, personId);
  const soloUnionIds = new Set(personUnions.filter((union) => union.partnerBId === null).map((union) => union.id));
  const wouldOrphan = graph.parentChildren
    .filter((edge) => soloUnionIds.has(edge.unionId))
    .map((edge) => peopleById.get(edge.childId))
    .filter((child): child is Person => Boolean(child))
    .map((child) => ({ id: child.id, name: displayName(child) }));

  const modes: DeleteMode[] = ['remove'];
  if (relationships.length > 0) modes.push('placeholder');
  if (descendants.length > 0) modes.push('with-descendants');

  return { name, relationships, descendants, wouldOrphan, modes };
}

export function planDeletePerson(
  graph: TreeGraph,
  personId: string,
  mode: DeleteMode = 'remove',
  _options?: unknown,
): ChangeOp[] {
  if (mode === 'placeholder') {
    return [
      {
        op: 'person.update',
        id: personId,
        patch: {
          firstName: '',
          lastName: null,
          maidenName: null,
          nickname: null,
          suffix: null,
          isPlaceholder: true,
        },
      },
    ];
  }

  const ops: ChangeOp[] = [];
  const personIdsToDelete = new Set<string>([personId]);

  if (mode === 'with-descendants') {
    for (const descendant of collectDescendants(graph, personId)) {
      personIdsToDelete.add(descendant.id);
    }
  }

  const unionsToTouch = graph.unions.filter(
    (union) =>
      personIdsToDelete.has(union.partnerAId) ||
      (union.partnerBId !== null && personIdsToDelete.has(union.partnerBId)),
  );
  const unionsBeingDeleted = new Set<string>();

  for (const union of unionsToTouch) {
    const aDeleted = personIdsToDelete.has(union.partnerAId);
    const bDeleted = union.partnerBId === null || personIdsToDelete.has(union.partnerBId);
    if (aDeleted && bDeleted) {
      unionsBeingDeleted.add(union.id);
    }
  }

  for (const edge of graph.parentChildren) {
    if (personIdsToDelete.has(edge.childId) || unionsBeingDeleted.has(edge.unionId)) {
      ops.push({ op: 'parentChild.delete', id: edge.id });
    }
  }

  for (const union of unionsToTouch) {
    if (unionsBeingDeleted.has(union.id)) {
      ops.push({ op: 'union.delete', id: union.id });
    } else {
      const remainingPartner = personIdsToDelete.has(union.partnerAId)
        ? (union.partnerBId as string)
        : union.partnerAId;
      ops.push({
        op: 'union.update',
        id: union.id,
        patch: { partnerAId: remainingPartner, partnerBId: null },
      });
    }
  }

  for (const id of personIdsToDelete) {
    ops.push({ op: 'person.delete', id });
  }

  return ops;
}