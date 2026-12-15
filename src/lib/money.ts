/** Montants : toujours des entiers en FCFA. */

const NBSP = '\u00A0';

/** 45000 -> "45 000" (espaces insécables, lisible et sans retour à la ligne). */
export function groupDigits(n: number, sep: string = NBSP): string {
  const abs = Math.abs(Math.round(n));
  return String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/** 45000 -> "45 000 F" ; -20000 -> "−20 000 F". */
export function formatF(n: number, sep: string = NBSP): string {
  const s = groupDigits(n, sep) + sep + 'F';
  return n < 0 ? '−' + s : s;
}

/** Toujours avec le signe : "+ 13 000 F", "− 20 000 F", "0 F". */
export function formatSigned(n: number, sep: string = NBSP): string {
  if (n === 0) return '0' + sep + 'F';
  return (n > 0 ? '+' : '−') + sep + groupDigits(n, sep) + sep + 'F';
}

/** Version pour PDF/CSV (polices sans caractères spéciaux). */
export function formatPlain(n: number): string {
  const s = groupDigits(n, ' ');
  return (n < 0 ? '-' : '') + s;
}

/** Lit une saisie ("45 000", "45000F") en entier positif ; null si invalide. */
export function parseAmount(text: string): number | null {
  const digits = text.replace(/[^\d]/g, '');
  if (digits === '') return null;
  const n = Number.parseInt(digits, 10);
  return Number.isSafeInteger(n) ? n : null;
}
