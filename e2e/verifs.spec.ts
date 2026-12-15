import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createProduct, expectNoHScroll, open, setup, typeAmount } from './helpers';

/** Le bouton est-il vraiment le premier élément sous le doigt, en son centre ? */
async function isOnTop(btn: Locator) {
  return btn.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !!hit && el.contains(hit);
  });
}

/** Ferme la fiche du dessus, après avoir attendu que la fiche d'action soit bien fermée. */
async function closeTop(page: Page) {
  await expect(page.getByTestId('save-move')).toHaveCount(0);
  await expect(page.getByTestId('save-product')).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: '✕ Fermer' }).click();
}

const readCsv = (path: string) => readFileSync(path, 'utf8').replace(/^\uFEFF/, '').split('\r\n').map((l) => l.split(';'));

test('le message « ANNULER » ne cache jamais « Enregistrer » (360 px)', async ({ page }) => {
  await open(page);
  await setup(page);
  // 1) dans une fiche : message visible, puis on rouvre une fiche avec ENREGISTRER
  await createProduct(page, { name: 'Coca 33 cl', price: 800, unit: 'bouteille', init: 50 });
  await page.getByTestId('product-card').filter({ hasText: 'Coca' }).click();
  await page.getByTestId('act-vente').click();
  await page.getByTestId('save-move').click();
  const toast = page.getByTestId('toast');
  await expect(page.getByTestId('toast-undo')).toBeVisible();
  await page.getByTestId('act-vente').click();
  const save = page.getByTestId('save-move');
  await save.scrollIntoViewIfNeeded();
  await expect(page.getByTestId('toast-undo')).toBeVisible();
  // la fiche s'arrête au-dessus du message, le message est au-dessus de la barre du bas
  const sheet = await page.getByRole('dialog').last().boundingBox();
  const tb = await toast.boundingBox();
  const nav = await page.locator('nav').boundingBox();
  expect(sheet!.y + sheet!.height).toBeLessThanOrEqual(tb!.y + 1);
  expect(tb!.y + tb!.height).toBeLessThanOrEqual(nav!.y + 1);
  expect(await isOnTop(save)).toBe(true);
  await save.click({ timeout: 2_000 }); // clic normal, sans forcer
  await expect(page.getByTestId('d-sold')).toHaveText(/^2\sbouteilles$/);

  // 2) sur l'écran du jour : saisie rapide pendant que le message est affiché
  await closeTop(page);
  await page.getByTestId('tab-jour').click();
  await page.getByTestId('add-vente').click();
  await typeAmount(page, 1_000);
  await page.getByTestId('save-entry').click();
  await expect(page.getByTestId('toast-undo')).toBeVisible();
  await page.getByTestId('add-charge').click();
  await typeAmount(page, 500);
  const saveEntry = page.getByTestId('save-entry');
  await saveEntry.scrollIntoViewIfNeeded();
  await expect(page.getByTestId('toast-undo')).toBeVisible();
  expect(await isOnTop(saveEntry)).toBe(true);
  await saveEntry.click({ timeout: 2_000 });
  await expect(page.getByTestId('day-charges')).toHaveText(/^500\sF$/);

  // 3) fenêtre de confirmation pendant le message
  await expect(page.getByTestId('toast-undo')).toBeVisible();
  await page.getByTestId('delete-line').first().click();
  expect(await isOnTop(page.getByTestId('confirm-yes'))).toBe(true);
  expect(await isOnTop(page.getByTestId('confirm-no'))).toBe(true);
  await page.getByTestId('confirm-no').click({ timeout: 2_000 });

  // 4) écran principal : le bas de la page (bouton « Marquer fermé » / dernière ligne) reste atteignable
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const last = page.getByRole('button', { name: '🗑️ Supprimer' }).last();
  expect(await isOnTop(last)).toBe(true);
  await expectNoHScroll(page);
});

test('150 produits avec le processeur ralenti 6 fois : mesures', async ({ page }, info) => {
  await open(page);
  const products = Array.from({ length: 150 }, (_, i) => ({
    id: i + 1, name: `Produit ${String(i + 1).padStart(3, '0')}`, category: ['Boissons', 'Boissons alcoolisées', 'Poisson', 'Nourriture', 'Autre'][i % 5],
    unit: 'pièce', price: 100 + i, trackStock: true, threshold: 5, priceHistory: [{ date: '2026-12-01', price: 100 + i }],
  }));
  // ~30 jours de mouvements : 150 achats, 3 000 ventes, 150 pertes
  let id = 0;
  const movements = products.flatMap((p, i) => [
    { id: ++id, date: '2026-12-01', type: 'achat', productId: p.id, label: p.name, qty: 40, amount: 40 * 50, createdAt: id },
    ...Array.from({ length: 20 }, (_, k) => ({ id: ++id, date: `2026-12-0${1 + (k % 3)}`, type: 'vente', productId: p.id, label: p.name, qty: 1 + (i % 2), unitPrice: p.price, amount: (1 + (i % 2)) * p.price, createdAt: id })),
    { id: ++id, date: '2026-12-03', type: 'perte', productId: p.id, label: p.name, qty: 1, amount: 0, reason: 'Cassé', createdAt: id },
  ]);
  const file = info.outputPath('carnet-150.txt');
  writeFileSync(file, JSON.stringify({ app: 'ma-caisse', format: 2, exportedAt: '2026-12-03T10:00:00Z', data: { ledger: { startDate: '2026-12-01', startCash: 0 }, movements, products, cashCounts: [], closedDays: [], stocks: [] } }));
  await page.getByTestId('restore-input').setInputFiles(file);
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('add-vente')).toBeVisible();

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const time = async (label: string, fn: () => Promise<void>) => { const t = Date.now(); await fn(); const ms = Date.now() - t; results.push(`${label} : ${ms} ms`); return ms; };
  const results: string[] = [];
  const cards = page.getByTestId('product-card');
  const tOpen = await time('ouvrir l’onglet Produits (150 cartes)', async () => { await page.getByTestId('tab-produits').click(); await expect(cards).toHaveCount(150, { timeout: 30_000 }); });
  const tSearch = await time('recherche « Produit 14 »', async () => { await page.getByTestId('product-search').fill('Produit 14'); await expect(cards).toHaveCount(10, { timeout: 30_000 }); });
  await time('effacer la recherche', async () => { await page.getByTestId('product-search').fill(''); await expect(cards).toHaveCount(150, { timeout: 30_000 }); });
  await time('tri « Bientôt fini »', async () => { await page.getByRole('radio', { name: '⚠ Bientôt fini' }).click(); await expect(page.getByRole('radio', { name: '⚠ Bientôt fini' })).toHaveAttribute('aria-checked', 'true'); await cards.first().waitFor(); });
  await time('filtre catégorie « Poisson »', async () => { await page.getByRole('button', { name: 'Poisson', exact: true }).click(); await expect(cards).toHaveCount(30, { timeout: 30_000 }); });
  await time('ouvrir une fiche produit', async () => { await cards.first().click(); await expect(page.getByTestId('d-qty')).toBeVisible({ timeout: 30_000 }); });
  await time('noter une vente depuis la fiche', async () => { await page.getByTestId('act-vente').click(); await page.getByTestId('save-move').click(); await expect(page.getByTestId('toast')).toBeVisible({ timeout: 30_000 }); });
  await closeTop(page);
  await time('onglet Bilan (calcul du stock de 150 produits)', async () => { await page.getByTestId('tab-bilan').click(); await expect(page.getByTestId('bilan-stock-fin')).toBeVisible({ timeout: 30_000 }); });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log('PROCESSEUR ×6 —\n  ' + results.join('\n  '));
  await expectNoHScroll(page);
  expect(tOpen).toBeLessThan(5_000);
  expect(tSearch).toBeLessThan(3_000);
});

test('photo d’un produit : ajout, réduction, affichage', async ({ page }) => {
  await open(page);
  await setup(page);
  await createProduct(page, { name: 'Coca 33 cl', price: 800, unit: 'bouteille' });
  await page.getByTestId('product-card').filter({ hasText: 'Coca' }).click();
  await page.getByTestId('edit-product').click();
  await page.locator('input[type=file][accept="image/*"]').setInputFiles('public/pwa-512.png'); // image 512×512
  const preview = page.getByRole('dialog').last().locator('img');
  await expect(preview).toBeVisible();
  await page.getByTestId('save-product').click();
  await closeTop(page);
  const img = page.getByTestId('product-card').filter({ hasText: 'Coca' }).locator('img');
  await expect(img).toBeVisible();
  const info = await img.evaluate((el: HTMLImageElement) => ({ w: el.naturalWidth, h: el.naturalHeight, type: el.src.slice(0, 23), kb: Math.round(el.src.length / 1024) }));
  expect(info.type).toBe('data:image/jpeg;base64,');
  expect(Math.max(info.w, info.h)).toBe(320);
  console.log(`photo réduite : ${info.w}×${info.h}, ${info.kb} Ko`);
  // la photo survit à un rechargement
  await page.reload();
  await page.getByTestId('tab-produits').click();
  await expect(page.getByTestId('product-card').filter({ hasText: 'Coca' }).locator('img')).toBeVisible();
  // enlever la photo
  await page.getByTestId('product-card').filter({ hasText: 'Coca' }).click();
  await page.getByTestId('edit-product').click();
  await page.getByRole('button', { name: 'Enlever' }).click();
  await page.getByTestId('save-product').click();
  await closeTop(page);
  await expect(page.getByTestId('product-card').filter({ hasText: 'Coca' }).locator('img')).toHaveCount(0);
});

test('catégories et unités : ajouter, utiliser, retirer', async ({ page }) => {
  await open(page);
  await setup(page);
  await page.getByTestId('tab-reglages').click();
  await page.getByTestId('open-lists').click();
  const sheet = page.getByRole('dialog');
  // catégorie
  await sheet.getByPlaceholder('Nouvelle catégorie').fill('Épices');
  await sheet.getByRole('button', { name: '+ Ajouter', exact: true }).click();
  const catItem = sheet.getByRole('listitem').filter({ hasText: /^Épices/ });
  await expect(catItem).toBeVisible();
  // « Boissons » est utilisée par les produits d'exemple : pas de bouton « Retirer »
  await expect(sheet.getByRole('listitem').filter({ hasText: /^Boissons(Retirer)?$/ }).getByRole('button')).toHaveCount(0);
  // unité au poids
  await sheet.getByPlaceholder('Nouvelle unité').fill('litre');
  await sheet.getByLabel('Se vend au poids (virgule permise)').check();
  await sheet.getByRole('button', { name: "+ Ajouter l'unité" }).click();
  await expect(sheet.getByRole('listitem').filter({ hasText: 'litre' })).toContainText('virgule permise');
  // retirer une unité inutilisée : « tas »
  await sheet.getByRole('listitem').filter({ hasText: /^tas/ }).getByRole('button', { name: 'Retirer' }).click();
  await expect(sheet.getByRole('listitem').filter({ hasText: /^tas/ })).toHaveCount(0);
  await expectNoHScroll(page);
  await sheet.getByRole('button', { name: '✕ Fermer' }).click();

  // utiliser : produit « Bissap test » en litre, catégorie Épices, vente de 1,5 litre
  await page.getByTestId('tab-produits').click();
  await page.getByTestId('new-product').click();
  await expect(page.getByTestId('product-unit').getByRole('button', { name: 'tas', exact: true })).toHaveCount(0);
  await page.getByTestId('product-name').fill('Bissap test');
  await page.getByTestId('product-price').fill('1000');
  await page.getByTestId('product-unit').getByRole('button', { name: 'litre', exact: true }).click();
  await page.getByTestId('product-init').fill('10');
  await page.getByTestId('product-more').click();
  await page.getByTestId('product-category').getByRole('button', { name: 'Épices', exact: true }).click();
  await page.getByTestId('save-product').click();
  await page.getByRole('button', { name: 'Épices', exact: true }).click(); // filtre
  await expect(page.getByTestId('product-card')).toHaveCount(1);
  await page.getByTestId('product-card').click();
  await page.getByTestId('act-vente').click();
  await page.getByTestId('qty-input').fill('1,5');
  await page.getByTestId('save-move').click();
  await expect(page.getByTestId('d-qty')).toHaveText(/^8,5\slitres$/);
  await closeTop(page);

  // désormais utilisées : on ne peut plus les retirer
  await page.getByTestId('tab-reglages').click();
  await page.getByTestId('open-lists').click();
  await expect(page.getByRole('dialog').getByRole('listitem').filter({ hasText: /^Épices/ }).getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('dialog').getByRole('listitem').filter({ hasText: /^litre/ }).getByRole('button')).toHaveCount(0);
  // une catégorie ajoutée puis jamais utilisée se retire
  await page.getByRole('dialog').getByPlaceholder('Nouvelle catégorie').fill('Divers');
  await page.getByRole('dialog').getByRole('button', { name: '+ Ajouter', exact: true }).click();
  await page.getByRole('dialog').getByRole('listitem').filter({ hasText: /^Divers/ }).getByRole('button', { name: 'Retirer' }).click();
  await expect(page.getByRole('dialog').getByRole('listitem').filter({ hasText: /^Divers/ })).toHaveCount(0);
});

async function download(page: Page, testId: string, path: string) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()]);
  await d.saveAs(path);
  return d.suggestedFilename();
}

test('CSV exportés : colonnes et totaux vérifiés dans les fichiers', async ({ page }, info) => {
  await open(page);
  await setup(page, '2026-12-01', 50_000);
  await createProduct(page, { name: 'Coca 33 cl', price: 800, unit: 'bouteille', purchaseUnit: 'casier', conversion: 12 });
  await createProduct(page, { name: 'Plat test', price: 1_000, unit: 'plat', track: false });
  const coca = page.getByTestId('product-card').filter({ hasText: 'Coca' });
  await coca.click();
  await page.getByTestId('act-achat').click(); await page.getByTestId('qty-input').fill('2'); await typeAmount(page, 12_000); await page.getByTestId('save-move').click();
  await page.getByTestId('act-vente').click(); await page.getByTestId('qty-input').fill('15'); await page.getByTestId('save-move').click();
  await page.getByTestId('act-sortie').click(); await page.getByRole('button', { name: 'Cassé', exact: true }).click(); await page.getByTestId('save-move').click();
  await closeTop(page);
  await page.getByTestId('product-card').filter({ hasText: 'Plat test' }).click();
  await page.getByTestId('act-vente').click(); await page.getByTestId('qty-input').fill('10'); await page.getByTestId('save-move').click();
  await closeTop(page);
  await page.getByTestId('tab-jour').click();
  await page.getByTestId('add-vente').click(); await typeAmount(page, 5_000); await page.getByTestId('save-entry').click();
  await page.getByTestId('add-achat').click(); await typeAmount(page, 8_000); await page.getByTestId('save-entry').click();
  await page.getByTestId('add-charge').click(); await typeAmount(page, 2_000); await page.getByTestId('save-entry').click();
  await page.getByTestId('tab-bilan').click();
  await expect(page.getByTestId('bilan-benefice-stock')).toHaveText(/\+\s4\s000/); // 12 000 − (0 + 12 000 − 4 000)
  await expect(page.getByTestId('bilan-reste')).toHaveText(/\+\s5\s000/);         // 15 000 − 8 000 − 2 000

  // --- export « Stock et ventes par produit »
  const stockPath = info.outputPath('stock.csv');
  expect(await download(page, 'export-stock', stockPath)).toBe('ma-caisse-stock-decembre-2026.csv');
  const s = readCsv(stockPath);
  expect(s[0]).toEqual(['Produit', 'Catégorie', 'Unité', 'Stock suivi', 'Stock début', 'Acheté', 'Vendu', 'Pertes', 'Consommé/offert', 'Corrections', 'Stock fin',
    'Achats (F)', 'Ventes (F)', 'Coût des ventes (F)', 'Marge (F)', 'Valeur pertes (F)', 'Coût moyen fin (F)', 'Valeur stock fin (F)', 'Archivé']);
  const row = (name: string) => Object.fromEntries(s[0].map((h, i) => [h, s.find((r) => r[0] === name)![i]]));
  expect(row('Coca 33 cl')).toMatchObject({ 'Unité': 'bouteille', 'Stock suivi': 'oui', 'Stock début': '0', 'Acheté': '24', 'Vendu': '15', 'Pertes': '1', 'Stock fin': '8',
    'Achats (F)': '12000', 'Ventes (F)': '12000', 'Coût des ventes (F)': '7500', 'Marge (F)': '4500', 'Valeur pertes (F)': '500', 'Coût moyen fin (F)': '500', 'Valeur stock fin (F)': '4000' });
  expect(row('Plat test')).toMatchObject({ 'Stock suivi': 'non', 'Vendu': '10', 'Ventes (F)': '10000', 'Marge (F)': 'inconnue', 'Valeur stock fin (F)': '' });
  expect(s.find((r) => r[0].startsWith('Ventes non rattachées'))![12]).toBe('5000');
  // toutes les ventes (produits + non rattachées) = ventes du bilan
  const ventesProduits = s.slice(1).filter((r) => r.length === 19).reduce((a, r) => a + Number(r[12]), 0);
  expect(ventesProduits + 5_000).toBe(27_000);

  // --- export du mois
  const moisPath = info.outputPath('mois.csv');
  await download(page, 'export-csv', moisPath);
  const m = readCsv(moisPath);
  expect(m[0]).toEqual(['Date', 'Type', 'Libellé', 'Quantité', 'Prix unitaire', 'Montant (F)']);
  const lines = m.slice(1, m.findIndex((r) => r.length === 1 && r[0] === ''));
  const sum = (type: string) => lines.filter((r) => r[1] === type).reduce((a, r) => a + Number(r[5]), 0);
  const total = (label: string) => Number(m.find((r) => r[0] === label)![5]);
  expect(lines).toHaveLength(7); // achat, vente, casse, vente plat, vente rapide, achat rapide, charge
  expect(sum('Vente')).toBe(total('Total ventes'));
  expect(sum('Achat')).toBe(total('Total achats'));
  expect(sum('Charge')).toBe(total('Total charges'));
  expect(total('Total ventes')).toBe(27_000);
  expect(total('Total achats')).toBe(20_000);
  expect(total('Résultat (ventes - achats - charges)')).toBe(5_000);
  expect(total('Caisse finale')).toBe(55_000);
  expect(total('Bénéfice avec stock (produits suivis)')).toBe(4_000);
  expect(total('Ce qui reste (autres ventes - autres achats - charges)')).toBe(5_000);
  expect(total('Les deux ensemble')).toBe(9_000);
  const casse = lines.find((r) => r[1] === 'Perte / casse')!;
  expect(casse).toEqual(['03/12/2026', 'Perte / casse', 'Coca 33 cl', '1', '', '0']);
});
