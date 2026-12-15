import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { monthSummary, type Ledger, type Movement } from '../src/lib/calc';
import { CaisseDB, META_LEDGER } from '../src/lib/db';
import { parseBackup } from '../src/lib/backup';

const NAME = 'ma-caisse-migration-test';
const ledger: Ledger = { startDate: '2026-12-01', startCash: 50_000 };

/** Ouvre la base EXACTEMENT comme la version 1 publiée (schéma v1 seul). */
function openV1() {
  const v1 = new Dexie(NAME);
  v1.version(1).stores({
    movements: '++id, date, type',
    products: '++id, category',
    cashCounts: '++id, date',
    closedDays: '&date',
    stocks: '&month',
    meta: '&key',
  });
  return v1;
}

describe('migration de la base version 1 → version actuelle', () => {
  it('garde toutes les données et donne les mêmes totaux', async () => {
    const v1 = openV1();
    // Données au format v1 : cas de test obligatoire + saisie détaillée + produits « boisson/nourriture »
    await v1.table('meta').put({ key: META_LEDGER, value: ledger });
    await v1.table('meta').put({ key: 'lastBackupAt', value: 123 });
    await v1.table('products').bulkAdd([
      { name: 'Produit A', category: 'boisson', price: 500 },
      { name: 'Produit B', category: 'nourriture', price: 1_000, example: true },
    ]);
    const rows: Omit<Movement, 'id'>[] = [
      { date: '2026-12-01', type: 'vente', amount: 45_000, createdAt: 1 },
      { date: '2026-12-01', type: 'achat', amount: 30_000, createdAt: 2 },
      { date: '2026-12-01', type: 'charge', amount: 2_000, createdAt: 3 },
      { date: '2026-12-01', type: 'maison', amount: 5_000, createdAt: 4 },
      { date: '2026-12-02', type: 'vente', amount: 36_500, createdAt: 5 },
      { date: '2026-12-02', type: 'vente', productId: 1, label: 'Produit A', qty: 3, unitPrice: 500, amount: 1_500, createdAt: 6 },
      { date: '2026-12-02', type: 'charge', amount: 1_500, createdAt: 7 },
      { date: '2026-12-03', type: 'vente', amount: 20_000, createdAt: 8 },
      { date: '2026-12-03', type: 'achat', amount: 40_000, createdAt: 9 },
      { date: '2026-12-03', type: 'maison', amount: 3_000, createdAt: 10 },
    ];
    await v1.table('movements').bulkAdd(rows);
    await v1.table('cashCounts').add({ date: '2026-12-03', amount: 70_000, createdAt: 11 });
    await v1.table('closedDays').add({ date: '2026-12-04' });
    await v1.table('stocks').put({ month: '2026-12', debut: 10_000, fin: 25_000 });
    const before = monthSummary(await v1.table('movements').toArray(), ledger, '2026-12');
    expect(before.resultat).toBe(29_500);
    expect(before.cashEnd).toBe(71_500);
    v1.close();

    // Ouverture par l'application actuelle → migration automatique
    const db = new CaisseDB(NAME);
    await db.open();
    expect(db.verno).toBe(2);
    const movs = await db.movements.toArray();
    const after = monthSummary(movs, (await db.meta.get(META_LEDGER))!.value as Ledger, '2026-12');
    expect(after).toEqual(before);
    expect(movs).toHaveLength(10);
    expect(await db.cashCounts.count()).toBe(1);
    expect(await db.closedDays.count()).toBe(1);
    expect(await db.stocks.get('2026-12')).toEqual({ month: '2026-12', debut: 10_000, fin: 25_000 });
    expect((await db.meta.get('lastBackupAt'))?.value).toBe(123);
    // Produits mis au nouveau format, rien perdu
    const products = await db.products.toArray();
    expect(products.map((p) => [p.name, p.category, p.unit, p.trackStock, p.price, p.example])).toEqual([
      ['Produit A', 'Boissons', 'pièce', false, 500, undefined],
      ['Produit B', 'Nourriture', 'pièce', false, 1_000, true],
    ]);
    expect(products[0].priceHistory?.[0].price).toBe(500);
    // Le nouvel index fonctionne sur les anciennes lignes
    expect(await db.movements.where('productId').equals(1).count()).toBe(1);
    // Rouvrir une seconde fois ne change rien
    db.close();
    const again = new CaisseDB(NAME);
    expect(monthSummary(await again.movements.toArray(), ledger, '2026-12')).toEqual(before);
    again.close();
  });

  it('une sauvegarde au format 1 se restaure avec les produits mis au nouveau format', () => {
    const f = parseBackup(JSON.stringify({
      app: 'ma-caisse', format: 1, exportedAt: '2026-12-03T10:00:00Z',
      data: { ledger, movements: [{ id: 1, date: '2026-12-01', type: 'vente', amount: 45_000, createdAt: 1 }], products: [{ id: 1, name: 'A', category: 'boisson', price: 500 }], cashCounts: [], closedDays: [], stocks: [] },
    }));
    expect(f.data.products[0]).toMatchObject({ category: 'Boissons', unit: 'pièce', trackStock: false });
  });
});
