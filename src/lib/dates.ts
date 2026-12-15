/** Dates locales au format ISO "AAAA-MM-JJ" (jamais d'heure, jamais d'UTC). */

export type ISODate = string; // "2026-12-10"
export type MonthKey = string; // "2026-12"

const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(): ISODate {
  return toISO(new Date());
}

export function parseISO(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // midi : évite les soucis de changement d'heure
}

export function addDays(s: ISODate, n: number): ISODate {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function monthOf(s: ISODate): MonthKey {
  return s.slice(0, 7);
}

export function addMonths(m: MonthKey, n: number): MonthKey {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + n, 1, 12);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function daysInMonth(m: MonthKey): number {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo, 0).getDate();
}

export function firstDay(m: MonthKey): ISODate {
  return `${m}-01`;
}

export function lastDay(m: MonthKey): ISODate {
  return `${m}-${pad(daysInMonth(m))}`;
}

export function monthDays(m: MonthKey): ISODate[] {
  return Array.from({ length: daysInMonth(m) }, (_, i) => `${m}-${pad(i + 1)}`);
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export function monthName(m: MonthKey): string {
  return MOIS[Number(m.slice(5, 7)) - 1];
}

/** "décembre 2026" */
export function formatMonth(m: MonthKey): string {
  return `${monthName(m)} ${m.slice(0, 4)}`;
}

/** "mercredi 10 décembre" */
export function formatDayLong(s: ISODate): string {
  const d = parseISO(s);
  return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]}`;
}

/** "10/12/2026" */
export function formatDayShort(s: ISODate): string {
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

/** Lundi = 0 … dimanche = 6 (calendrier à la française). */
export function weekdayMonFirst(s: ISODate): number {
  return (parseISO(s).getDay() + 6) % 7;
}

export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86_400_000);
}
