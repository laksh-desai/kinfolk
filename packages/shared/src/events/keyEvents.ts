import type { CalendarDay } from '../dates/partialDate';
import type { PartialDate } from '../schemas/dates';
import type { GraphShape } from '../schemas/graph';
import type { Person } from '../schemas/person';

export interface KeyEventPerson {
  id: string;
  name: string;
}

export interface KeyEvent {
  id: string;
  treeId: string;
  treeName: string;
  type: 'birthday' | 'anniversary';
  kind: 'birthday' | 'anniversary';
  title: string;
  month: number;
  on: CalendarDay;
  milestone: number | null;
  people: KeyEventPerson[];
  personId: string;
  personName: string;
  date: PartialDate;
  years: number | null;
  daysUntil: number;
}

export interface EventTree {
  treeId: string;
  treeName: string;
  people: Person[];
  unions: GraphShape['unions'];
}

export function undatablePeople(tree: EventTree): Person[] {
  return tree.people.filter((person) => {
    const birth = person.birthDate;
    if (!birth) return false;
    return birth.month === null || birth.day === null;
  });
}

function dayOfYearUtc(year: number, month: number, day: number): number {
  const start = Date.UTC(year, 0, 1);
  const target = Date.UTC(year, month - 1, day);
  return Math.round((target - start) / 86_400_000);
}

export function daysBetween(from: CalendarDay, to: CalendarDay): number {
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export function nextOccurrence(
  today: CalendarDay,
  month: number,
  day: number,
): { on: CalendarDay; daysUntil: number; occurrenceYear: number } {
  const clampedDay = Math.min(day, new Date(Date.UTC(today.year, month, 0)).getUTCDate());
  let occurrenceYear = today.year;
  let on: CalendarDay = { year: occurrenceYear, month, day: clampedDay };
  let daysUntil = daysBetween(today, on);

  if (daysUntil < 0) {
    occurrenceYear += 1;
    const nextClampedDay = Math.min(day, new Date(Date.UTC(occurrenceYear, month, 0)).getUTCDate());
    on = { year: occurrenceYear, month, day: nextClampedDay };
    daysUntil = daysBetween(today, on);
  }

  return { on, daysUntil, occurrenceYear };
}

function personDisplayName(person: Person): string {
  return [person.firstName, person.lastName].filter(Boolean).join(' ').trim() || 'Unnamed person';
}

export function keyEventsForTree(tree: EventTree, today: CalendarDay, windowDays = 60): KeyEvent[] {
  const events: KeyEvent[] = [];
  const peopleById = new Map(tree.people.map((person) => [person.id, person]));

  for (const person of tree.people) {
    if (person.lifeStatus === 'deceased') continue;
    const birth = person.birthDate;
    if (!birth || birth.month === null || birth.day === null) continue;

    const { on, daysUntil, occurrenceYear } = nextOccurrence(today, birth.month, birth.day);
    if (daysUntil > windowDays) continue;

    const personName = personDisplayName(person);
    const years = birth.year === null ? null : Math.max(0, occurrenceYear - birth.year);

    events.push({
      id: `birthday:${tree.treeId}:${person.id}:${occurrenceYear}`,
      treeId: tree.treeId,
      treeName: tree.treeName,
      type: 'birthday',
      kind: 'birthday',
      title: `${personName}’s birthday`,
      month: birth.month,
      on,
      milestone: years,
      people: [{ id: person.id, name: personName }],
      personId: person.id,
      personName,
      date: birth,
      years,
      daysUntil,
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

    const { on, daysUntil, occurrenceYear } = nextOccurrence(today, start.month, start.day);
    if (daysUntil > windowDays) continue;

    const partners = [partnerA, partnerB].filter((candidate): candidate is Person => Boolean(candidate));
    const people = partners.map((candidate) => ({ id: candidate.id, name: personDisplayName(candidate) }));
    const personName = people.map((entry) => entry.name).join(' & ');
    const years = start.year === null ? null : Math.max(0, occurrenceYear - start.year);

    events.push({
      id: `anniversary:${tree.treeId}:${union.id}:${occurrenceYear}`,
      treeId: tree.treeId,
      treeName: tree.treeName,
      type: 'anniversary',
      kind: 'anniversary',
      title: `${personName}’s anniversary`,
      month: start.month,
      on,
      milestone: years,
      people,
      personId: partnerA.id,
      personName,
      date: start,
      years,
      daysUntil,
    });
  }

  return events;
}

export function keyEvents(trees: ReadonlyArray<EventTree>, today: CalendarDay, windowDays = 60): KeyEvent[] {
  const events = trees.flatMap((tree) => keyEventsForTree(tree, today, windowDays));
  return events.sort(
    (a, b) =>
      a.daysUntil - b.daysUntil ||
      dayOfYearUtc(2000, a.date.month ?? 1, a.date.day ?? 1) - dayOfYearUtc(2000, b.date.month ?? 1, b.date.day ?? 1),
  );
}