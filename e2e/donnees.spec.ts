import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createProduct, enterTestCase, expectNoHScroll, open, setup, TODAY } from './helpers';

test('sauvegarde puis restauration sur un « autre téléphone » : mêmes totaux', async ({ page, browser }, info) => {
  await open(page);
  await setup(page);
  await enterTestCase(page);
  await createProduct(page, { name: 'Produit test', price: 1_500, unit: 'pièce', init: 10, cost: 1_000 });
  await page.getByTestId('count-stock').click();
  await page.getByLabel('Compté pour Produit test').fill('25');
  await page.getByTestId('save-count-stock').click();
  await page.getByTestId('confirm-yes').click();

  await page.getByTestId('tab-reglages').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('backup').click()]);
  expect(download.suggestedFilename()).toBe('ma-caisse-sauvegarde-2026-12-03.txt');
  const file = info.outputPath('sauvegarde.txt');
  await download.saveAs(file);
  await expect(page.getByTestId('last-backup')).toHaveText('03/12/2026');

  // Nouveau téléphone : contexte vierge.
  const other = await browser.newContext({ viewport: { width: 360, height: 780 }, locale: 'fr-FR', timezoneId: 'Africa/Abidjan' });
  const p2 = await other.newPage();
  await p2.clock.setFixedTime(TODAY);
  await p2.goto('./');
  await p2.getByTestId('restore-input').setInputFiles(file);
  await expect(p2.getByRole('alertdialog')).toContainText('11 lignes');
  await expect(p2.getByRole('alertdialog')).toContainText(/71\s500/);
  await p2.getByTestId('confirm-yes').click();
  await p2.getByTestId('tab-bilan').click();
  await expect(p2.getByTestId('bilan-caisse')).toHaveText(/71\s500/);
  await expect(p2.getByTestId('bilan-resultat')).toHaveText(/29\s500/);
  await expect(p2.getByTestId('bilan-benefice-total')).toHaveText(/44\s500/);
  await p2.getByTestId('tab-produits').click();
  await expect(p2.getByTestId('product-card').filter({ hasText: 'Produit test' })).toContainText(/25\spièces/);
  await expect(p2.getByTestId('stock-value')).toHaveText(/25\s000/);
  await expectNoHScroll(p2);
  await other.close();
});

test('un mauvais fichier est refusé sans rien casser', async ({ page }, info) => {
  await open(page);
  await setup(page);
  const bad = info.outputPath('mauvais.txt');
  writeFileSync(bad, 'bonjour');
  await page.getByTestId('tab-reglages').click();
  await page.getByTestId('restore-input').setInputFiles(bad);
  await expect(page.getByTestId('toast')).toContainText("n'est pas une sauvegarde");
});

test('exports du mois : PDF et CSV', async ({ page }, info) => {
  await open(page);
  await setup(page);
  await enterTestCase(page);
  await page.getByTestId('tab-bilan').click();
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-pdf').click()]);
  expect(pdf.suggestedFilename()).toBe('ma-caisse-decembre-2026.pdf');
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv').click()]);
  const csvPath = info.outputPath('mois.csv');
  await csv.saveAs(csvPath);
  const text = readFileSync(csvPath, 'utf8');
  expect(text).toContain('Caisse finale;;;;;71500');
  expect(text).toContain('Résultat (ventes - achats - charges);;;;;29500');
  await pdf.saveAs(info.outputPath('mois.pdf'));
});

test('fonctionne hors ligne après la première ouverture', async ({ page, context }) => {
  await open(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await setup(page);
  await enterTestCase(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('add-vente')).toBeVisible();
  await page.getByTestId('tab-mois').click();
  await expect(page.getByTestId('month-caisse')).toHaveText(/71\s500/);
  await page.getByTestId('tab-bilan').click();
  const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-pdf').click()]);
  expect(pdf.suggestedFilename()).toContain('.pdf');
  await context.setOffline(false);
});
