import { useState } from 'react';
import { db, META_CATEGORIES, META_UNITS, setMeta, type Product } from '../lib/db';
import { todayISO, type ISODate } from '../lib/dates';
import { parseAmount } from '../lib/money';
import { parseQty, unitIsDecimal, type Unit } from '../lib/qty';
import { shrinkPhoto } from '../lib/photo';
import type { Notify } from './Toast';
import { BigButton, Sheet } from './ui';

function Chips({ list, value, onChange, testId }: { list: string[]; value: string; onChange: (v: string) => void; testId?: string }) {
  return (
    <div className="flex flex-wrap gap-2" data-testid={testId}>
      {list.map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)} aria-pressed={value === c}
          className={`rounded-full border-2 px-3 py-2 text-base font-semibold ${value === c ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>
          {value === c ? '✔ ' : ''}{c}
        </button>
      ))}
    </div>
  );
}

/** Création rapide (nom, prix, unité) ; le reste est facultatif sous « Plus de détails ». */
export function ProductForm({ product, unitLocked, categories, units, startDate, notify, onClose }: {
  product?: Product; unitLocked?: boolean; categories: string[]; units: Unit[]; startDate: ISODate; notify: Notify; onClose: () => void;
}) {
  const p = product;
  const [name, setName] = useState(p && !p.example ? p.name : '');
  const [price, setPrice] = useState(p && !p.example ? String(p.price) : '');
  const [unit, setUnit] = useState(p?.unit ?? 'bouteille');
  const [more, setMore] = useState(!!p && !p.example);
  const [category, setCategory] = useState(p?.category ?? categories[0]);
  const [newCat, setNewCat] = useState('');
  const [newUnit, setNewUnit] = useState('');
  const [costPrice, setCostPrice] = useState(p?.costPrice ? String(p.costPrice) : '');
  const [purchaseUnit, setPurchaseUnit] = useState(p?.purchaseUnit ?? '');
  const [conversion, setConversion] = useState(p?.conversion ? String(p.conversion) : '');
  const [threshold, setThreshold] = useState(p?.threshold !== undefined ? String(p.threshold).replace('.', ',') : '');
  const [photo, setPhoto] = useState(p?.photo);
  const [track, setTrack] = useState(p?.trackStock ?? true);
  const [initQty, setInitQty] = useState('');
  const [err, setErr] = useState('');
  const decimal = unitIsDecimal(units, unit);

  async function save() {
    setErr('');
    const pr = parseAmount(price);
    if (!name.trim()) return setErr('Écris le nom du produit.');
    if (!pr) return setErr('Écris le prix de vente.');
    const conv = purchaseUnit && purchaseUnit !== unit ? Number(conversion) : undefined;
    if (purchaseUnit && purchaseUnit !== unit && !(conv! > 0)) return setErr(`Combien de ${unit} dans 1 ${purchaseUnit} ?`);
    const th = threshold ? parseQty(threshold, decimal) : undefined;
    if (threshold && th === null) return setErr("Le seuil d'alerte n'est pas un nombre valable.");
    const init = initQty ? parseQty(initQty, decimal) : undefined;
    if (initQty && init === null) return setErr(decimal ? 'Quantité en stock invalide.' : 'Quantité en stock : nombre entier.');
    const cost = costPrice ? parseAmount(costPrice) ?? undefined : undefined;
    const history = [...(p?.priceHistory ?? [])];
    const last = history[history.length - 1];
    if (!last || last.price !== pr || last.costPrice !== cost) history.push({ date: todayISO(), price: pr, costPrice: cost });
    const next: Product = {
      ...p, name: name.trim(), price: pr, unit, category, costPrice: cost,
      purchaseUnit: conv ? purchaseUnit : undefined, conversion: conv, threshold: th ?? undefined,
      photo, trackStock: track, example: false, priceHistory: history,
    };
    const id = p?.id ? (await db.products.put(next), p.id) : await db.products.add(next);
    if (!p?.id && track && init) {
      const unitCost = cost ? cost / (conv ?? 1) : undefined;
      const d = todayISO() < startDate ? startDate : todayISO();
      await db.movements.add({ date: d, type: 'initial', productId: id, label: next.name, qty: init, amount: 0, unitCost, createdAt: Date.now() });
    }
    notify('Produit enregistré ✔');
    onClose();
  }

  const addCategory = async () => {
    const c = newCat.trim();
    if (!c) return;
    if (!categories.includes(c)) await setMeta(META_CATEGORIES, [...categories, c]);
    setCategory(c);
    setNewCat('');
  };
  const addUnit = async () => {
    const u = newUnit.trim();
    if (!u) return;
    if (!units.some((x) => x.name === u)) await setMeta(META_UNITS, [...units, { name: u, decimal: false }]);
    if (!unitLocked) setUnit(u);
    setNewUnit('');
  };

  return (
    <Sheet title={p?.id ? 'Modifier le produit' : 'Nouveau produit'} onClose={onClose}>
      <div className="space-y-4 pb-6">
        {p?.example && <p className="rounded-xl bg-amber-100 p-2">Produit d'exemple : « {p.name} ». Remplace-le par un vrai produit.</p>}
        <label className="block text-lg font-bold">1. Nom
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. le nom écrit sur la bouteille" data-testid="product-name"
            className="mt-1 w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-lg font-normal" />
        </label>
        <label className="block text-lg font-bold">2. Prix de vente (F)
          <input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} data-testid="product-price"
            className="tabular mt-1 w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-2xl font-normal" />
        </label>
        <div>
          <p className="mb-1 text-lg font-bold">3. Vendu à l'unité de :</p>
          {unitLocked
            ? <p className="text-base" data-testid="unit-locked"><b>{unit}</b> : le stock est déjà compté dans cette unité, elle ne peut plus changer.</p>
            : <Chips list={units.map((u) => u.name)} value={unit} onChange={setUnit} testId="product-unit" />}
        </div>

        {!p?.id && (
          <div>
            <p className="mb-1 text-lg font-bold">Combien en as-tu maintenant ? (pas obligatoire)</p>
            <input inputMode={decimal ? 'decimal' : 'numeric'} value={initQty} onChange={(e) => setInitQty(e.target.value)} data-testid="product-init"
              placeholder={`nombre de ${unit}`} className="tabular w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-2xl" />
          </div>
        )}

        <button type="button" onClick={() => setMore(!more)} className="w-full rounded-xl border-2 border-dashed border-slate-400 py-3 text-lg font-semibold" data-testid="product-more">
          {more ? '▲ Moins de détails' : '▼ Plus de détails (catégorie, prix d’achat, casier, alerte, photo)'}
        </button>

        {more && (
          <div className="space-y-4">
            <div>
              <p className="mb-1 text-lg font-bold">Catégorie</p>
              <Chips list={categories} value={category} onChange={setCategory} testId="product-category" />
              <div className="mt-2 flex gap-2">
                <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Nouvelle catégorie" className="min-w-0 flex-1 rounded-xl border-2 border-slate-300 px-3 py-2 text-base" />
                <button type="button" onClick={addCategory} className="rounded-xl bg-slate-200 px-3 font-bold">+ Ajouter</button>
              </div>
            </div>
            <div>
              <div className="flex gap-2">
                <input value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="Nouvelle unité" className="min-w-0 flex-1 rounded-xl border-2 border-slate-300 px-3 py-2 text-base" />
                <button type="button" onClick={addUnit} className="rounded-xl bg-slate-200 px-3 font-bold">+ Unité</button>
              </div>
            </div>
            <div>
              <p className="mb-1 text-lg font-bold">Tu l'achètes comment ?</p>
              <Chips list={['comme je vends', ...units.map((u) => u.name).filter((u) => u !== unit)]} value={purchaseUnit || 'comme je vends'}
                onChange={(v) => setPurchaseUnit(v === 'comme je vends' ? '' : v)} testId="product-purchase-unit" />
              {purchaseUnit && purchaseUnit !== unit && (
                <label className="mt-2 flex items-center gap-2 text-lg">1 {purchaseUnit} =
                  <input inputMode="numeric" value={conversion} onChange={(e) => setConversion(e.target.value.replace(/\D/g, ''))} data-testid="product-conversion"
                    className="tabular w-20 rounded-xl border-2 border-slate-300 px-2 py-2 text-center text-xl" /> {unit}
                </label>
              )}
            </div>
            <label className="block text-lg font-bold">Prix d'achat d'un(e) {purchaseUnit || unit} (F)
              <input inputMode="numeric" value={costPrice} onChange={(e) => setCostPrice(e.target.value.replace(/\D/g, ''))} data-testid="product-cost"
                className="tabular mt-1 w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-2xl font-normal" />
            </label>
            <label className="flex items-center gap-3 rounded-xl border-2 border-slate-300 p-3 text-lg font-bold">
              <input type="checkbox" checked={track} onChange={(e) => setTrack(e.target.checked)} className="h-7 w-7" data-testid="product-track" />
              Suivre le stock de ce produit
            </label>
            {!track && <p className="text-sm text-slate-700">Pour un plat cuisiné sur place, par exemple : pas de stock.</p>}
            {track && (
              <label className="block text-lg font-bold">Prévenir quand il en reste moins de :
                <input inputMode={decimal ? 'decimal' : 'numeric'} value={threshold} onChange={(e) => setThreshold(e.target.value)} data-testid="product-threshold"
                  className="tabular mt-1 w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-2xl font-normal" placeholder={unit} />
              </label>
            )}
            <div>
              <p className="mb-1 text-lg font-bold">Photo (pas obligatoire)</p>
              {photo && <img src={photo} alt="" className="mb-2 h-24 w-24 rounded-xl object-cover" />}
              <div className="flex gap-2">
                <label className="flex-1 cursor-pointer rounded-xl bg-slate-200 py-3 text-center text-lg font-bold">📷 {photo ? 'Changer' : 'Ajouter'}
                  <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setPhoto(await shrinkPhoto(f)); }} />
                </label>
                {photo && <button type="button" onClick={() => setPhoto(undefined)} className="rounded-xl bg-slate-200 px-3 text-lg font-bold">Enlever</button>}
              </div>
            </div>
          </div>
        )}

        {err && <p className="rounded-xl bg-red-100 p-2 text-lg font-bold text-red-800" role="alert">⚠ {err}</p>}
        <BigButton testId="save-product" onClick={save}>✔ ENREGISTRER</BigButton>
      </div>
    </Sheet>
  );
}
