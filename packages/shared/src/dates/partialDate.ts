import type { PartialDate } from '../schemas/dates';
import type { LifeStatus } from '../schemas/person';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface CalendarDay {
  year: number;
  month: number;
  day: number;
}

export function formatPartialDate(date: PartialDate, style: 'short' | 'long' = 'short'): string {
  const months = style === 'long' ? MONTHS_LONG : MONTHS_SHORT;
  const prefix = date.approximate ? 'c. ' : '';
  const month = date.month === null ? '' : (months[date.month - 1] ?? '');
  if (date.year === null) {
    if (month && date.day !== null) return `${prefix}${month} ${date.day}`;
    return `${prefix}${month}`;
  }
  const head = date.month !== null && date.day !== null ? `${month} ${date.day},` : month;
  return `${prefix}${head ? `${head} ` : ''}${date.year}`;
}

export function formatNumericDate(date: PartialDate | null | undefined, fallbackYear?: number | null): string | null {
  const resolved = date ?? (fallbackYear ? { year: fallbackYear, month: null, day: null, approximate: false } : null);
  if (!resolved) return null;
  const prefix = resolved.approximate ? 'c. ' : '';
  const mm = resolved.month !== null ? String(resolved.month).padStart(2, '0') : null;
  const dd = resolved.day !== null ? String(resolved.day).padStart(2, '0') : null;
  if (resolved.year === null) {
    if (mm && dd) return `${prefix}${mm}/${dd}`;
    if (mm) return `${prefix}${mm}`;
    return null;
  }
  const yyyy = String(resolved.year);
  if (mm && dd) return `${prefix}${mm}/${dd}/${yyyy}`;
  if (mm) return `${prefix}${mm}/${yyyy}`;
  return `${prefix}${yyyy}`;
}

function yearText(date: PartialDate): string {
  if (date.year === null) return '';
  return `${date.approximate ? 'c. ' : ''}${date.year}`;
}

export function lifespanLabel(person: { lifeStatus: LifeStatus; birthDate?: PartialDate | null; deathDate?: PartialDate | null; birthYear?: number | null }): string | null {
  const birth = person.birthDate ?? (person.birthYear ? { year: person.birthYear, month: null, day: null, approximate: false } : null);
  const death = person.deathDate ?? null;
  const birthYear = birth?.year != null ? yearText(birth) : '';
  const deathYear = death?.year != null ? yearText(death) : '';
  if (person.lifeStatus === 'deceased') {
    if (birthYear && deathYear) return `${birthYear}–${deathYear}`;
    if (birthYear) return `${birthYear}–?`;
    if (deathYear) return `d. ${deathYear}`;
    return 'Deceased';
  }
  if (birthYear) return `b. ${birthYear}`;
  return null;
}

export function ageOn(birth: PartialDate, on: CalendarDay): { years: number; exact: boolean } | null {
  if (birth.year === null) return null;
  let years = on.year - birth.year;
  if (birth.month === null) return years >= 0 ? { years: Math.max(0, years - 1), exact: false } : null;
  if (on.month < birth.month || (on.month === birth.month && birth.day !== null && on.day < birth.day)) years -= 1;
  if (years < 0) return null;
  return { years, exact: birth.day !== null && !birth.approximate };
}

export function ageLabel(
  person: { lifeStatus: LifeStatus; birthDate?: PartialDate | null; birthYear?: number | null },
  today: CalendarDay,
): string | null {
  if (person.lifeStatus === 'deceased') return null;
  const birth = person.birthDate ?? (person.birthYear ? { year: person.birthYear, month: null, day: null, approximate: false } : null);
  if (!birth || birth.year === null) return null;
  const age = ageOn(birth, today);
  if (!age) return null;
  return age.exact ? `Age ${age.years}` : `Age about ${age.years}`;
}

export function cardLabel(
  person: { lifeStatus: LifeStatus; birthDate?: PartialDate | null; deathDate?: PartialDate | null; birthYear?: number | null },
  today: CalendarDay,
): string | null {
  return ageLabel(person, today) ?? lifespanLabel(person);
}

export function comparePartialDates(a: PartialDate | null | undefined, b: PartialDate | null | undefined): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const yearA = a.year ?? Number.MAX_SAFE_INTEGER;
  const yearB = b.year ?? Number.MAX_SAFE_INTEGER;
  if (yearA !== yearB) return yearA - yearB;
  const monthA = a.month ?? 13;
  const monthB = b.month ?? 13;
  if (monthA !== monthB) return monthA - monthB;
  return (a.day ?? 32) - (b.day ?? 32);
}

export function isSameFullDate(a: PartialDate | null | undefined, b: PartialDate | null | undefined): boolean {
  return Boolean(a && b && a.year !== null && a.month !== null && a.day !== null && a.year === b.year && a.month === b.month && a.day === b.day);
}

export function toCalendarDay(date: Date): CalendarDay {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}