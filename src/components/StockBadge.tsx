import { formatQty } from '../lib/qty';
import { stockLevel, type StockLevel } from '../lib/stock';

const LOOK: Record<StockLevel, { word: string; sym: string; cls: string }> = {
  ok: { word: 'OK', sym: '✔', cls: 'bg-green-100 text-green-900 border-green-700' },
  bientot: { word: 'Bientôt fini', sym: '⚠', cls: 'bg-amber-100 text-amber-950 border-amber-600' },
  rupture: { word: 'Rupture', sym: '✖', cls: 'bg-red-100 text-red-900 border-red-700' },
  verifier: { word: 'À vérifier', sym: '❓', cls: 'bg-purple-100 text-purple-950 border-purple-700' },
};

/** Stock : quantité + mot + symbole + couleur (jamais la couleur seule). */
export function StockBadge({ qty, unit, threshold }: { qty: number; unit: string; threshold?: number }) {
  const l = LOOK[stockLevel(qty, threshold)];
  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-2 rounded-xl border-2 px-2 py-1 font-bold ${l.cls}`} data-testid="stock-badge">
      <span className="tabular">{formatQty(qty, unit)}</span>
      <span className="text-sm uppercase">{l.sym} {l.word}</span>
    </span>
  );
}
