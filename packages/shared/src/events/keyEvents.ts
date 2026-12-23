import type { CalendarDay } from '../dates/partialDate';
import type { PartialDate } from '../schemas/dates';
import type { GraphShape } from '../schemas/graph';
import type { Gender, LifeStatus } from '../schemas/person';

export interface EventPerson {
  id: string;
  firstName: string;
  lastName: string | null;
  gender?: Gender;
  lifeStatus: LifeStatus;
  birthDate?: PartialDate | null;
  isPlaceholder?: boolean;
}

export interface KeyEventPerson {
  id: string;
  name: string;
}

export interface KeyEvent {
  id: string;
  treeId: string;
  treeName: string;
  type: 'birthday' | 'anniversary';
  title: string;
  month: number;
  day: number;
  on: CalendarDay;
  daysUntil: number;
  milestone: number | null;
  people: KeyEventPerson[];
  approximate?: boolean;
}

export interface EventTree {
  treeId: string;
  treeName: string;
  people: EventPerson[];
  unions: GraphShape['unions'];
}

export function undatablePeople(tree: EventTree): EventPerson[] {
  return tree.people.filter((person) => {
    const birth = person.birthDate;
    if (!birth) return false;
    return birth.month === null || birth.day === null;
  });
}

export function daysBetween(from: CalendarDay, to: CalendarDay): number {
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export function nextOccurrence(month: number, day: number, today: CalendarDay): CalendarDay {
  const clampedDay = Math.min(day, new Date(Date.UTC(today.year, month, 0)).getUTCDate());
  let year = today.year;
  let candidate: CalendarDay = { year, month, day: clampedDay };

  if (daysBetween(today, candidate) < 0) {
    year += 1;
    const nextClampedDay = Math.min(day, new Date(Date.UTC(year, month, 0)).getUTCDate());
    candidate = { year, month, day: nextClampedDay };
  }

  return candidate;
}

function personDisplayName(person: EventPerson): string {
  return [person.firstName, person.lastName].filter(Boolean).join(' ').trim() || 'Unnamed person';
}

export function keyEventsForTree(tree: EventTree, today: CalendarDay, windowDays = 60): KeyEvent[] {
  const events: KeyEvent[] = [];
  const peopleById = new Map(tree.people.map((person) => [person.id, person]));

  for (const person of tree.people) {
    if (person.lifeStatus === 'deceased') continue;
    const birth = person.birthDate;
    if (!birth || birth.month === null || birth.day === null) continue;

    const on = nextOccurrence(birth.month, birth.day, today);
    const daysUntil = daysBetween(today, on);
    if (daysUntil > windowDays) continue;

    const personName = personDisplayName(person);
    const milestone = birth.year === null ? null : Math.max(0, on.year - birth.year);

    events.push({
      id: `birthday:${tree.treeId}:${person.id}:${on.year}`,
      treeId: tree.treeId,
      treeName: tree.treeName,
      type: 'birthday',
      title: `${personName}’s birthday`,
      month: birth.month,
      day: birth.day,
      on,
      daysUntil,
      milestone,
      people: [{ id: person.id, name: personName }],
      approximate: birth.approximate,
    });
  }

  for (const union of tree.unions) {
    if (union.status !== 'current') continue;
    const start = union.startDate;
    if (!start || start.month === null || start.day === null) continue;

    const partnerA = peopleById.get(union.partnerAId);
    const partnerB = union.partnerBId ? peopleById.get(union.partnerBId) : undefined;
    if (!partnerA || partnerA.lifeStatus === 'deceased') continue;
    if (partnerB && partnerB.lifeStatus === 'deceased') continue;

    const on = nextOccurrence(start.month, start.day, today);
    const daysUntil = daysBetween(today, on);
    if (daysUntil > windowDays) continue;

    const partners = [partnerA, partnerB].filter((candidate): candidate is EventPerson => Boolean(candidate));
    const people = partners.map((candidate) => ({ id: candidate.id, name: personDisplayName(candidate) }));
    const label = people.map((entry) => entry.name).join(' & ');
    const milestone = start.year === null ? null : Math.max(0, on.year - start.year);

    events.push({
      id: `anniversary:${tree.treeId}:${union.id}:${on.year}`,
      treeId: tree.treeId,
      treeName: tree.treeName,
      type: 'anniversary',
      title: `${label}’s anniversary`,
      month: start.month,
      day: start.day,
      on,
      daysUntil,
      milestone,
      people,
      approximate: start.approximate,
    });
  }

  return events;
}

export function keyEvents(trees: ReadonlyArray<EventTree>, today: CalendarDay, windowDays = 60): KeyEvent[] {
  return trees
    .flatMap((tree) => keyEventsForTree(tree, today, windowDays))
    .sort((a, b) => a.daysUntil - b.daysUntil || a.month - b.month || a.day - b.day);
}