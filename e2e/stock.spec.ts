import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { add, createProduct, expectNoHScroll, goDay, open, setup, typeAmount } from './helpers';

const detail = (page: Page, id: string) => page.getByTestId(id);

async function openCoca(page: Page) {
  await page.getByTestId('tab-produits').click();
  await page.getByTestId('product-card').filter({ hasText: 'Coca 33 cl' }).click();
}

test('cas obligatoire Coca 33 cl, six étapes à travers l’interface ; totaux concordants', async ({ page }) => {
  await open(page);
  await setup(page, '2026-12-01', 50_000);
  await createProduct(page, { name: 'Coca 33 cl', price: 800, unit: 'bouteille', purchaseUnit: 'casier', conversion: 12, threshold: 5 });
  await openCoca(page);
  await expectNoHScroll(page);

  // 1. Entrée : 2 casiers pour 12 000 F
  await page.getByTestId('act-achat').click();
  await page.getByTestId('qty-input').fill('2');
  await expect(page.getByTestId('conversion')).toHaveText(/24\sbouteilles/);
  await typeAmount(page, 12_000);
  await expectNoHScroll(page);
  await page.getByTestId('save-move').click();
  await expect(detail(page, 'd-qty')).toHaveText(/^24\sbouteilles$/);
  await expect(detail(page, 'd-cost')).toHaveText(/^500\sF/);
  await expect(detail(page, 'd-value')).toHaveText(/^12\s000\sF$/);

  // 2. Ventes : 15 bouteilles à 800 F
  await page.getByTestId('act-vente').click();
  await page.getByTestId('qty-input').fill('15');
  await expect(page.getByTestId('sale-price')).toHaveValue('800');
  await page.getByTestId('save-move').click();
  await expect(detail(page, 'd-qty')).toHaveText(/^9\sbouteilles$/);
  await expect(detail(page, 'd-sales')).toHaveText(/^12\s000\sF$/);
  await expect(detail(page, 'd-margin')).toHaveText(/^\+\s4\s500\sF$/);

  // 3. Casse : 1 bouteille
  await page.getByTestId('act-sortie').click();
  await page.getByRole('button', { name: 'Cassé', exact: true }).click();
  await page.getByTestId('save-move').click();
  await expect(detail(page, 'd-qty')).toHaveText(/^8\sbouteilles$/);
  await expect(detail(page, 'd-value')).toHaveText(/^4\s000\sF$/);
  await expect(detail(page, 'd-lostvalue')).toHaveText(/^500\sF$/);

  // Caisse : 50 000 − 12 000 + 12 000 = 50 000 (la casse ne change rien)
  await page.getByRole('dialog').getByRole('button', { name: '✕ Fermer' }).click();
  await goDay(page, '2026-12-03');
  await expect(page.getByTestId('day-achats')).toHaveText(/^12\s000\sF$/);
  await expect(page.getByTestId('day-ventes')).toHaveText(/^12\s000\sF$/);
  await expect(page.getByTestId('day-caisse')).toHaveText(/^50\s000\sF$/);
  await expectNoHScroll(page);

  // 4. Nouvel achat : 1 casier pour 6 600 F → coût moyen 530 F
  await openCoca(page);
  await page.getByTestId('act-achat').click();
  await page.getByTestId('qty-input').fill('1');
  await typeAmount(page, 6_600);
  await page.getByTestId('save-move').click();
  await expect(detail(page, 'd-qty')).toHaveText(/^20\sbouteilles$/);
  await expect(detail(page, 'd-cost')).toHaveText(/^530\sF/);
  await expect(detail(page, 'd-value')).toHaveText(/^10\s600\sF$/);
  await page.getByRole('dialog').getByRole('button', { name: '✕ Fermer' }).click();

  // 5. Comptage : 19 bouteilles → correction −1, visible dans l'historique
  await page.getByTestId('count-stock').click();
  await page.getByLabel('Compté pour Coca 33 cl').fill('19');
  await expect(page.getByTestId('count-gap-line')).toHaveText(/Écart : −1\sbouteille/);
  await expectNoHScroll(page);
  await page.getByTestId('save-count-stock').click();
  await page.getByTestId('confirm-yes').click();
  await openCoca(page);
  await expect(detail(page, 'd-qty')).toHaveText(/^19\sbouteilles$/);
  const corr = page.locator('[data-testid=history-line][data-type=correction]');
  await expect(corr).toHaveCount(1);
  await expect(corr).toContainText(/−1\sbouteille/);
  await expect(corr).toContainText('19 bouteilles comptés, 20 bouteilles attendus');

  // 6. Vente de 25 alors qu'il en reste 19 → acceptée, stock −6, « À vérifier »
  await page.getByTestId('act-vente').click();
  await page.getByTestId('qty-input').fill('25');
  await page.getByTestId('save-move').click();
  await expect(detail(page, 'd-qty')).toHaveText(/^−6\sbouteilles$/);
  await expect(page.getByTestId('verifier')).toBeVisible();
  await expect(page.getByTestId('stock-badge').first()).toContainText('À vérifier');
  await expectNoHScroll(page);
  await page.getByRole('dialog').getByRole('button', { name: '✕ Fermer' }).click();
  await expect(page.getByTestId('to-check')).toContainText('Coca 33 cl');

  // Concordance produits / caisse / bilan sur les mêmes données
  await page.getByTestId('tab-bilan').click();
  await expect(page.getByTestId('bilan-ventes')).toHaveText(/^32\s000\sF$/);   // 12 000 + 20 000
  await expect(page.getByTestId('bilan-depenses')).toHaveText(/^18\s600\sF$/); // 12 000 + 6 600, une seule fois
  await expect(page.getByTestId('bilan-caisse')).toHaveText(/^63\s400\sF$/);   // 50 000 + 32 000 − 18 600
  await expect(page.getByTestId('bilan-stock-fin')).toHaveText(/^0\sF$/);     // stock négatif : valeur 0
  await page.getByTestId('tab-produits').click();
  await expect(page.getByTestId('stock-value')).toHaveText(/^0\sF$/);
  await page.getByTestId('tab-jour').click();
  await expect(page.getByTestId('day-caisse')).toHaveText(/^63\s400\sF$/);
});

test('vente rapide : message « non rattachées » et stock inchangé ; achat par produit depuis l’écran du jour', async ({ page }) => {
  await open(page);
  await setup(page);
  await createProduct(page, { name: 'Bière test', price: 1_000, unit: 'bouteille', init: 10, cost: 600 });
  await page.getByTestId('tab-jour').click();
  await page.getByTestId('add-vente').click();
  await expect(page.getByTestId('quick-note')).toContainText('ne changent pas le stock');
  await typeAmount(page, 5_000);
  await page.getByTestId('save-entry').click();
  // achat du produit depuis sa fiche (page Produits)
  await page.getByTestId('tab-produits').click();
  await page.getByTestId('product-card').filter({ hasText: 'Bière test' }).click();
  await page.getByTestId('act-achat').click();
  await page.getByTestId('qty-input').fill('5');
  await typeAmount(page, 3_000);
  await page.getByTestId('save-move').click();
  await expect(page.getByTestId('save-move')).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: '✕ Fermer' }).click();
  await page.getByTestId('tab-jour').click();
  await expect(page.getByTestId('day-achats')).toHaveText(/^3\s000\sF$/);
  await expect(page.getByTestId('line')).toHaveCount(3); // stock de départ, vente rapide, achat

  await page.getByTestId('tab-produits').click();
  await expect(page.getByTestId('unattached')).toContainText(/5\s000\sF/);
  await expect(page.getByTestId('product-card').filter({ hasText: 'Bière test' })).toContainText(/15\sbouteilles/);
});

test('décimales au poids, pas pour les bouteilles ; motif obligatoire ; archivage', async ({ page }) => {
  await open(page);
  await setup(page);
  await createProduct(page, { name: 'Poisson test', price: 3_000, unit: 'kg', init: 10 });
  await page.getByTestId('product-card').filter({ hasText: 'Poisson test' }).click();
  await page.getByTestId('act-vente').click();
  await page.getByTestId('qty-input').fill('2,5');
  await page.getByTestId('save-move').click();
  await expect(detail(page, 'd-qty')).toHaveText(/^7,5\skg$/);
  await expect(detail(page, 'd-sales')).toHaveText(/^7\s500\sF$/);
  // sortie sans motif : refusée
  await page.getByTestId('act-sortie').click();
  await page.getByTestId('save-move').click();
  await expect(page.getByRole('alert')).toContainText('motif');
  await page.getByRole('button', { name: 'Périmé / avarié' }).click();
  await page.getByTestId('save-move').click();
  await expect(detail(page, 'd-lost')).toHaveText(/^1\skg$/);
  // Marge inconnue : aucun prix d'achat
  await expect(detail(page, 'd-margin')).toHaveText('Marge inconnue');
  // Archiver : le produit a des mouvements → archivé, pas supprimé
  await page.getByTestId('archive-product').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('product-card').filter({ hasText: 'Poisson test' })).toHaveCount(0);
  await page.getByRole('button', { name: /Voir les produits archivés/ }).click();
  await expect(page.getByTestId('product-card').filter({ hasText: 'Poisson test' })).toHaveCount(1);

  // bouteille : pas de virgule
  await createProduct(page, { name: 'Bouteille test', price: 500, unit: 'bouteille' });
  await page.getByTestId('product-card').filter({ hasText: 'Bouteille test' }).click();
  await page.getByTestId('act-vente').click();
  await page.getByTestId('qty-input').fill('2,5');
  await expect(page.getByTestId('qty-input')).toHaveValue('25'); // la virgule est refusée à la saisie
});

test('corriger un vieux mouvement recalcule stock, marge et caisse', async ({ page }) => {
  await open(page);
  await setup(page, '2026-12-01', 0);
  await createProduct(page, { name: 'Coca 33 cl', price: 800, unit: 'bouteille', purchaseUnit: 'casier', conversion: 12 });
  await openCoca(page);
  await page.getByTestId('act-achat').click();
  await page.getByTestId('move-date').fill('2026-12-01');
  await page.getByTestId('qty-input').fill('2');
  await typeAmount(page, 12_000);
  await page.getByTestId('save-move').click();
  await page.getByTestId('act-vente').click();
  await page.getByTestId('qty-input').fill('15');
  await page.getByTestId('save-move').click();
  await expect(detail(page, 'd-margin')).toHaveText(/\+\s4\s500/);
  // correction de l'achat du 1er : 14 400 F au lieu de 12 000 → coût 600 F
  await page.locator('[data-testid=history-line][data-type=achat]').getByRole('button', { name: '✏️ Corriger' }).click();
  await page.getByRole('button', { name: 'Effacer un chiffre' }).click({ clickCount: 5 });
  await typeAmount(page, 14_400);
  await page.getByTestId('save-move').click();
  await expect(detail(page, 'd-cost')).toHaveText(/^600\sF/);
  await expect(detail(page, 'd-margin')).toHaveText(/\+\s3\s000/);
  await page.getByRole('dialog').getByRole('button', { name: '✕ Fermer' }).click();
  await page.getByTestId('tab-mois').click();
  await expect(page.getByTestId('month-caisse')).toHaveText(/^−2\s400\sF$/);
});

test('150 produits : page fluide et lisible à 360 px', async ({ page }, info) => {
  await open(page);
  // Carnet de test généré (noms « Produit 001 »…), restauré comme une vraie sauvegarde.
  const products = Array.from({ length: 150 }, (_, i) => ({
    id: i + 1, name: `Produit ${String(i + 1).padStart(3, '0')}`, category: ['Boissons', 'Boissons alcoolisées', 'Poisson', 'Nourriture', 'Autre'][i % 5],
    unit: 'pièce', price: 100 + i, trackStock: true, threshold: 5, priceHistory: [{ date: '2026-12-01', price: 100 + i }],
  }));
  const movements = products.flatMap((p, i) => [
    { id: i * 3 + 1, date: '2026-12-01', type: 'achat', productId: p.id, label: p.name, qty: 20, amount: 20 * 50, createdAt: i * 3 + 1 },
    { id: i * 3 + 2, date: '2026-12-02', type: 'vente', productId: p.id, label: p.name, qty: i % 25, unitPrice: p.price, amount: (i % 25) * p.price, createdAt: i * 3 + 2 },
    { id: i * 3 + 3, date: '2026-12-03', type: 'perte', productId: p.id, label: p.name, qty: 1, amount: 0, reason: 'Cassé', createdAt: i * 3 + 3 },
  ]);
  const file = info.outputPath('carnet-150.txt');
  writeFileSync(file, JSON.stringify({ app: 'ma-caisse', format: 2, exportedAt: '2026-12-03T10:00:00Z', data: { ledger: { startDate: '2026-12-01', startCash: 0 }, movements, products, cashCounts: [], closedDays: [], stocks: [] } }));
  await page.getByTestId('restore-input').setInputFiles(file);
  await page.getByTestId('confirm-yes').click();

  const t0 = Date.now();
  await page.getByTestId('tab-produits').click();
  await expect(page.getByTestId('product-card')).toHaveCount(150);
  const openMs = Date.now() - t0;
  await expectNoHScroll(page);
  const t1 = Date.now();
  await page.getByTestId('product-search').fill('Produit 14');
  await expect(page.getByTestId('product-card')).toHaveCount(10); // 140 à 149 (« Produit 014 » ne contient pas « Produit 14 »)
  const searchMs = Date.now() - t1;
  await page.getByTestId('product-search').fill('');
  await page.getByRole('radio', { name: '⚠ Bientôt fini' }).click();
  // Ordre d'urgence : À vérifier (stock négatif), puis Rupture, puis Bientôt fini, puis OK.
  const words = await page.getByTestId('stock-badge').allTextContents();
  const rank = (w: string) => (w.includes('À vérifier') ? 0 : w.includes('Rupture') ? 1 : w.includes('Bientôt fini') ? 2 : 3);
  const ranks = words.map(rank);
  expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
  expect(ranks).toContain(2);
  await page.getByRole('radio', { name: '🔥 Plus vendus' }).click();
  await expect(page.getByTestId('product-card').first()).toContainText(/Produit (025|050|075|100|125|150)/);
  console.log(`150 produits : affichage ${openMs} ms, recherche ${searchMs} ms`);
  expect(openMs).toBeLessThan(2_000);
  expect(searchMs).toBeLessThan(1_000);
});

test('parcours chronométré : créer un produit, noter un achat, une vente et une casse', async ({ page }) => {
  await open(page);
  await setup(page);
  const t0 = Date.now();
  await createProduct(page, { name: 'Coca 33 cl', price: 800, unit: 'bouteille' });
  await openCoca(page);
  await page.getByTestId('act-achat').click();
  await page.getByTestId('qty-input').fill('24');
  await typeAmount(page, 12_000);
  await page.getByTestId('save-move').click();
  await page.getByTestId('act-vente').click();
  await page.getByTestId('qty-input').fill('3');
  await page.getByTestId('save-move').click();
  await page.getByTestId('act-sortie').click();
  await page.getByRole('button', { name: 'Cassé', exact: true }).click();
  await page.getByTestId('save-move').click();
  await expect(detail(page, 'd-qty')).toHaveText(/^20\sbouteilles$/);
  console.log(`Parcours (robot) : ${Date.now() - t0} ms ; touches et saisies : ~25`);
  void add; void goDay;
});
