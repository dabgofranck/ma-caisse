import { expect, test } from '@playwright/test';
import { add, createProduct, enterTestCase, expectNoHScroll, goDay, open, setup, typeAmount } from './helpers';

test('cas de test obligatoire saisi à la main, du début au bilan', async ({ page }) => {
  await open(page);
  await expectNoHScroll(page);
  await setup(page);
  await enterTestCase(page);

  await goDay(page, '2026-12-01');
  await expect(page.getByTestId('day-resultat')).toHaveText(/^▲ \+\s13\s000\sF$/);
  await expect(page.getByTestId('day-caisse')).toHaveText(/63\s000/);
  await goDay(page, '2026-12-02');
  await expect(page.getByTestId('day-resultat')).toHaveText(/\+\s36\s500/);
  await goDay(page, '2026-12-03');
  await expect(page.getByTestId('day-resultat')).toHaveText(/^▼ −\s20\s000\sF$/);
  await expect(page.getByTestId('ravitaillement')).toBeVisible();
  await expect(page.getByTestId('day-caisse')).toHaveText(/79\s500/);
  await expectNoHScroll(page);

  await page.getByTestId('tab-mois').click();
  await expect(page.getByTestId('month-resultat')).toHaveText(/\+\s29\s500/);
  await expect(page.getByTestId('month-caisse')).toHaveText(/79\s500/);
  await expectNoHScroll(page);

  await page.getByTestId('tab-bilan').click();
  await expect(page.getByTestId('bilan-ventes')).toHaveText(/103\s000/);
  await expect(page.getByTestId('bilan-depenses')).toHaveText(/73\s500/);
  await expect(page.getByTestId('bilan-caisse')).toHaveText(/79\s500/);
  await expect(page.getByTestId('bilan-resultat')).toHaveText(/\+\s29\s500/);
  // Stock de départ 10 000 F et stock de fin 25 000 F, obtenus par le journal de stock :
  // un produit suivi avec 10 unités à 1 000 F, puis un comptage de 25 unités.
  await createProduct(page, { name: 'Produit test', price: 1_500, unit: 'pièce', init: 10, cost: 1_000 });
  await page.getByTestId('count-stock').click();
  await page.getByLabel('Compté pour Produit test').fill('25');
  await page.getByTestId('save-count-stock').click();
  await page.getByTestId('confirm-yes').click();
  await page.getByTestId('tab-bilan').click();
  await expect(page.getByTestId('bilan-stock-debut')).toHaveText(/10\s000/);
  await expect(page.getByTestId('bilan-stock-fin')).toHaveText(/25\s000/);
  await expect(page.getByTestId('bilan-caisse')).toHaveText(/79\s500/);
  await expect(page.getByTestId('bilan-benefice-total')).toHaveText(/\+\s44\s500/);
  await expect(page.getByTestId('bilan-benefice-stock')).toHaveText(/\+\s15\s000/); // produits suivis : 0 − (10 000 + 0 − 25 000)
  await expect(page.getByTestId('bilan-reste')).toHaveText(/\+\s29\s500/);       // le reste : 103 000 − 70 000 − 3 500
  await expectNoHScroll(page);

  // Fermer et rouvrir : rien n'est perdu.
  await page.reload();
  await page.getByTestId('tab-bilan').click();
  await expect(page.getByTestId('bilan-caisse')).toHaveText(/79\s500/);
  await expect(page.getByTestId('bilan-benefice-total')).toHaveText(/44\s500/);

  await page.getByTestId('tab-reglages').click();
  await expectNoHScroll(page);
});

test('supprimer avec confirmation puis annuler ; modifier ; corriger un jour passé', async ({ page }) => {
  await open(page);
  await setup(page);
  await enterTestCase(page);
  await goDay(page, '2026-12-01');
  await expect(page.getByTestId('line')).toHaveCount(3);

  await page.getByTestId('delete-line').first().click();
  await page.getByTestId('confirm-no').click();
  await expect(page.getByTestId('line')).toHaveCount(3);

  await page.getByTestId('delete-line').first().click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('line')).toHaveCount(2);
  await page.getByTestId('toast-undo').click();
  await expect(page.getByTestId('line')).toHaveCount(3);
  await expect(page.getByTestId('day-resultat')).toHaveText(/13\s000/);

  // Correction : la vente du 1er passe de 45 000 à 46 000 → la caisse finale passe à 80 500.
  await page.getByRole('button', { name: '✏️ Modifier' }).first().click();
  await page.getByRole('button', { name: 'Effacer un chiffre' }).click({ clickCount: 5 });
  await typeAmount(page, 46_000);
  await page.getByTestId('save-entry').click();
  await expect(page.getByTestId('day-resultat')).toHaveText(/14\s000/);
  await page.getByTestId('tab-mois').click();
  await expect(page.getByTestId('month-caisse')).toHaveText(/80\s500/);
});

test('comptage de caisse : affiche l’écart', async ({ page }) => {
  await open(page);
  await setup(page);
  await enterTestCase(page);
  await goDay(page, '2026-12-03');
  await page.getByTestId('count-cash').click();
  await typeAmount(page, 78_000);
  await page.getByTestId('save-count').click();
  await expect(page.getByTestId('count-gap').first()).toHaveText(/Il manque 1\s500\sF/);
  await expectNoHScroll(page);
});

test('saisie détaillée ; un changement de prix ne modifie pas les anciennes ventes', async ({ page }) => {
  await open(page);
  await setup(page);
  await createProduct(page, { name: 'Produit test A', price: 500, unit: 'bouteille' });
  await expectNoHScroll(page);

  await goDay(page, '2026-12-03');
  await page.getByTestId('add-vente').click();
  await page.getByTestId('mode-detail').click();
  await page.getByTestId('article-name').fill('Article test');
  await page.getByLabel("Prix d'une unité").fill('500');
  await page.getByRole('button', { name: 'Plus' }).click();
  await page.getByRole('button', { name: 'Plus' }).click();
  await expectNoHScroll(page);
  await page.getByTestId('save-entry').click();
  await expect(page.getByTestId('day-ventes')).toHaveText(/1\s500/);

  // Le prix passe à 700 : la fiche se ferme, le produit montre le nouveau prix, la vente notée reste à 1 500.
  await page.getByTestId('tab-produits').click();
  await page.getByTestId('product-card').filter({ hasText: 'Produit test A' }).click();
  await page.getByTestId('edit-product').click();
  await page.getByTestId('product-price').fill('700');
  await page.getByTestId('save-product').click();
  await expect(page.getByRole('heading', { name: 'Modifier le produit' })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: '✕ Fermer' }).click();
  await expect(page.getByTestId('product-card').filter({ hasText: 'Produit test A' })).toContainText(/700\sF/);
  await goDay(page, '2026-12-03');
  await expect(page.getByTestId('day-ventes')).toHaveText(/1\s500/);
  await expect(page.getByText(/3 × 500\sF/)).toBeVisible();
});

test('jours oubliés et jours fermés dans le calendrier', async ({ page }) => {
  await open(page);
  await setup(page);
  await goDay(page, '2026-12-01');
  await add(page, 'vente', 1000);
  await goDay(page, '2026-12-02');
  await page.getByTestId('mark-closed').click();
  await page.getByTestId('tab-mois').click();
  await expect(page.getByLabel('1 : noté')).toBeVisible();
  await expect(page.getByLabel('2 : fermé')).toBeVisible();
  await expect(page.getByLabel('3 : oublié')).toBeVisible();
  // Choisir un jour fermé à l'avance (25 décembre)
  await page.getByTestId('edit-closed').click();
  await page.getByLabel('25 : à venir').click();
  await expect(page.getByLabel('25 : fermé')).toBeVisible();
  await page.getByTestId('edit-closed').click();
  await expectNoHScroll(page);
});

test('rappel de sauvegarde', async ({ page }) => {
  await open(page);
  await setup(page);
  await expect(page.getByTestId('backup-reminder')).toHaveCount(0);
  await add(page, 'vente', 1000);
  await expect(page.getByTestId('backup-reminder')).toContainText('jamais');
});
