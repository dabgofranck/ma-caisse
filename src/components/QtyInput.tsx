import { formatNumber, roundQty } from '../lib/qty';

/** Quantité : boutons − / + et champ modifiable (virgule acceptée si l'unité le permet). */
export function QtyInput({ value, onChange, decimal, label = 'Quantité', testId = 'qty-input', min = 0 }: { value: string; onChange: (v: string) => void; decimal: boolean; label?: string; testId?: string; min?: number }) {
  const n = Number(value.replace(',', '.')) || 0;
  const step = (d: number) => onChange(formatNumber(Math.max(min, roundQty(n + d))).replace(/\u00A0/g, ''));
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="Moins" onClick={() => step(-1)} className="h-14 w-14 shrink-0 rounded-xl bg-slate-200 text-3xl font-bold">−</button>
      <input inputMode={decimal ? 'decimal' : 'numeric'} aria-label={label} data-testid={testId} value={value}
        onChange={(e) => onChange(e.target.value.replace(decimal ? /[^\d,.]/g : /\D/g, ''))}
        className="tabular h-14 min-w-0 flex-1 rounded-xl border-2 border-slate-400 text-center text-3xl font-bold" />
      <button type="button" aria-label="Plus" onClick={() => step(1)} className="h-14 w-14 shrink-0 rounded-xl bg-slate-200 text-3xl font-bold">+</button>
    </div>
  );
}
