import { useState } from 'react';
import type { Movement } from '../lib/calc';
import { db, type Product } from '../lib/db';
import { todayISO, type ISODate } from '../lib/dates';
import { formatF } from '../lib/money';
import { formatNumber, formatQty, parseQty, unitIsDecimal, type Unit } from '../lib/qty';
import { REASONS } from '../lib/types';
import { Keypad } from './Keypad';
import { QtyInput } from './QtyInput';
import type { Notify } from './Toast';
import { BigButton, Sheet } from './ui';

export type StockAction = 'achat' | 'vente' | 'sortie' | 'initial';

const TITLES: Record<StockAction, string> = { achat: "📦 J'ai acheté", vente: "💰 J'ai vendu", sortie: '💔 Perte ou casse', initial: '🏁 Stock de départ' };

/** Un mouvement de stock pour UN produit. Achat et vente vont aussi dans la caisse (une seule ligne, jamais deux). */
export function StockMoveSheet({ product, action, date: initialDate, minDate, editing, units, notify, onClose }: {
  product: Product; action: StockAction; date: ISODate; minDate: ISODate; editing?: Movement; units: Unit[]; notify: Notify; onClose: () => void;
}) {
  const hasPurchaseUnit = !!product.purchaseUnit && (product.conversion ?? 1) > 1;
  const [date, setDate] = useState(editing?.date ?? initialDate);
  const [buyUnit, setBuyUnit] = useState<string>(editing ? (editing.purchaseUnit ?? product.unit) : hasPurchaseUnit ? product.purchaseUnit! : product.unit);
  const qtyUnit = action === 'achat' ? buyUnit : product.unit;
  const decimal = unitIsDecimal(units, qtyUnit);
  const initQty = editing ? (action === 'achat' ? editing.purchaseQty ?? editing.qty : editing.qty) : action === 'vente' || action === 'sortie' ? 1 : undefined;
  const [qty, setQty] = useState(initQty !== undefined ? formatNumber(initQty).replace(/\u00A0/g, '') : '');
  const [paid, setPaid] = useState(editing && action === 'achat' ? String(editing.amount) : '');
  const [price, setPrice] = useState(String(editing?.unitPrice ?? (action === 'vente' ? product.price : '')));
  const [cost, setCost] = useState(editing?.unitCost !== undefined ? String(editing.unitCost) : '');
  const [kind, setKind] = useState<'perte' | 'conso'>(editing?.type === 'conso' ? 'conso' : 'perte');
  const [reason, setReason] = useState(editing?.reason ?? '');
  const [supplier, setSupplier] = useState(editing?.supplier ?? '');
  const [error, setError] = useState('');

  const q = parseQty(qty, decimal);
  const conv = buyUnit === product.purchaseUnit ? product.conversion ?? 1 : 1;
  const saleQty = q === null ? null : Math.round(q * conv * 1000) / 1000;
  const unitPrice = Number(price || 0);
  const saleTotal = q === null ? 0 : Math.round(q * unitPrice);

  async function save() {
    setError('');
    if (q === null || q <= 0) return setError(decimal ? 'Écris la quantité (ex. 2,5).' : 'Écris une quantité entière (pas de virgule).');
    const base = { date, productId: product.id, label: product.name, createdAt: editing?.createdAt ?? Date.now() };
    let mv: Movement;
    if (action === 'achat') {
      if (!(Number(paid || 0) > 0)) return setError('Tape combien tu as payé en tout.');
      mv = { ...base, type: 'achat', qty: saleQty!, purchaseQty: q, purchaseUnit: buyUnit, amount: Number(paid || 0), supplier: supplier.trim() || undefined };
    } else if (action === 'vente') {
      if (unitPrice <= 0) return setError('Écris le prix.');
      mv = { ...base, type: 'vente', qty: q, unitPrice, amount: saleTotal };
    } else if (action === 'sortie') {
      if (!reason) return setError('Choisis le motif.');
      mv = { ...base, type: kind, qty: q, amount: 0, reason };
    } else {
      mv = { ...base, type: 'initial', qty: q, amount: 0, unitCost: cost ? Number(cost) : undefined };
    }
    if (editing?.id) {
      const prev = editing;
      await db.movements.put({ ...mv, id: editing.id });
      notify('Ligne corrigée ✔', () => db.movements.put(prev));
    } else {
      const id = await db.movements.add(mv);
      notify(`${product.name} : ${action === 'achat' ? 'achat noté' : action === 'vente' ? 'vente notée' : action === 'sortie' ? 'sortie notée' : 'stock de départ noté'} ✔`, () => db.movements.delete(id));
    }
    onClose();
  }

  return (
    <Sheet title={editing ? '✏️ Corriger' : TITLES[action]} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-center text-xl font-bold">{product.name}</p>
        <label className="block text-base">Jour
          <input type="date" value={date} min={minDate} max={todayISO()} onChange={(e) => e.target.value && setDate(e.target.value)}
            className="mt-1 w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-lg" data-testid="move-date" />
        </label>

        {action === 'sortie' && (
          <div className="grid grid-cols-2 gap-2">
            {(['perte', 'conso'] as const).map((k) => (
              <button key={k} onClick={() => { setKind(k); setReason(''); }} aria-pressed={kind === k}
                className={`rounded-xl border-2 py-3 text-base font-bold ${kind === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>
                {k === 'perte' ? '💔 Perte / casse' : '🎁 Consommé / offert'}
              </button>
            ))}
          </div>
        )}

        {action === 'achat' && hasPurchaseUnit && (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Unité">
            {[product.purchaseUnit!, product.unit].map((u) => (
              <button key={u} role="radio" aria-checked={buyUnit === u} onClick={() => setBuyUnit(u)}
                className={`rounded-xl border-2 py-3 text-lg font-bold ${buyUnit === u ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>
                en {u}
              </button>
            ))}
          </div>
        )}

        <div>
          <p className="mb-1 text-lg font-bold">Combien ? ({qtyUnit})</p>
          <QtyInput value={qty} onChange={setQty} decimal={decimal} />
          {action === 'achat' && conv > 1 && saleQty !== null && <p className="mt-1 text-base" data-testid="conversion">= {formatQty(saleQty, product.unit)} (1 {buyUnit} = {product.conversion} {product.unit})</p>}
        </div>

        {action === 'achat' && (
          <div>
            <p className="mb-1 text-lg font-bold">Combien as-tu payé en tout ?</p>
            {product.costPrice ? <p className="mb-1 text-sm text-slate-700">Prix habituel : {formatF(product.costPrice)} par {product.purchaseUnit ?? product.unit}</p> : null}
            <Keypad digits={paid} onChange={setPaid} />
            <input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Fournisseur (pas obligatoire)" className="mt-2 w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-lg" />
            <p className="mt-1 text-sm text-slate-700">Cet achat est ajouté une seule fois dans les dépenses du jour.</p>
          </div>
        )}

        {action === 'vente' && (
          <div>
            <label className="block text-lg font-bold">Prix d'une unité (F)
              <input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} data-testid="sale-price"
                className="tabular mt-1 w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-2xl" />
            </label>
            <p className="text-sm text-slate-700">Change le prix ici pour une remise ou un client : la fiche ne change pas.</p>
            <p className="tabular mt-1 text-right text-2xl font-extrabold">Total : {formatF(saleTotal)}</p>
          </div>
        )}

        {action === 'sortie' && (
          <div>
            <p className="mb-1 text-lg font-bold">Motif</p>
            <div className="flex flex-wrap gap-2">
              {REASONS[kind].map((r) => (
                <button key={r} onClick={() => setReason(r)} aria-pressed={reason === r}
                  className={`rounded-full border-2 px-3 py-2 text-base font-semibold ${reason === r ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>
                  {reason === r ? '✔ ' : ''}{r}
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-slate-700">L'argent de la caisse ne change pas. Seul le stock baisse.</p>
          </div>
        )}

        {action === 'initial' && (
          <label className="block text-lg font-bold">Prix d'achat d'un(e) {product.unit} (F, pas obligatoire)
            <input inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, ''))} className="tabular mt-1 w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-2xl font-normal" />
          </label>
        )}

        {error && <p className="rounded-xl bg-red-100 p-2 text-lg font-bold text-red-800" role="alert">⚠ {error}</p>}
        <div className="pb-6"><BigButton testId="save-move" onClick={save}>✔ ENREGISTRER</BigButton></div>
      </div>
    </Sheet>
  );
}
