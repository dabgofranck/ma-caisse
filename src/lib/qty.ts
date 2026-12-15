/** Quantités : entières (bouteilles…) ou décimales (kg). Affichage avec virgule. */

export interface Unit {
  name: string;
  /** Accepte les décimales (ex. 2,5 kg). */
  decimal: boolean;
}

export const DEFAULT_UNITS: Unit[] = [
  { name: 'bouteille', decimal: false },
  { name: 'kg', decimal: true },
  { name: 'tas', decimal: false },
  { name: 'plat', decimal: false },
  { name: 'sachet', decimal: false },
  { name: 'pièce', decimal: false },
  { name: 'casier', decimal: false },
];

export function unitIsDecimal(units: readonly Unit[], name: string | undefined): boolean {
  return !!units.find((u) => u.name === name)?.decimal;
}

/** Arrondi à 3 décimales pour éviter 0,1 + 0,2 = 0,30000000000000004. */
export const roundQty = (q: number) => Math.round(q * 1000) / 1000;

export function formatNumber(q: number): string {
  const r = roundQty(q);
  const s = Math.abs(r).toLocaleString('fr-FR', { maximumFractionDigits: 3 }).replace(/\s/g, '\u00A0');
  return (r < 0 ? '−' : '') + s;
}

function plural(unit: string, q: number) {
  if (Math.abs(q) < 2 || unit === 'kg' || /[sx]$/.test(unit)) return unit;
  return unit + 's';
}

/** 24 -> "24 bouteilles" ; 2.5 -> "2,5 kg" */
export function formatQty(q: number, unit: string): string {
  return `${formatNumber(q)}\u00A0${plural(unit, q)}`;
}

/** "2,5" -> 2.5 ; si l'unité n'accepte pas les décimales : null pour "2,5". */
export function parseQty(text: string, decimal: boolean): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '' || !/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  if (!decimal && !Number.isInteger(n)) return null;
  return roundQty(n);
}
