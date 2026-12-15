import { useLiveQuery } from 'dexie-react-hooks';
import type { Ledger } from './calc';
import { db, DEFAULT_CATEGORIES, META_CATEGORIES, META_LAST_BACKUP, META_LEDGER, META_UNITS } from './db';
import { DEFAULT_UNITS, type Unit } from './qty';

/** Toutes les données, relues automatiquement à chaque changement. */
export function useData() {
  const ledger = useLiveQuery(async () => ((await db.meta.get(META_LEDGER))?.value as Ledger | undefined) ?? null);
  const lastBackupAt = useLiveQuery(async () => ((await db.meta.get(META_LAST_BACKUP))?.value as number | undefined) ?? null);
  const categories = useLiveQuery(async () => ((await db.meta.get(META_CATEGORIES))?.value as string[] | undefined) ?? DEFAULT_CATEGORIES, [], DEFAULT_CATEGORIES);
  const units = useLiveQuery(async () => ((await db.meta.get(META_UNITS))?.value as Unit[] | undefined) ?? DEFAULT_UNITS, [], DEFAULT_UNITS);
  const movements = useLiveQuery(() => db.movements.toArray(), [], []);
  const products = useLiveQuery(() => db.products.toArray(), [], []);
  const closedDays = useLiveQuery(async () => new Set((await db.closedDays.toArray()).map((c) => c.date)), [], new Set<string>());
  const cashCounts = useLiveQuery(() => db.cashCounts.orderBy('id').toArray(), [], []);
  const stocks = useLiveQuery(() => db.stocks.toArray(), [], []);
  return { ledger, lastBackupAt, categories, units, movements, products, closedDays, cashCounts, stocks, loading: ledger === undefined };
}

export type Data = ReturnType<typeof useData>;
