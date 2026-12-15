import { describe, expect, it } from 'vitest';
import { daySummary, monthSummary, profitWithStock, totalsOf, type Movement } from '../src/lib/calc';
import type { Product } from '../src/lib/db';
import { formatQty, parseQty } from '../src/lib/qty';
import { byProduct, monthStockValues, replay, sortMovements, stockLevel } from '../src/lib/stock';

const coca: Product = { id: 1, name: 'Coca 33 cl', category: 'Boissons', unit: 'bouteille', price: 800, purchaseUnit: 'casier', conversion: 12, trackStock: true };
const ledger = { startDate: '2026-12-01', startCash: 50_000 };
let t = 0;
const m = (date: string, x: Partial<Movement> & Pick<Movement, 'type'>): Movement => ({ id: ++t, date, amount: 0, productId: 1, createdAt: t, ...x });

/** Les six étapes du cas obligatoire, une par jour. */
const steps: Movement[][] = [
  [m('2026-12-01', { type: 'achat', qty: 24, purchaseQty: 2, purchaseUnit: 'casier', amount: 12_000, label: 'Coca 33 cl' })],
  [m('2026-12-02', { type: 'vente', qty: 15, unitPrice: 800, amount: 12_000, label: 'Coca 33 cl' })],
  [m('2026-12-03', { type: 'perte', qty: 1, reason: 'Cassé' })],
  [m('2026-12-04', { type: 'achat', qty: 12, purchaseQty: 1, purchaseUnit: 'casier', amount: 6_600 })],
  [m('2026-12-05', { type: 'correction', qty: -1, reason: 'Comptage : 19 comptées, 20 attendues' })],
  [m('2026-12-06', { type: 'vente', qty: 25, unitPrice: 800, amount: 20_000 })],
];
const upTo = (n: number) => sortMovements(steps.slice(0, n).flat());
const st = (n: number) => replay(coca, upTo(n));

describe('cas de test obligatoire : Coca 33 cl', () => {
  it('1. entrée de 2 casiers à 12 000 F', () => {
    const s = st(1);
    expect(s.qty).toBe(24);
    expect(s.avgCost).toBe(500);
    expect(s.value).toBe(12_000);
    expect(daySummary(upTo(1), ledger, '2026-12-01').achats).toBe(12_000);
  });

  it('2. vente de 15 bouteilles à 800 F', () => {
    const s = replay(coca, upTo(2), () => true, (x) => x.date === '2026-12-02');
    expect(daySummary(upTo(2), ledger, '2026-12-02').ventes).toBe(12_000);
    expect(s.qty).toBe(9);
    expect(s.cogs).toBe(7_500);
    expect(s.salesAmount - s.cogs).toBe(4_500);
  });

  it('3. casse d’une bouteille : caisse inchangée', () => {
    const s = replay(coca, upTo(3), () => true, (x) => x.date === '2026-12-03');
    expect(s.qty).toBe(8);
    expect(s.value).toBe(4_000);
    expect(s.lostValue).toBe(500);
    const d = daySummary(upTo(3), ledger, '2026-12-03');
    expect(d.cashEnd).toBe(d.cashStart);
    expect(d.resultat).toBe(0);
  });

  it('4. nouvel achat d’un casier à 6 600 F : coût moyen 530 F', () => {
    const s = st(4);
    expect(s.qty).toBe(20);
    expect(s.avgCost).toBe(530);
    expect(s.value).toBe(10_600);
  });

  it('5. comptage de 19 bouteilles : correction −1', () => {
    const s = st(5);
    expect(s.qty).toBe(19);
    expect(s.corrected).toBe(-1);
    expect(upTo(5).some((x) => x.type === 'correction' && x.qty === -1)).toBe(true);
  });

  it('6. vente de 25 bouteilles avec 19 en stock : acceptée, stock −6, à vérifier', () => {
    const s = st(6);
    expect(s.qty).toBe(-6);
    expect(stockLevel(s.qty, 5)).toBe('verifier');
    expect(s.value).toBe(0);
  });
});

describe('aucun montant compté deux fois entre la caisse et le stock', () => {
  const all = upTo(6);

  it('chaque achat et chaque vente n’apparaissent qu’une fois dans la caisse', () => {
    const t = totalsOf(all);
    expect(t.achats).toBe(12_000 + 6_600);
    expect(t.ventes).toBe(12_000 + 20_000);
    // pertes, corrections : jamais dans la caisse
    expect(t.charges).toBe(0);
    expect(t.maison).toBe(0);
    const mo = monthSummary(all, ledger, '2026-12');
    expect(mo.cashEnd).toBe(50_000 + 32_000 - 18_600);
  });

  it('les totaux du produit égalent ceux de la caisse', () => {
    const s = replay(coca, all);
    const t = totalsOf(all);
    expect(s.salesAmount).toBe(t.ventes);
    expect(s.boughtAmount).toBe(t.achats);
  });

  it('bénéfice avec stock (bilan) = marge des produits − pertes ± corrections − charges', () => {
    // Arrêt à l'étape 5 (stock positif) : l'égalité doit être exacte.
    const movs = upTo(5);
    const mo = monthSummary(movs, ledger, '2026-12');
    const v = monthStockValues([coca], byProduct(movs), '2026-12');
    expect(v.debut).toBe(0);
    expect(v.fin).toBe(19 * 530);
    const s = replay(coca, movs);
    const benefice = profitWithStock(mo, v.debut, v.fin);
    expect(benefice).toBe(s.salesAmount - s.cogs - s.lostValue + s.correctionValue - mo.charges);
    expect(benefice).toBe(12_000 - 7_500 - 500 - 530);
  });

  it('une vente rapide (sans produit) compte dans la caisse mais pas dans le stock', () => {
    const quick: Movement = { id: 999, date: '2026-12-02', type: 'vente', amount: 5_000, createdAt: 999 };
    const movs = [...upTo(2), quick];
    expect(totalsOf(movs).ventes).toBe(17_000);
    expect(replay(coca, byProduct(movs).get(1)!).salesAmount).toBe(12_000);
    expect(byProduct(movs).get(1)!.length).toBe(2);
  });
});

describe('stock de départ et changement de prix', () => {
  it('le stock de départ compte dans le stock de départ du mois, pas comme un achat', () => {
    const movs = [m('2026-12-01', { type: 'initial', qty: 10, unitCost: 500 })];
    expect(totalsOf(movs).achats).toBe(0);
    const v = monthStockValues([coca], byProduct(movs), '2026-12');
    expect(v.debut).toBe(5_000);
    expect(v.fin).toBe(5_000);
  });

  it('changer le prix de la fiche ne change pas les anciennes ventes ni les coûts', () => {
    const before = replay(coca, upTo(2));
    const after = replay({ ...coca, price: 1_000, costPrice: 9_999 }, upTo(2));
    expect(after.salesAmount).toBe(before.salesAmount);
    expect(after.cogs).toBe(before.cogs);
  });

  it('sans prix d’achat ni entrée, la marge est inconnue', () => {
    const plat: Product = { id: 1, name: 'Plat', category: 'Nourriture', unit: 'plat', price: 1_000, trackStock: false };
    const s = replay(plat, [m('2026-12-01', { type: 'vente', qty: 2, unitPrice: 1_000, amount: 2_000 })]);
    expect(s.cogsKnown).toBe(false);
  });

  it('corriger un mouvement ancien recalcule le stock suivant', () => {
    const movs = upTo(4).map((x) => (x.id === steps[0][0].id ? { ...x, amount: 14_400 } : x));
    const s = replay(coca, movs);
    expect(s.avgCost).toBe((8 * 600 + 6_600) / 20);
  });
});

describe('quantités', () => {
  it('décimales pour le poids, pas pour les bouteilles', () => {
    expect(parseQty('2,5', true)).toBe(2.5);
    expect(parseQty('2,5', false)).toBeNull();
    expect(parseQty('3', false)).toBe(3);
    expect(formatQty(2.5, 'kg')).toBe('2,5\u00A0kg');
    expect(formatQty(24, 'bouteille')).toBe('24\u00A0bouteilles');
  });
});
