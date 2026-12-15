import { test, expect, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { enterTestCase, open, setup } from './helpers';

/*
 * Simule un vrai hébergement statique qui change de version :
 * deux constructions de l'appli (v-A puis v-B) servies tour à tour à la même adresse,
 * avec l'en-tête de cache de GitHub Pages (max-age=600).
 */
const PORT = 4180;
const ROOT = resolve('.e2e-builds');
const DIR = { A: join(ROOT, 'A'), B: join(ROOT, 'B') };
const VERSION = { A: '1.0.0-essai-A', B: '1.1.0-essai-B' };
let current: 'A' | 'B' = 'A';
let server: Server;

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.txt': 'text/plain',
};

test.describe.configure({ timeout: 240_000 });
test.use({ baseURL: `http://localhost:${PORT}/ma-caisse/` });

test.beforeAll(async () => {
  for (const k of ['A', 'B'] as const) {
    execSync(`npx vite build --outDir "${DIR[k]}" --emptyOutDir`, { env: { ...process.env, APP_VERSION: VERSION[k] }, stdio: 'pipe' });
  }
  server = createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (!url.startsWith('/ma-caisse/')) { res.writeHead(404).end(); return; }
    let file = normalize(join(DIR[current], url.slice('/ma-caisse/'.length)));
    if (!file.startsWith(DIR[current])) { res.writeHead(403).end(); return; }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' });
    res.end(readFileSync(file));
  }).listen(PORT);
});
test.afterAll(() => { server?.close(); });

/** Tout le contenu de la base, table par table (lecture brute d'IndexedDB). */
async function dumpDb(page: Page) {
  return page.evaluate(() => new Promise<Record<string, unknown[]>>((ok, ko) => {
    const r = indexedDB.open('ma-caisse');
    r.onerror = () => ko(r.error);
    r.onsuccess = () => {
      const db = r.result; const out: Record<string, unknown[]> = {};
      const names = [...db.objectStoreNames];
      const tx = db.transaction(names, 'readonly');
      for (const n of names) { const g = tx.objectStore(n).getAll(); g.onsuccess = () => { out[n] = g.result; }; }
      tx.oncomplete = () => { db.close(); ok(out); };
    };
  }));
}

async function bilanTexts(page: Page) {
  await page.getByTestId('tab-bilan').click();
  const ids = ['bilan-ventes', 'bilan-depenses', 'bilan-resultat', 'bilan-caisse'];
  const out: Record<string, string> = {};
  for (const id of ids) out[id] = (await page.getByTestId(id).innerText()).trim();
  return out;
}

async function version(page: Page) {
  await page.getByTestId('tab-reglages').click();
  return page.getByText(/^Version /).innerText();
}

async function installA(page: Page) {
  current = 'A';
  await open(page);
  await setup(page);
  await enterTestCase(page);
  // Le service worker garde l'appli sur le téléphone.
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  expect(await version(page)).toContain(VERSION.A);
  const totals = await bilanTexts(page);
  expect(totals['bilan-caisse']).toMatch(/79\s500/);
  expect(totals['bilan-resultat']).toMatch(/29\s500/);
  return { totals, db: await dumpDb(page) };
}

test('mise à jour acceptée par le bandeau : mêmes données, mêmes totaux, nouvelle version', async ({ page }) => {
  const before = await installA(page);

  current = 'B'; // on « déploie » la version modifiée
  await page.reload();
  const banner = page.getByText('Nouvelle version prête. Tes données restent.');
  await expect(banner).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Mettre à jour' }).click();
  await expect.poll(() => version(page), { timeout: 30_000 }).toContain(VERSION.B);
  await expect(banner).toHaveCount(0);

  expect(await bilanTexts(page)).toEqual(before.totals);
  expect(await dumpDb(page)).toEqual(before.db);
});

test('mise à jour sans rien toucher : elle ferme l’appli, la rouvre, la nouvelle version est là', async ({ page, context }) => {
  const before = await installA(page);

  current = 'B';
  await page.reload(); // le téléphone voit la nouvelle version en arrière-plan
  await expect(page.getByText('Nouvelle version prête. Tes données restent.')).toBeVisible({ timeout: 30_000 });
  await page.close(); // elle ignore le bandeau et ferme l'appli

  const again = await context.newPage();
  await open(again);
  await expect.poll(() => version(again), { timeout: 30_000 }).toContain(VERSION.B);
  expect(await bilanTexts(again)).toEqual(before.totals);
  expect(await dumpDb(again)).toEqual(before.db);
});

test('installable, s’ouvre hors connexion après une première ouverture, demande le stockage protégé', async ({ page, context }) => {
  current = 'A';
  await page.addInitScript(() => {
    const w = window as unknown as { __persistCalls: number };
    w.__persistCalls = 0;
    const orig = navigator.storage.persist.bind(navigator.storage);
    navigator.storage.persist = () => { w.__persistCalls++; return orig(); };
  });
  const before = await installA(page);
  expect(await page.evaluate(() => (window as unknown as { __persistCalls: number }).__persistCalls)).toBeGreaterThan(0);
  await page.getByTestId('tab-reglages').click();
  await expect(page.getByTestId('persist-status')).toBeVisible();

  // Critères d'installation de Chrome (même contrôle que l'onglet « Application » des outils de Chrome).
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  expect(installabilityErrors, JSON.stringify(installabilityErrors)).toEqual([]);
  const manifest = await (await page.request.get('manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ display: 'standalone', start_url: './', short_name: 'Ma Caisse' });

  // Mode avion
  await context.setOffline(true);
  await page.reload();
  expect(await bilanTexts(page)).toEqual(before.totals);
  const fresh = await context.newPage(); // nouvelle ouverture, toujours sans réseau
  await open(fresh);
  await expect(fresh.getByTestId('add-vente')).toBeVisible();
  expect(await bilanTexts(fresh)).toEqual(before.totals);
  // Le PDF du mois se fabrique aussi sans réseau.
  const [download] = await Promise.all([fresh.waitForEvent('download'), fresh.getByTestId('export-pdf').click()]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  await context.setOffline(false);
});
