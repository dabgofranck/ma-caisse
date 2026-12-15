import { describe, expect, it } from 'vitest';
import { monthSummary, profitWithStock, type Movement } from '../src/lib/calc';
import type { Product } from '../src/lib/db';
import { byProduct, monthSplit, monthStockValues } from '../src/lib/stock';

const coca: Product = { id: 1, name: 'Coca', category: 'Boissons', unit: 'bouteille', price: 800, trackStock: true };
const plat: Product = { id: 2, name: 'Plat', category: 'Nourriture', unit: 'plat', price: 1_000, trackStock: false };
let n = 0;
const m = (x: Partial<Movement> & Pick<Movement, 'type' | 'amount'>): Movement => ({ id: ++n, date: '2026-12-02', createdAt: n, ...x });

// Exemple montré dans le compte rendu
const movs: Movement[] = [
  m({ type: 'achat', productId: 1, qty: 24, amount: 12_000 }),  // Coca suivi
  m({ type: 'vente', productId: 1, qty: 15, unitPrice: 800, amount: 12_000 }),
  m({ type: 'achat', amount: 8_000, label: 'Ingrédients' }),     // saisie rapide, pas de stock
  m({ type: 'vente', productId: 2, qty: 10, unitPrice: 1_000, amount: 10_000 }), // plat non suivi
  m({ type: 'charge', amount: 2_000, label: 'Gaz' }),
];
const ledger = { startDate: '2026-12-01', startCash: 0 };

describe('bilan quand seuls certains produits sont suivis', () => {
  it('ancien calcul : tous les achats contre le stock des seuls produits suivis', () => {
    const s = monthSummary(movs, ledger, '2026-12');
    const v = monthStockValues([coca, plat], byProduct(movs), '2026-12');
    expect(v.fin).toBe(9 * 500);
    expect(profitWithStock(s, v.debut, v.fin)).toBe(22_000 - (0 + 20_000 - 4_500) - 2_000); // 4 500
  });

  it('nouveau calcul : produits suivis à part, le reste dans « ce qui reste »', () => {
    const r = monthSplit([coca, plat], movs, '2026-12', ledger.startDate);
    expect(r.tracked).toEqual({ count: 1, ventes: 12_000, achats: 12_000, debut: 0, fin: 4_500, benefice: 4_500 });
    expect(r.rest).toEqual({ ventes: 10_000, achats: 8_000, charges: 2_000, resultat: 0 });
    expect(r.total).toBe(4_500);
  });

  it('les deux parties additionnées redonnent toujours la formule d’origine (rien de perdu, rien en double)', () => {
    const r = monthSplit([coca, plat], movs, '2026-12', ledger.startDate);
    const s = monthSummary(movs, ledger, '2026-12');
    expect(r.total).toBe(profitWithStock(s, r.tracked.debut, r.tracked.fin));
    expect(r.tracked.ventes + r.rest.ventes).toBe(s.ventes);
    expect(r.tracked.achats + r.rest.achats).toBe(s.achats);
  });
});
