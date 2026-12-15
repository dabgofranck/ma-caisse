import { test, expect } from '@playwright/test';
import { add, createProduct, open, setup, typeAmount } from './helpers';

test('appli restée ouverte après minuit : la vente va sur le nouveau jour', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-03T23:58:00Z') });
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
  await page.goto('./');
  await setup(page);
  await expect(page.getByTestId('day-title')).toContainText('3 décembre');
  await page.clock.runFor('05:00'); // il est 00:03 le 4
  await expect(page.getByTestId('day-title')).toContainText('4 décembre');
  await add(page, 'vente', 2000);
  await expect(page.getByTestId('day-ventes')).toHaveText(/2\s000/);
  // Si elle regardait un autre jour exprès, on ne la déplace pas.
  await page.getByTestId('date-input').fill('2026-12-02');
  await page.clock.runFor('24:00:00');
  await expect(page.getByTestId('day-title')).toContainText('2 décembre');
});

test('achat de stock sans prix payé : refusé', async ({ page }) => {
  await open(page);
  await setup(page);
  await createProduct(page, { name: 'Produit test', price: 500, unit: 'bouteille' });
  await page.getByTestId('product-card').filter({ hasText: 'Produit test' }).click();
  await page.getByTestId('act-achat').click();
  await page.getByTestId('qty-input').fill('6');
  await page.getByTestId('save-move').click();
  await expect(page.getByRole('alert')).toContainText('combien tu as payé');
  await typeAmount(page, 1800);
  await page.getByTestId('save-move').click();
  await expect(page.getByTestId('d-qty')).toHaveText(/^6\sbouteilles$/);
  // L'unité ne peut plus changer une fois du stock noté.
  await page.getByTestId('edit-product').click();
  await expect(page.getByTestId('unit-locked')).toBeVisible();
  await expect(page.getByTestId('product-unit')).toHaveCount(0);
});

test('comptage de caisse sans montant : refusé', async ({ page }) => {
  await open(page);
  await setup(page);
  await page.getByTestId('count-cash').click();
  await page.getByTestId('save-count').click();
  await expect(page.getByTestId('toast')).toContainText("Tape d'abord");
  await expect(page.getByTestId('count-result')).toHaveCount(0);
});
