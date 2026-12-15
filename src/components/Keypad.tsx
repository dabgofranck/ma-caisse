import { formatF } from '../lib/money';

/** Pavé numérique à grosses touches. `digits` : chaîne de chiffres (sans séparateurs). */
export function Keypad({ digits, onChange, testId = 'keypad' }: { digits: string; onChange: (d: string) => void; testId?: string }) {
  const press = (k: string) => {
    if (k === '⌫') return onChange(digits.slice(0, -1));
    const next = (digits + k).replace(/^0+/, '');
    if (next.length > 10) return;
    onChange(next);
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', '⌫'];
  return (
    <div data-testid={testId}>
      <div className="tabular mb-3 rounded-2xl border-4 border-slate-800 bg-slate-50 px-3 py-3 text-right text-4xl font-extrabold" data-testid="amount-display" aria-live="polite">
        {formatF(Number(digits || 0))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            aria-label={k === '⌫' ? 'Effacer un chiffre' : k}
            data-key={k}
            onClick={() => press(k)}
            className={`h-16 rounded-2xl text-3xl font-bold active:scale-95 ${k === '⌫' ? 'bg-slate-300' : 'bg-slate-100 border-2 border-slate-300'}`}
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  );
}
