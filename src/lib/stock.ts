/**
 * Stock = journal de mouvements. La quantité restante n'est jamais stockée :
 * elle est recalculée en rejouant les mouvements dans l'ordre.
 *
 *   Reste = départ + entrées − ventes − pertes − consommation ± corrections
 *
 * Coût : coût moyen pondéré. À chaque entrée,
 *   nouveau coût = (reste × ancien coût + prix payé) ÷ (reste + quantité entrée).
 * Les sorties (ventes, pertes…) sont comptées au coût moyen du moment.
 * Valeur du stock = reste × coût moyen (0 si le reste est négatif ou nul).
 */
import type { Movement } from './calc';
import type { Product } from './db';
import { firstDay, lastDay, monthOf, type ISODate, type MonthKey } from './dates';
import { roundQty } from './qty';

export interface StockStats {
  /** Reste en unité de vente (peut être négatif : « à vérifier »). */
  qty: number;
  /** Coût moyen d'une unité de vente ; null si inconnu. */
  avgCost: number | null;
  /** Valeur du stock restant (F). */
  value: number;
  // --- sur la période demandée ---
  bought: number;
  boughtAmount: number;
  sold: number;
  salesAmount: number;
  /** Coût des produits vendus. */
  cogs: number;
  /** false si une vente a eu lieu sans coût connu : marge inconnue. */
  cogsKnown: boolean;
  lost: number;
  lostValue: number;
  conso: number;
  consoValue: number;
  corrected: number;
  correctionValue: number;
}

export function emptyStats(): StockStats {
  return { qty: 0, avgCost: null, value: 0, bought: 0, boughtAmount: 0, sold: 0, salesAmount: 0, cogs: 0, cogsKnown: true, lost: 0, lostValue: 0, conso: 0, consoValue: 0, corrected: 0, correctionValue: 0 };
}

export function sortMovements<T extends Movement>(ms: readonly T[]): T[] {
  return [...ms].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt || (a.id ?? 0) - (b.id ?? 0));
}

/** Coût par unité de vente tiré de la fiche (prix d'achat ÷ conversion), utilisé seulement si aucune entrée n'a de prix. */
export function fallbackCost(p: Product): number | null {
  return p.costPrice ? p.costPrice / (p.conversion || 1) : null;
}

function weighted(qty: number, avg: number | null, q: number, c: number | null): number | null {
  if (c === null) return avg;
  const base = Math.max(qty, 0);
  if (avg === null || base === 0) return c;
  return (base * avg + q * c) / (base + q);
}

/**
 * Rejoue les mouvements d'UN produit (déjà triés).
 * `include` : mouvements pris en compte pour le reste ; `inPeriod` : ceux comptés dans les totaux de la période.
 */
export function replay(p: Product, sorted: readonly Movement[], include: (m: Movement) => boolean = () => true, inPeriod: (m: Movement) => boolean = () => true): StockStats {
  const s = emptyStats();
  let qty = 0;
  let avg: number | null = null;
  const fb = fallbackCost(p);
  for (const m of sorted) {
    if (!include(m)) continue;
    const per = inPeriod(m);
    const q = m.qty ?? 0;
    const cost = avg ?? fb;
    switch (m.type) {
      case 'initial':
        avg = weighted(qty, avg, q, m.unitCost ?? cost);
        qty = roundQty(qty + q);
        break;
      case 'achat':
        if (q > 0) {
          avg = weighted(qty, avg, q, m.amount / q);
          qty = roundQty(qty + q);
          if (per) { s.bought = roundQty(s.bought + q); s.boughtAmount += m.amount; }
        }
        break;
      case 'vente':
        qty = roundQty(qty - q);
        if (per) {
          s.sold = roundQty(s.sold + q);
          s.salesAmount += m.amount;
          if (cost === null) s.cogsKnown = false;
          else s.cogs += Math.round(q * cost);
        }
        break;
      case 'perte':
      case 'conso':
        qty = roundQty(qty - q);
        if (per) {
          const v = Math.round(q * (cost ?? 0));
          if (m.type === 'perte') { s.lost = roundQty(s.lost + q); s.lostValue += v; }
          else { s.conso = roundQty(s.conso + q); s.consoValue += v; }
        }
        break;
      case 'correction':
        qty = roundQty(qty + q);
        if (per) { s.corrected = roundQty(s.corrected + q); s.correctionValue += Math.round(q * (cost ?? 0)); }
        break;
    }
  }
  s.qty = qty;
  s.avgCost = avg ?? fb;
  s.value = qty > 0 && s.avgCost !== null ? Math.round(qty * s.avgCost) : 0;
  return s;
}

/** Regroupe les mouvements par produit, triés, en une seule passe. */
export function byProduct(movements: readonly Movement[]): Map<number, Movement[]> {
  const map = new Map<number, Movement[]>();
  for (const m of movements) {
    if (m.productId === undefined) continue;
    let list = map.get(m.productId);
    if (!list) map.set(m.productId, (list = []));
    list.push(m);
  }
  for (const [k, v] of map) map.set(k, sortMovements(v));
  return map;
}

export interface Period {
  from?: ISODate;
  to: ISODate;
}

/** Stock et totaux de chaque produit pour une période (reste calculé à la fin de la période). */
export function statsFor(products: readonly Product[], grouped: Map<number, Movement[]>, period: Period): Map<number, StockStats> {
  const out = new Map<number, StockStats>();
  for (const p of products) {
    const list = grouped.get(p.id!) ?? [];
    out.set(p.id!, replay(p, list, (m) => m.date <= period.to, (m) => !period.from || m.date >= period.from));
  }
  return out;
}

/**
 * Valeurs du stock pour le bilan d'un mois (produits suivis seulement).
 * Départ = fin du mois précédent + stocks de départ notés pendant le mois
 * (un stock de départ n'est pas un achat : il fait partie du stock initial).
 */
export function monthStockValues(products: readonly Product[], grouped: Map<number, Movement[]>, month: MonthKey) {
  const first = firstDay(month);
  const last = lastDay(month);
  let debut = 0, fin = 0, tracked = 0;
  for (const p of products) {
    if (!p.trackStock) continue;
    tracked++;
    const list = grouped.get(p.id!) ?? [];
    debut += replay(p, list, (m) => m.date < first || (m.type === 'initial' && monthOf(m.date) === month)).value;
    fin += replay(p, list, (m) => m.date <= last).value;
  }
  return { debut, fin, tracked };
}

export type StockLevel = 'ok' | 'bientot' | 'rupture' | 'verifier';

export function stockLevel(qty: number, threshold?: number): StockLevel {
  if (qty < 0) return 'verifier';
  if (qty === 0) return 'rupture';
  if (threshold !== undefined && qty < threshold) return 'bientot';
  return 'ok';
}

/** Ventes du mois par jour (quantités) pour le mini-graphique. */
export function dailySales(list: readonly Movement[], month: MonthKey): number[] {
  const days = Number(lastDay(month).slice(8));
  const out = Array.from({ length: days }, () => 0);
  for (const m of list) if (m.type === 'vente' && monthOf(m.date) === month) out[Number(m.date.slice(8)) - 1] += m.qty ?? 0;
  return out.map(roundQty);
}


export interface MonthSplit {
  /** Produits dont le stock est suivi : bénéfice exact. */
  tracked: { count: number; ventes: number; achats: number; debut: number; fin: number; benefice: number };
  /** Tout le reste (produits non suivis, saisies rapides, charges) : « ce qui reste », sans stock. */
  rest: { ventes: number; achats: number; charges: number; resultat: number };
  /** tracked.benefice + rest.resultat */
  total: number;
}

/**
 * Bilan d'un mois séparé en deux :
 *   Bénéfice avec stock (produits suivis) = Ventes suivies − (Stock départ + Achats suivis − Stock fin)
 *   Ce qui reste (le reste)              = Autres ventes − Autres achats − Charges
 * Les charges ne sont rattachées à aucun produit : elles vont dans « le reste ».
 */
export function monthSplit(products: readonly Product[], movements: readonly Movement[], month: MonthKey, startDate: ISODate): MonthSplit {
  const trackedIds = new Set(products.filter((p) => p.trackStock).map((p) => p.id!));
  const sv = monthStockValues(products, byProduct(movements), month);
  let vt = 0, at = 0, vo = 0, ao = 0, ch = 0;
  for (const m of movements) {
    if (monthOf(m.date) !== month || m.date < startDate) continue;
    const t = m.productId !== undefined && trackedIds.has(m.productId);
    if (m.type === 'vente') t ? (vt += m.amount) : (vo += m.amount);
    else if (m.type === 'achat') t ? (at += m.amount) : (ao += m.amount);
    else if (m.type === 'charge') ch += m.amount;
  }
  const benefice = vt - (sv.debut + at - sv.fin);
  const resultat = vo - ao - ch;
  return {
    tracked: { count: sv.tracked, ventes: vt, achats: at, debut: sv.debut, fin: sv.fin, benefice },
    rest: { ventes: vo, achats: ao, charges: ch, resultat },
    total: benefice + resultat,
  };
}
