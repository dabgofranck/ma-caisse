import { expect, type Page } from '@playwright/test';

export const TODAY = new Date('2026-12-03T18:00:00Z');

export async function open(page: Page) {
  await page.clock.setFixedTime(TODAY);
  // Pas de menu de partage sur ordinateur : le fichier est téléchargé à la place.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); });
  await page.goto('./');
}

export async function typeAmount(page: Page, n: number) {
  for (const ch of String(n)) await page.locator(`[data-testid=keypad] [data-key="${ch}"]`).click();
}

export async function setup(page: Page, startDate = '2026-12-01', cash = 50_000) {
  await page.getByTestId('setup-date').fill(startDate);
  await typeAmount(page, cash);
  await page.getByTestId('setup-start').click();
  await expect(page.getByTestId('add-vente')).toBeVisible();
}

export async function goDay(page: Page, date: string) {
  await page.getByTestId('tab-jour').click();
  await page.getByTestId('date-input').fill(date);
}

export async function add(page: Page, type: 'vente' | 'achat', amount: number) {
  if (!amount) return;
  await page.getByTestId(`add-${type}`).click();
  await typeAmount(page, amount);
  await page.getByTestId('save-entry').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** Aucune barre de défilement horizontale à 360 px. */
export async function expectNoHScroll(page: Page) {
  const w = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth));
  expect(w, 'largeur de page').toBeLessThanOrEqual(360);
}

/**
 * Cas de test obligatoire, avec seulement Vente et Achat (choix de la famille) :
 * les charges (glace, gaz…) sont notées comme achats ; pas d'argent « maison ».
 * Bénéfices 13 000 / 36 500 / −20 000, total 29 500 ; caisse 50 000 + 29 500 = 79 500.
 * (Le cas complet avec charges et maison reste vérifié dans tests/calc.test.ts.)
 */
export async function enterTestCase(page: Page) {
  const rows: [string, number, number, number][] = [
    ['2026-12-01', 45_000, 30_000, 2_000],
    ['2026-12-02', 38_000, 0, 1_500],
    ['2026-12-03', 20_000, 40_000, 0],
  ];
  for (const [d, v, a, c] of rows) {
    await goDay(page, d);
    await add(page, 'vente', v);
    await add(page, 'achat', a);
    await add(page, 'achat', c);
  }
}

/** Crée un produit depuis l'onglet Produits (champs rapides + détails facultatifs). Reste sur l'onglet Produits. */
export async function createProduct(page: Page, o: { name: string; price: number; unit: string; init?: number; cost?: number; purchaseUnit?: string; conversion?: number; threshold?: number; track?: boolean }) {
  await page.getByTestId('tab-produits').click();
  await page.getByTestId('new-product').click();
  await page.getByTestId('product-name').fill(o.name);
  await page.getByTestId('product-price').fill(String(o.price));
  // Une puce choisie s'appelle « ✔ bouteille » : on accepte les deux formes.
  await page.getByTestId('product-unit').getByRole('button', { name: new RegExp(`^(✔ )?${o.unit}$`) }).click();
  if (o.init !== undefined) await page.getByTestId('product-init').fill(String(o.init));
  if (o.cost !== undefined || o.purchaseUnit || o.threshold !== undefined || o.track === false) {
    await page.getByTestId('product-more').click();
    if (o.purchaseUnit) {
      await page.getByTestId('product-purchase-unit').getByRole('button', { name: o.purchaseUnit, exact: true }).click();
      await page.getByTestId('product-conversion').fill(String(o.conversion));
    }
    if (o.cost !== undefined) await page.getByTestId('product-cost').fill(String(o.cost));
    if (o.threshold !== undefined) await page.getByTestId('product-threshold').fill(String(o.threshold));
    if (o.track === false) await page.getByTestId('product-track').uncheck();
  }
  await page.getByTestId('save-product').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('product-card').filter({ hasText: o.name })).toBeVisible();
}
