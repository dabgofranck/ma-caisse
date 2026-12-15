import { useMemo, useState } from 'react';
import type { CashType, Movement } from '../lib/calc';
import { db, type Product } from '../lib/db';
import { formatDayLong, type ISODate } from '../lib/dates';
import { formatF, parseAmount } from '../lib/money';
import { ENTRY_TYPES, TYPES } from '../lib/types';
import { formatNumber, parseQty, unitIsDecimal, type Unit } from '../lib/qty';
import { QtyInput } from './QtyInput';
import { StockMoveSheet } from './StockMoveSheet';
import { Keypad } from './Keypad';
import { BigButton, Sheet } from './ui';
import type { Notify } from './Toast';

interface Line {
  key: number;
  label: string;
  productId?: number;
  qty: string;
  decimal: boolean;
  price: string;
}

let lineKey = 0;

/**
 * Saisie d'un mouvement.
 * - rapide : un montant (pavé numérique) + libellé facultatif ;
 * - détaillée (facultative) : par produit, quantité × prix.
 * En modification (`editing`), on corrige la ligne existante.
 */
export function EntrySheet({ type: initialType, date, editing, products, units, minDate, onClose, notify }: {
  type: CashType;
  date: ISODate;
  editing?: Movement;
  products: Product[];
  units: Unit[];
  minDate: ISODate;
  onClose: () => void;
  notify: Notify;
}) {
  const [type, setType] = useState<CashType>((editing?.type as CashType | undefined) ?? initialType);
  const [buying, setBuying] = useState<Product | null>(null);
  const active = products.filter((p) => !p.archived);
  const qtyStr = (q: number) => formatNumber(q).replace(/\u00A0/g, '');
  const isDetailedEdit = editing?.qty !== undefined && editing?.unitPrice !== undefined;
  const [mode, setMode] = useState<'rapide' | 'detail'>(isDetailedEdit ? 'detail' : 'rapide');
  const [digits, setDigits] = useState(editing && !isDetailedEdit ? String(editing.amount) : '');
  const [label, setLabel] = useState(editing?.label ?? '');
  const [lines, setLines] = useState<Line[]>(
    isDetailedEdit ? [{ key: ++lineKey, label: editing!.label ?? '', productId: editing!.productId, qty: qtyStr(editing!.qty!), decimal: unitIsDecimal(units, products.find((p) => p.id === editing!.productId)?.unit), price: String(editing!.unitPrice) }] : [],
  );
  const [error, setError] = useState('');
  const info = TYPES[type];

  const lineQty = (l: Line) => parseQty(l.qty, l.decimal) ?? 0;
  const lineTotal = (l: Line) => Math.round(lineQty(l) * (parseAmount(l.price) ?? 0));
  const detailTotal = useMemo(() => lines.reduce((s, l) => s + lineTotal(l), 0), [lines]);

  const addProduct = (p: Product) => {
    // Achat d'un produit : fiche dédiée (unité d'achat, prix payé) → stock et caisse en une seule ligne.
    if (type === 'achat') return setBuying(p);
    const existing = lines.find((l) => l.productId === p.id);
    if (existing) return setLines(lines.map((l) => (l === existing ? { ...l, qty: qtyStr(lineQty(l) + 1) } : l)));
    // Prix par défaut = prix de vente du produit (copié dans la ligne, jamais relu ensuite).
    setLines([...lines, { key: ++lineKey, label: p.name, productId: p.id, qty: '1', decimal: unitIsDecimal(units, p.unit), price: String(p.price) }]);
  };
  const update = (key: number, patch: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  async function save() {
    setError('');
    const now = Date.now();
    if (mode === 'rapide') {
      const amount = Number(digits || 0);
      if (amount <= 0) return setError('Tape le montant avec les chiffres.');
      const mv: Movement = { date, type, amount, label: label || undefined, createdAt: editing?.createdAt ?? now };
      if (editing?.id) {
        const prev = editing;
        await db.movements.put({ ...mv, id: editing.id });
        notify(`Ligne modifiée : ${formatF(amount)}`, () => db.movements.put(prev));
      } else {
        const id = await db.movements.add(mv);
        notify(`${info.label} ${type === 'vente' ? 'notée' : 'noté'} : ${formatF(amount)}`, () => db.movements.delete(id));
      }
      return onClose();
    }
    if (lines.some((l) => parseQty(l.qty, l.decimal) === null)) return setError('Une quantité est invalide (pas de virgule pour les bouteilles).');
    const valid = lines.filter((l) => lineQty(l) > 0 && (parseAmount(l.price) ?? 0) > 0);
    if (valid.length === 0) return setError('Choisis un produit et tape son prix.');
    if (valid.some((l) => !l.label.trim())) return setError('Écris le nom de chaque ligne.');
    const mvs: Movement[] = valid.map((l, i) => ({
      date, type, label: l.label.trim(), productId: l.productId, qty: lineQty(l),
      unitPrice: parseAmount(l.price)!, amount: lineTotal(l), createdAt: (editing?.createdAt ?? now) + i,
    }));
    if (editing?.id) {
      const prev = editing;
      let added: number[] = [];
      await db.transaction('rw', db.movements, async () => {
        await db.movements.put({ ...mvs[0], id: editing.id });
        if (mvs.length > 1) added = (await db.movements.bulkAdd(mvs.slice(1), { allKeys: true })) as number[];
      });
      notify('Ligne modifiée', () => db.transaction('rw', db.movements, async () => { await db.movements.put(prev); await db.movements.bulkDelete(added); }));
    } else {
      const ids = (await db.movements.bulkAdd(mvs, { allKeys: true })) as number[];
      notify(`${info.label} ${type === 'vente' ? 'notée' : 'noté'} : ${formatF(mvs.reduce((s, m) => s + m.amount, 0))}`, () => db.movements.bulkDelete(ids));
    }
    onClose();
  }

  const cats = [...new Set(active.map((p) => p.category))].map((c) => ({ key: c, title: c }));

  return (
    <Sheet title={<span>{info.icon} {editing ? 'Modifier' : info.label}</span>} onClose={onClose}>
      <p className="mb-2 text-center text-base text-slate-700">{formatDayLong(date)}</p>

      {editing && (
        <div className="mb-3 grid grid-cols-2 gap-1" role="radiogroup" aria-label="Type de ligne">
          {(ENTRY_TYPES.includes(editing.type as CashType) ? ENTRY_TYPES : [...ENTRY_TYPES, editing.type as CashType]).map((t) => (
            <button key={t} role="radio" aria-checked={t === type} onClick={() => setType(t)}
              className={`rounded-xl border-2 px-1 py-2 text-sm font-bold ${t === type ? 'border-slate-900 ' + TYPES[t].btn : 'border-slate-300 bg-white'}`}>
              <div className="text-xl">{TYPES[t].icon}</div>{TYPES[t].label}
            </button>
          ))}
        </div>
      )}

      {!editing && type !== 'maison' && (
        <div className="mb-3 grid grid-cols-2 gap-2">
          <button onClick={() => setMode('rapide')} className={`rounded-xl border-2 py-2 text-base font-bold ${mode === 'rapide' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>⚡ Montant total</button>
          <button onClick={() => setMode('detail')} data-testid="mode-detail" className={`rounded-xl border-2 py-2 text-base font-bold ${mode === 'detail' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>📝 Par produit</button>
        </div>
      )}

      {mode === 'rapide' ? (
        <>
          <Keypad digits={digits} onChange={setDigits} />
          {type === 'vente' && !editing && <p className="mt-2 rounded-xl bg-slate-100 p-2 text-base" data-testid="quick-note">ℹ Ces ventes ne sont pas rattachées à des produits : le stock ne change pas. Pour suivre le stock, choisis « Par produit ».</p>}
          {info.chips.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 text-base text-slate-700">Pour quoi ? (pas obligatoire)</p>
              <div className="flex flex-wrap gap-2">
                {info.chips.map((c) => (
                  <button key={c} onClick={() => setLabel(label === c ? '' : c)} aria-pressed={label === c}
                    className={`rounded-full border-2 px-3 py-2 text-base font-semibold ${label === c ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white'}`}>
                    {label === c ? '✔ ' : ''}{c}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-3">
          {!isDetailedEdit && type !== 'charge' && cats.map((c) => {
            const list = active.filter((p) => p.category === c.key);
            if (list.length === 0) return null;
            return (
              <div key={c.key}>
                <p className="mb-1 font-bold">{c.title}</p>
                <div className="flex flex-wrap gap-2">
                  {list.map((p) => (
                    <button key={p.id} onClick={() => addProduct(p)} className="rounded-xl border-2 border-slate-300 bg-slate-50 px-3 py-2 text-left text-base font-semibold">
                      + {p.name}{type === 'vente' && <span className="block text-sm font-normal">{formatF(p.price)}</span>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {!isDetailedEdit && (
            <button onClick={() => setLines([...lines, { key: ++lineKey, label: '', qty: '1', decimal: true, price: '' }])} className="rounded-xl border-2 border-dashed border-slate-400 px-3 py-2 text-base font-semibold">
              + Autre chose
            </button>
          )}
          {lines.map((l) => (
            <div key={l.key} className="rounded-xl border-2 border-slate-300 p-2">
              {l.productId === undefined ? (
                <input value={l.label} onChange={(e) => update(l.key, { label: e.target.value })} placeholder="Nom (ex. glace)" className="mb-2 w-full rounded-lg border-2 border-slate-300 px-2 py-2 text-lg" />
              ) : (
                <p className="mb-2 font-bold">{l.label}</p>
              )}
              <QtyInput value={l.qty} decimal={l.decimal} onChange={(v) => update(l.key, { qty: v })} />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-xl">×</span>
                <input inputMode="numeric" pattern="[0-9]*" value={l.price} aria-label="Prix d'une unité"
                  onChange={(e) => update(l.key, { price: e.target.value.replace(/\D/g, '') })} placeholder="prix"
                  className="tabular w-24 rounded-lg border-2 border-slate-300 px-2 py-2 text-right text-lg" />
                <span className="font-bold">F</span>
              </div>
              <p className="tabular mt-1 text-right text-lg font-bold">= {formatF(lineTotal(l))}</p>
            </div>
          ))}
          {lines.length > 0 && <p className="tabular text-right text-2xl font-extrabold">Total : {formatF(detailTotal)}</p>}
          {type === 'vente' && <p className="text-sm text-slate-600">Le prix peut être changé ici pour cette vente seulement.</p>}
          {type === 'achat' && <p className="text-sm text-slate-600">Touche un produit pour noter son achat : le stock monte et la dépense est notée une seule fois.</p>}
        </div>
      )}

      {error && <p className="mt-3 rounded-xl bg-red-100 p-2 text-lg font-bold text-red-800" role="alert">⚠ {error}</p>}
      <div className="mt-4 pb-6">
        <BigButton onClick={save} testId="save-entry" className="bg-green-800 text-white text-xl">✔ ENREGISTRER</BigButton>
      </div>
      {buying && <StockMoveSheet product={buying} action="achat" date={date} minDate={minDate} units={units} notify={notify} onClose={() => { setBuying(null); onClose(); }} />}
    </Sheet>
  );
}
