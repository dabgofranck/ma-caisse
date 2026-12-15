/**
 * Moteur de calcul. Fonctions pures : aucun total n'est jamais stocké,
 * tout est recalculé à partir des mouvements.
 *
 *   Résultat      = Ventes − Achats − Charges
 *   Caisse finale = Caisse de départ + Résultat − Argent pris pour la maison
 *   Bénéfice avec stock = Ventes − (Stock départ + Achats − Stock fin) − Charges
 */
import { addMonths, firstDay, monthDays, monthOf, type ISODate, type MonthKey } from './dates';

/** Mouvements qui touchent la caisse. */
export type CashType = 'vente' | 'achat' | 'charge' | 'maison';
/** Mouvements de stock seulement (aucun argent ne bouge). */
export type StockOnlyType = 'perte' | 'conso' | 'correction' | 'initial';
export type MovementType = CashType | StockOnlyType;
export const CASH_TYPES: CashType[] = ['vente', 'achat', 'charge', 'maison'];
export const MOVEMENT_TYPES: MovementType[] = [...CASH_TYPES, 'perte', 'conso', 'correction', 'initial'];

export interface Movement {
  id?: number;
  date: ISODate;
  type: MovementType;
  /** Montant entier en FCFA, toujours positif (0 pour les mouvements de stock seulement). */
  amount: number;
  /** Libellé libre ou nom du produit recopié au moment de la saisie. */
  label?: string;
  productId?: number;
  /** Saisie détaillée : quantité × prix unitaire (copié, jamais relu dans le produit). */
  /** Quantité en UNITÉ DE VENTE (bouteilles, kg…). Négative seulement pour une correction. */
  qty?: number;
  unitPrice?: number;
  /** Achat : quantité et unité telles que saisies (ex. 2 casiers), pour l'affichage. */
  purchaseQty?: number;
  purchaseUnit?: string;
  /** Stock de départ : coût d'une unité de vente. */
  unitCost?: number;
  /** Sortie de stock : motif choisi dans une liste. */
  reason?: string;
  supplier?: string;
  createdAt: number;
}

export interface Totals {
  ventes: number;
  achats: number;
  charges: number;
  maison: number;
  /** Ventes − Achats − Charges */
  resultat: number;
  /** Achats + Charges (ce qui est « dépensé » pour le commerce) */
  depenses: number;
  /** Variation de la caisse : Résultat − Maison */
  variationCaisse: number;
}

export function totalsOf(movements: readonly Movement[]): Totals {
  let ventes = 0, achats = 0, charges = 0, maison = 0;
  for (const m of movements) {
    if (m.type === 'vente') ventes += m.amount;
    else if (m.type === 'achat') achats += m.amount;
    else if (m.type === 'charge') charges += m.amount;
    else if (m.type === 'maison') maison += m.amount;
  }
  const resultat = ventes - achats - charges;
  return { ventes, achats, charges, maison, resultat, depenses: achats + charges, variationCaisse: resultat - maison };
}

/** Un jour négatif à cause d'achats de marchandises : ce n'est pas une perte. */
export function isRavitaillement(t: Totals): boolean {
  return t.resultat < 0 && t.achats > 0 && t.ventes - t.charges >= 0;
}

export interface Ledger {
  /** Date de début du carnet et argent dans la caisse ce matin-là. */
  startDate: ISODate;
  startCash: number;
}

/** Garde seulement les mouvements comptés (à partir de la date de début). */
function counted(movements: readonly Movement[], ledger: Ledger) {
  return movements.filter((m) => m.date >= ledger.startDate);
}

/** Argent en caisse le soir du jour `date` (inclus). */
export function cashAtEndOf(movements: readonly Movement[], ledger: Ledger, date: ISODate): number {
  const t = totalsOf(counted(movements, ledger).filter((m) => m.date <= date));
  return ledger.startCash + t.variationCaisse;
}

/** Argent en caisse le matin du jour `date`. */
export function cashAtStartOf(movements: readonly Movement[], ledger: Ledger, date: ISODate): number {
  const t = totalsOf(counted(movements, ledger).filter((m) => m.date < date));
  return ledger.startCash + t.variationCaisse;
}

export interface DaySummary extends Totals {
  date: ISODate;
  hasEntries: boolean;
  cashStart: number;
  cashEnd: number;
}

export function daySummary(movements: readonly Movement[], ledger: Ledger, date: ISODate): DaySummary {
  const day = movements.filter((m) => m.date === date);
  const cashStart = cashAtStartOf(movements, ledger, date);
  const t = totalsOf(day);
  return { ...t, date, hasEntries: day.length > 0, cashStart, cashEnd: cashStart + t.variationCaisse };
}

export interface MonthSummary extends Totals {
  month: MonthKey;
  /** Caisse de départ du mois = caisse de fin du mois précédent (ou caisse initiale). */
  cashStart: number;
  /** Caisse finale = Caisse de départ + Résultat − Maison */
  cashEnd: number;
  days: DaySummary[];
}

export function monthSummary(movements: readonly Movement[], ledger: Ledger, month: MonthKey): MonthSummary {
  const from = firstDay(month) < ledger.startDate ? ledger.startDate : firstDay(month);
  const inMonth = counted(movements, ledger).filter((m) => monthOf(m.date) === month);
  const cashStart = cashAtStartOf(movements, ledger, from);
  const t = totalsOf(inMonth);
  // Résumé jour par jour, calculé en une passe.
  let running = cashStart;
  const days: DaySummary[] = [];
  for (const date of monthDays(month)) {
    const dt = totalsOf(inMonth.filter((m) => m.date === date));
    const before = date < ledger.startDate ? cashStart : running;
    if (date >= ledger.startDate) running += dt.variationCaisse;
    days.push({ ...dt, date, hasEntries: inMonth.some((m) => m.date === date), cashStart: before, cashEnd: date >= ledger.startDate ? running : cashStart });
  }
  return { ...t, month, cashStart, cashEnd: cashStart + t.variationCaisse, days };
}

/** Bénéfice avec stock = Ventes − (Stock départ + Achats − Stock fin) − Charges */
export function profitWithStock(t: Pick<Totals, 'ventes' | 'achats' | 'charges'>, stockStart: number, stockEnd: number): number {
  return t.ventes - (stockStart + t.achats - stockEnd) - t.charges;
}

export interface StockCount {
  month: MonthKey;
  /** Valeur du stock au début du mois (prix d'achat). Si absente : fin du mois précédent. */
  debut?: number;
  /** Valeur du stock à la fin du mois (prix d'achat). */
  fin?: number;
}

/** Stock de départ effectif d'un mois : saisi pour ce mois, sinon stock de fin du mois précédent. */
export function stockStartOf(stocks: readonly StockCount[], month: MonthKey): number | undefined {
  const own = stocks.find((s) => s.month === month);
  if (own?.debut !== undefined) return own.debut;
  return stocks.find((s) => s.month === addMonths(month, -1))?.fin;
}

/** Écart de caisse : positif = il y a plus d'argent que prévu ; négatif = il en manque. */
export function cashGap(counted: number, expected: number): number {
  return counted - expected;
}

/** Jours où rien n'a été noté (et pas fermés), entre le début du carnet et aujourd'hui. */
export function forgottenDays(
  month: MonthKey,
  datesWithEntries: ReadonlySet<ISODate>,
  closed: ReadonlySet<ISODate>,
  ledger: Ledger,
  today: ISODate,
): ISODate[] {
  return monthDays(month).filter(
    (d) => d >= ledger.startDate && d <= today && !datesWithEntries.has(d) && !closed.has(d),
  );
}

