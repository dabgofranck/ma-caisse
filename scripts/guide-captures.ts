import { expect, test, type Locator, type Page } from '@playwright/test';
import { createProduct, open, setup, typeAmount } from '../e2e/helpers';

const OUT = 'docs_maman/guide/';

/** Entoure un bouton en rouge avec un numéro. */
async function mark(page: Page, loc: Locator, n: number) {
  await expect(page.getByTestId('toast')).toHaveCount(0, { timeout: 15_000 });
  const b = (await loc.first().boundingBox())!;
  await page.evaluate(({ b, n }) => {
    const box = document.createElement('div');
    box.className = 'guide-mark';
    Object.assign(box.style, { position: 'fixed', left: `${b.x - 4}px`, top: `${b.y - 4}px`, width: `${b.width + 8}px`, height: `${b.height + 8}px`,
      border: '5px solid #dc2626', borderRadius: '14px', zIndex: '9999', pointerEvents: 'none' });
    const dot = document.createElement('div');
    dot.textContent = String(n);
    Object.assign(dot.style, { position: 'absolute', left: '-18px', top: '-18px', width: '36px', height: '36px', borderRadius: '50%',
      background: '#dc2626', color: '#fff', font: 'bold 24px sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center' });
    box.appendChild(dot);
    document.body.appendChild(box);
  }, { b, n });
}
async function shot(page: Page, name: string) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}${name}.png` });
  await page.evaluate(() => document.querySelectorAll('.guide-mark').forEach((e) => e.remove()));
}

test('captures du guide', async ({ page }) => {
  await open(page);
  await setup(page, '2026-12-01', 20_000);
  await createProduct(page, { name: 'Boisson (exemple)', price: 500, unit: 'bouteille', init: 10, cost: 300 });

  // 1. Vente
  await page.getByTestId('tab-jour').click();
  await mark(page, page.getByTestId('add-vente'), 1);
  await shot(page, '1a-vente');
  await page.getByTestId('add-vente').click();
  await typeAmount(page, 5000);
  await page.getByTestId('save-entry').scrollIntoViewIfNeeded();
  await mark(page, page.getByTestId('save-entry'), 3);
  await mark(page, page.locator('[data-testid=keypad]'), 2);
  await shot(page, '1-vente');
  await page.getByTestId('save-entry').click();

  // 2. Achat (produit suivi)
  await page.getByTestId('tab-produits').click();
  await page.getByTestId('product-card').first().click();
  await page.getByTestId('act-achat').click();
  await page.getByTestId('qty-input').fill('12');
  await typeAmount(page, 3600);
  await page.getByText('Combien ? (bouteille)').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await mark(page, page.getByTestId('qty-input'), 1);
  await mark(page, page.locator('[data-testid=keypad] > :first-child'), 2);
  await shot(page, '2-achat');
  await page.getByTestId('save-move').click();

  // 3. Casse
  await page.getByTestId('act-sortie').click();
  await page.getByTestId('save-move').scrollIntoViewIfNeeded();
  await mark(page, page.getByTestId('save-move'), 3);
  await mark(page, page.getByRole('button', { name: 'Cassé', exact: true }), 1);
  await mark(page, page.getByTestId('qty-input'), 2);
  await shot(page, '3-casse');
  await page.getByRole('button', { name: 'Cassé', exact: true }).click();
  await page.getByTestId('save-move').click();
  await page.getByRole('dialog').getByRole('button', { name: /Fermer/ }).last().click();

  // 4. Ce qui reste
  await page.getByTestId('tab-produits').click();
  await page.waitForTimeout(500);
  await mark(page, page.getByTestId('tab-produits'), 1);
  await page.getByTestId('product-card').first().scrollIntoViewIfNeeded();
  await mark(page, page.getByTestId('product-card').first(), 2);
  await shot(page, '4-reste');

  // 5. Sauvegarde
  await page.getByTestId('tab-reglages').click();
  await mark(page, page.getByTestId('tab-reglages'), 1);
  await mark(page, page.getByTestId('backup'), 2);
  await shot(page, '5-sauvegarde');
});
