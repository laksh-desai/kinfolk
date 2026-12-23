import type { CalendarDay } from '../dates/partialDate';
import type { PartialDate } from '../schemas/dates';
import type { GraphShape } from '../schemas/graph';
import type { Person } from '../schemas/person';

export interface KeyEvent {
  id: string;
  treeId: string;
  treeName: string;
  personId: string;
  personName: string;
  kind: 'birthday' | 'anniversary';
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

function daysUntilNextOccurrence(today: CalendarDay, month: number, day: number): { daysUntil: number; occurrenceYear: number } {
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const clampedDay = Math.min(day, new Date(Date.UTC(today.year, month, 0)).getUTCDate());
  let candidateUtc = Date.UTC(today.year, month - 1, clampedDay);
  let occurrenceYear = today.year;

  if (candidateUtc < todayUtc) {
    occurrenceYear += 1;
    const nextClampedDay = Math.min(day, new Date(Date.UTC(occurrenceYear, month, 0)).getUTCDate());
    candidateUtc = Date.UTC(occurrenceYear, month - 1, nextClampedDay);
  }

  return {
    daysUntil: Math.round((candidateUtc - todayUtc) / 86_400_000),
    occurrenceYear,
  };
}

export function keyEvents(trees: ReadonlyArray<EventTree>, today: CalendarDay, windowDays = 60): KeyEvent[] {
  const events: KeyEvent[] = [];

  for (const tree of trees) {
    const peopleById = new Map(tree.people.map((person) => [person.id, person]));

    for (const person of tree.people) {
      if (person.lifeStatus === 'deceased') continue;
      const birth = person.birthDate;
      if (!birth || birth.month === null || birth.day === null) continue;

      const { daysUntil, occurrenceYear } = daysUntilNextOccurrence(today, birth.month, birth.day);
      if (daysUntil > windowDays) continue;

      const years = birth.year === null ? null : Math.max(0, occurrenceYear - birth.year);
      const personName = [person.firstName, person.lastName].filter(Boolean).join(' ').trim() || 'Unnamed person';

      events.push({
        id: `birthday:${tree.treeId}:${person.id}:${occurrenceYear}`,
        treeId: tree.treeId,
        treeName: tree.treeName,
        personId: person.id,
        personName,
        kind: 'birthday',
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

      const { daysUntil, occurrenceYear } = daysUntilNextOccurrence(today, start.month, start.day);
      if (daysUntil > windowDays) continue;

      const years = start.year === null ? null : Math.max(0, occurrenceYear - start.year);
      const names = [partnerA, partnerB]
        .filter((p): p is Person => Boolean(p))
        .map((p) => [p.firstName, p.lastName].filter(Boolean).join(' ').trim() || 'Unnamed person');

      events.push({
        id: `anniversary:${tree.treeId}:${union.id}:${occurrenceYear}`,
        treeId: tree.treeId,
        treeName: tree.treeName,
        personId: partnerA.id,
        personName: names.join(' & '),
        kind: 'anniversary',
        date: start,
        years,
        daysUntil,
      });
    }
  }

  return events.sort((a, b) => a.daysUntil - b.daysUntil || dayOfYearUtc(2000, a.date.month ?? 1, a.date.day ?? 1) - dayOfYearUtc(2000, b.date.month ?? 1, b.date.day ?? 1));
}