/**
 * Base locale (IndexedDB via Dexie).
 * RÈGLE : ne jamais supprimer ni renommer une table ou une version.
 * Pour faire évoluer le schéma, ajouter `this.version(2).stores({...}).upgrade(...)`
 * sans toucher à la version 1 : les données existantes sont conservées.
 */
import Dexie, { type Table } from 'dexie';
import type { Ledger, Movement, StockCount } from './calc';
import { todayISO, type ISODate } from './dates';
import { DEFAULT_UNITS } from './qty';

export const DEFAULT_CATEGORIES = ['Boissons', 'Boissons alcoolisées', 'Poisson', 'Nourriture', 'Autre'];

export interface PriceChange {
  date: ISODate;
  price: number;
  costPrice?: number;
}

export interface Product {
  id?: number;
  name: string;
  /** Catégorie (liste modifiable dans les réglages). */
  category: string;
  /** Unité de vente ; le stock est toujours compté dans cette unité. */
  unit: string;
  /** Prix de vente par défaut. Le changer ne modifie jamais les anciennes ventes. */
  price: number;
  /** Prix d'achat d'une unité d'achat (ex. 1 casier). Facultatif. */
  costPrice?: number;
  /** Unité d'achat (ex. casier) et nombre d'unités de vente dedans (ex. 12). */
  purchaseUnit?: string;
  conversion?: number;
  /** En dessous de cette quantité : « bientôt fini ». */
  threshold?: number;
  /** Photo réduite (data URL JPEG). */
  photo?: string;
  trackStock: boolean;
  archived?: boolean;
  /** Produit d'exemple fourni au départ, à modifier ou supprimer. */
  example?: boolean;
  /** Historique des prix (le plus ancien en premier). */
  priceHistory?: PriceChange[];
}

/** Met une fiche produit ancienne (version 1) au format actuel. */
export function migrateProduct(p: Product & { category: string }) {
  if (p.category === 'boisson') p.category = 'Boissons';
  if (p.category === 'nourriture') p.category = 'Nourriture';
  p.unit ??= 'pièce';
  p.trackStock ??= false;
  p.priceHistory ??= [{ date: todayISO(), price: p.price }];
  return p;
}

export interface CashCount {
  id?: number;
  date: ISODate;
  /** Argent réellement compté dans la caisse. */
  amount: number;
  createdAt: number;
}

export interface ClosedDay {
  date: ISODate;
}

export interface Meta {
  key: string;
  value: unknown;
}

export class CaisseDB extends Dexie {
  movements!: Table<Movement, number>;
  products!: Table<Product, number>;
  cashCounts!: Table<CashCount, number>;
  closedDays!: Table<ClosedDay, string>;
  stocks!: Table<StockCount, string>;
  meta!: Table<Meta, string>;

  constructor(name = 'ma-caisse') {
    super(name);
    this.version(1).stores({
      movements: '++id, date, type',
      products: '++id, category',
      cashCounts: '++id, date',
      closedDays: '&date',
      stocks: '&month',
      meta: '&key',
    });
    // Version 2 : suivi du stock. On AJOUTE un index ; rien n'est supprimé.
    this.version(2)
      .stores({ movements: '++id, date, type, productId' })
      .upgrade((tx) => tx.table('products').toCollection().modify((p: Product) => { migrateProduct(p); }));
  }
}

export const db = new CaisseDB();

// ---- Réglages (table meta) ----

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value });
}

export const META_LEDGER = 'ledger';
export const META_LAST_BACKUP = 'lastBackupAt';
export const META_BEFORE_RESTORE = 'avantRestauration';
export const META_CATEGORIES = 'categories';
export const META_UNITS = 'units';
export { DEFAULT_UNITS };

/** Produits d'exemple : noms et prix clairement fictifs, à remplacer par les vrais. */
const ex = (name: string, category: string, unit: string): Product => ({ name, category, unit, price: 100, example: true, trackStock: false, priceHistory: [{ date: todayISO(), price: 100 }] });
export const EXAMPLE_PRODUCTS: Product[] = [
  ex('Exemple – boisson 1 (à modifier)', 'Boissons', 'bouteille'),
  ex('Exemple – boisson 2 (à modifier)', 'Boissons', 'bouteille'),
  ex('Exemple – plat 1 (à modifier)', 'Nourriture', 'plat'),
  ex('Exemple – plat 2 (à modifier)', 'Nourriture', 'plat'),
];

/** Retire les produits d'exemple jamais utilisés (anciennes versions en créaient au démarrage). */
export async function removeUnusedExamples() {
  await db.transaction('rw', db.products, db.movements, async () => {
    for (const p of await db.products.filter((x) => !!x.example).toArray()) {
      if ((await db.movements.where('productId').equals(p.id!).count()) === 0) await db.products.delete(p.id!);
    }
  });
}

export async function startLedger(ledger: Ledger) {
  await setMeta(META_LEDGER, ledger);
  await requestPersistence();
}

/** Demande au navigateur de ne jamais effacer les données sans l'accord de l'utilisatrice. */
export async function requestPersistence(): Promise<boolean | undefined> {
  try {
    if (!navigator.storage?.persist) return undefined;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return undefined;
  }
}

export async function isPersisted(): Promise<boolean | undefined> {
  try {
    return navigator.storage?.persisted ? await navigator.storage.persisted() : undefined;
  } catch {
    return undefined;
  }
}
