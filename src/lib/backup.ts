/** Sauvegarde / restauration du carnet complet dans un fichier texte (JSON). */
import { cashAtEndOf, MOVEMENT_TYPES, type Ledger, type Movement, type StockCount } from './calc';
import { db, META_BEFORE_RESTORE, META_CATEGORIES, META_LAST_BACKUP, META_LEDGER, META_UNITS, migrateProduct, setMeta, type CashCount, type ClosedDay, type Product } from './db';
import type { Unit } from './qty';
import { todayISO } from './dates';

export const BACKUP_APP = 'ma-caisse';
/** 1 : caisse seule. 2 : + stock (produits complets, mouvements de stock, historique des prix, catégories, unités). */
export const BACKUP_FORMAT = 2;

export interface BackupData {
  ledger: Ledger | null;
  movements: Movement[];
  products: Product[];
  cashCounts: CashCount[];
  closedDays: ClosedDay[];
  stocks: StockCount[];
  categories?: string[];
  units?: Unit[];
  lastBackupAt?: number;
}

export interface BackupFile {
  app: typeof BACKUP_APP;
  format: number;
  exportedAt: string;
  data: BackupData;
}

export async function collectData(): Promise<BackupData> {
  return db.transaction('r', [db.movements, db.products, db.cashCounts, db.closedDays, db.stocks, db.meta], async () => ({
    ledger: ((await db.meta.get(META_LEDGER))?.value as Ledger | undefined) ?? null,
    movements: await db.movements.toArray(),
    products: await db.products.toArray(),
    cashCounts: await db.cashCounts.toArray(),
    closedDays: await db.closedDays.toArray(),
    stocks: await db.stocks.toArray(),
    categories: (await db.meta.get(META_CATEGORIES))?.value as string[] | undefined,
    units: (await db.meta.get(META_UNITS))?.value as Unit[] | undefined,
  }));
}

export async function makeBackup(): Promise<{ text: string; filename: string }> {
  const file: BackupFile = { app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), data: await collectData() };
  // .txt : type de fichier accepté par le partage Android (WhatsApp) ; contenu JSON.
  return { text: JSON.stringify(file), filename: `ma-caisse-sauvegarde-${todayISO()}.txt` };
}

const isDate = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isAmount = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

/** Lit et vérifie un fichier de sauvegarde. Lève une erreur en français si invalide. */
export function parseBackup(text: string): BackupFile {
  let obj: BackupFile;
  try {
    obj = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error("Ce fichier n'est pas une sauvegarde de Ma Caisse.");
  }
  if (!obj || obj.app !== BACKUP_APP || typeof obj.data !== 'object') throw new Error("Ce fichier n'est pas une sauvegarde de Ma Caisse.");
  if (obj.format > BACKUP_FORMAT) throw new Error("Cette sauvegarde vient d'une version plus récente. Mettez l'application à jour.");
  const d = obj.data;
  const arrays = ['movements', 'products', 'cashCounts', 'closedDays', 'stocks'] as const;
  for (const k of arrays) if (!Array.isArray(d[k])) throw new Error('Sauvegarde incomplète ou abîmée.');
  for (const m of d.movements) {
    if (!isDate(m.date) || !MOVEMENT_TYPES.includes(m.type) || !isAmount(m.amount) || (m.qty !== undefined && !Number.isFinite(m.qty))) throw new Error('Sauvegarde abîmée : une ligne est illisible.');
  }
  if (d.ledger && (!isDate(d.ledger.startDate) || !Number.isSafeInteger(d.ledger.startCash))) throw new Error('Sauvegarde abîmée : caisse de départ illisible.');
  // Sauvegarde ancienne (format 1) : on met les produits au format actuel.
  d.products = d.products.map((p) => migrateProduct({ ...p }));
  return obj;
}

export interface BackupPreview {
  exportedAt: string;
  lines: number;
  firstDate?: string;
  lastDate?: string;
  cash?: number;
}

export function previewBackup(f: BackupFile): BackupPreview {
  const dates = f.data.movements.map((m) => m.date).sort();
  const last = dates[dates.length - 1];
  return {
    exportedAt: f.exportedAt,
    lines: f.data.movements.length,
    firstDate: dates[0],
    lastDate: last,
    cash: f.data.ledger ? cashAtEndOf(f.data.movements, f.data.ledger, last ?? f.data.ledger.startDate) : undefined,
  };
}

/** Remplace tout le carnet par la sauvegarde. Une copie de l'ancien carnet est gardée dans l'appareil. */
export async function restoreBackup(f: BackupFile) {
  const before = await collectData();
  const d = f.data;
  await db.transaction('rw', [db.movements, db.products, db.cashCounts, db.closedDays, db.stocks, db.meta], async () => {
    await Promise.all([db.movements.clear(), db.products.clear(), db.cashCounts.clear(), db.closedDays.clear(), db.stocks.clear()]);
    await db.movements.bulkAdd(d.movements);
    await db.products.bulkAdd(d.products);
    await db.cashCounts.bulkAdd(d.cashCounts);
    await db.closedDays.bulkAdd(d.closedDays);
    await db.stocks.bulkAdd(d.stocks);
    await setMeta(META_BEFORE_RESTORE, { savedAt: Date.now(), data: before });
    if (d.ledger) await setMeta(META_LEDGER, d.ledger);
    if (d.categories) await setMeta(META_CATEGORIES, d.categories);
    if (d.units) await setMeta(META_UNITS, d.units);
    await setMeta(META_LAST_BACKUP, Date.now());
  });
}
