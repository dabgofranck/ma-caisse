import { useDeferredValue, useMemo, useState } from 'react';
import { db, type Product } from '../lib/db';
import { firstDay, formatDayShort, monthOf, todayISO, type ISODate } from '../lib/dates';
import { formatF, formatSigned } from '../lib/money';
import { formatQty, parseQty, unitIsDecimal } from '../lib/qty';
import { byProduct, dailySales, replay, statsFor, stockLevel, type StockStats } from '../lib/stock';
import { TYPE_LABELS } from '../lib/types';
import type { Data } from '../lib/useData';
import type { Movement } from '../lib/calc';
import { ProductForm } from '../components/ProductForm';
import { StockBadge } from '../components/StockBadge';
import { StockMoveSheet, type StockAction } from '../components/StockMoveSheet';
import type { Notify } from '../components/Toast';
import { BigButton, Card, Confirm, Row, Screen, Sheet } from '../components/ui';

type Sort = 'nom' | 'bientot' | 'vendus';

export function ProductsScreen({ data, notify }: { data: Data; notify: Notify }) {
  const ledger = data.ledger!;
  const today = todayISO();
  const month = monthOf(today);
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim().toLowerCase());
  const [cat, setCat] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('nom');
  const [archived, setArchived] = useState(false);
  const [form, setForm] = useState<Product | 'new' | null>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);

  const grouped = useMemo(() => byProduct(data.movements), [data.movements]);
  const monthStats = useMemo(() => statsFor(data.products, grouped, { from: firstDay(month), to: today }), [data.products, grouped, month, today]);
  const active = data.products.filter((p) => !p.archived);
  const tracked = active.filter((p) => p.trackStock);
  const stockValue = data.products.filter((p) => p.trackStock).reduce((s, p) => s + (monthStats.get(p.id!)?.value ?? 0), 0);
  const toBuy = tracked.filter((p) => ['bientot', 'rupture'].includes(stockLevel(monthStats.get(p.id!)!.qty, p.threshold)));
  const toCheck = tracked.filter((p) => monthStats.get(p.id!)!.qty < 0);
  const margin = (p: Product) => { const s = monthStats.get(p.id!)!; return s.cogsKnown ? s.salesAmount - s.cogs : null; };
  const top = active.filter((p) => (margin(p) ?? 0) > 0).sort((a, b) => margin(b)! - margin(a)!).slice(0, 5);
  const slow = tracked.slice().sort((a, b) => monthStats.get(a.id!)!.sold - monthStats.get(b.id!)!.sold).slice(0, 5);
  const monthSales = data.movements.filter((m) => m.type === 'vente' && monthOf(m.date) === month && m.date >= ledger.startDate);
  const attached = monthSales.filter((m) => m.productId !== undefined).reduce((s, m) => s + m.amount, 0);
  const unattached = monthSales.filter((m) => m.productId === undefined).reduce((s, m) => s + m.amount, 0);

  const usedCats = data.categories.filter((c) => active.some((p) => p.category === c));
  let list = data.products.filter((p) => !!p.archived === archived && (!cat || p.category === cat) && (!q || p.name.toLowerCase().includes(q)));
  const rank = (p: Product) => { const s = monthStats.get(p.id!)!; if (!p.trackStock) return 9; return { verifier: 0, rupture: 1, bientot: 2, ok: 3 }[stockLevel(s.qty, p.threshold)]; };
  list = list.sort(sort === 'nom' ? (a, b) => a.name.localeCompare(b.name, 'fr')
    : sort === 'vendus' ? (a, b) => monthStats.get(b.id!)!.sold - monthStats.get(a.id!)!.sold
      : (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'fr'));

  const detailProduct = data.products.find((p) => p.id === detail);

  return (
    <Screen title="🍹 Mes produits">
      <Card className="space-y-2">
        <Row label="📦 Valeur du stock" value={formatF(stockValue)} strong testId="stock-value" />
        <p className="text-sm text-slate-700">Au prix d'achat moyen, produits suivis seulement.</p>
        {toCheck.length > 0 && <p className="rounded-xl bg-purple-100 p-2 text-base font-semibold" data-testid="to-check">❓ À vérifier : {toCheck.map((p) => p.name).join(', ')}. Tu as vendu plus que ce que tu as noté.</p>}
        <div data-testid="to-buy">
          <p className="text-lg font-bold">🛒 À racheter : {toBuy.length}</p>
          {toBuy.length > 0 && <ul className="ml-1 text-base">{toBuy.slice(0, 8).map((p) => <li key={p.id}>• {p.name} ({formatQty(monthStats.get(p.id!)!.qty, p.unit)})</li>)}</ul>}
          {toBuy.length > 8 && <button className="text-base underline" onClick={() => setSort('bientot')}>… et {toBuy.length - 8} autres : voir la liste triée</button>}
        </div>
      </Card>

      <Card className="text-base">
        <p className="font-bold">Ventes de ce mois : {formatF(attached + unattached)}</p>
        <p>• avec produits : {formatF(attached)}</p>
        <p data-testid="unattached">• <b>non rattachées à des produits</b> (montant total) : {formatF(unattached)}</p>
      </Card>

      {(top.length > 0 || slow.length > 0) && (
        <Card className="space-y-2 text-base">
          {top.length > 0 && <div><p className="font-bold">🏆 Rapportent le plus ce mois</p><ol>{top.map((p, i) => <li key={p.id}>{i + 1}. {p.name} : {formatSigned(margin(p)!)}</li>)}</ol></div>}
          {slow.length > 0 && <div><p className="font-bold">🐢 Bougent le moins ce mois</p><ol>{slow.map((p, i) => <li key={p.id}>{i + 1}. {p.name} : vendu : {formatQty(monthStats.get(p.id!)!.sold, p.unit)}</li>)}</ol></div>}
        </Card>
      )}

      <div className="grid grid-cols-2 gap-2">
        <BigButton testId="new-product" onClick={() => { setArchived(false); setForm('new'); }}>+ Nouveau produit</BigButton>
        <BigButton testId="count-stock" className="bg-slate-800 text-white" onClick={() => setCounting(true)}>🧮 Compter le stock</BigButton>
      </div>

      <div className="space-y-2">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="🔍 Chercher un produit" data-testid="product-search"
          className="w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-lg" />
        <div className="flex gap-2 overflow-x-auto pb-1">
          {[null, ...usedCats].map((c) => (
            <button key={c ?? 'tous'} onClick={() => setCat(c)} aria-pressed={cat === c}
              className={`shrink-0 rounded-full border-2 px-3 py-2 text-base font-semibold ${cat === c ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>
              {c ?? 'Tous'}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Trier">
          {([['nom', 'A → Z'], ['bientot', '⚠ Bientôt fini'], ['vendus', '🔥 Plus vendus']] as [Sort, string][]).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={sort === k} onClick={() => setSort(k)}
              className={`rounded-xl border-2 py-2 text-sm font-bold ${sort === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>{l}</button>
          ))}
        </div>
      </div>

      <ul className="space-y-2" data-testid="product-list">
        {list.map((p) => {
          const s = monthStats.get(p.id!)!;
          return (
            <li key={p.id}>
              <button onClick={() => setDetail(p.id!)} className="flex w-full items-center gap-3 rounded-2xl border-2 border-slate-200 p-2 text-left" data-testid="product-card">
                {p.photo ? <img src={p.photo} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                  : <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-3xl" aria-hidden>{/oisson/.test(p.category) && !/Poisson/.test(p.category) ? '🥤' : /Poisson/.test(p.category) ? '🐟' : '🍲'}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-bold leading-tight">{p.name}</span>
                  <span className="block text-base">{formatF(p.price)} / {p.unit}</span>
                  {p.trackStock ? <StockBadge qty={s.qty} unit={p.unit} threshold={p.threshold} /> : <span className="text-sm text-slate-600">Stock non suivi</span>}
                  <span className="block text-sm">Vendu ce mois : {formatQty(s.sold, p.unit)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {list.length === 0 && <p className="text-center text-base text-slate-600">Aucun produit.</p>}
      <button className="w-full py-2 text-base underline" onClick={() => setArchived(!archived)}>{archived ? '← Revenir aux produits' : '🗄️ Voir les produits archivés'}</button>

      {form && <ProductForm product={form === 'new' ? undefined : form} unitLocked={form !== 'new' && (grouped.get(form.id!)?.length ?? 0) > 0} categories={data.categories} units={data.units} startDate={ledger.startDate} notify={notify} onClose={() => setForm(null)} />}
      {detailProduct && !form && <ProductDetail data={data} product={detailProduct} list={grouped.get(detailProduct.id!) ?? []} notify={notify} onEdit={() => setForm(detailProduct)} onClose={() => setDetail(null)} />}
      {counting && <StockCountSheet data={data} stats={monthStats} notify={notify} onClose={() => setCounting(false)} />}
    </Screen>
  );
}

type PeriodKey = 'jour' | 'mois' | 'tout';

function ProductDetail({ data, product: p, list, notify, onEdit, onClose }: { data: Data; product: Product; list: Movement[]; notify: Notify; onEdit: () => void; onClose: () => void }) {
  const ledger = data.ledger!;
  const today = todayISO();
  const [period, setPeriod] = useState<PeriodKey>('mois');
  const [action, setAction] = useState<{ a: StockAction; editing?: Movement } | null>(null);
  const [del, setDel] = useState<Movement | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const from = period === 'jour' ? today : period === 'mois' ? firstDay(monthOf(today)) : undefined;
  const s = replay(p, list, (m) => m.date <= today, (m) => !from || m.date >= from);
  const marginUnit = s.avgCost !== null ? p.price - s.avgCost : null;
  const sales = dailySales(list, monthOf(today));
  const maxSale = Math.max(1, ...sales);
  const history = [...list].reverse();

  const actionFor = (m: Movement): StockAction | null => (m.type === 'achat' ? 'achat' : m.type === 'vente' ? 'vente' : m.type === 'perte' || m.type === 'conso' ? 'sortie' : m.type === 'initial' ? 'initial' : null);

  return (
    <Sheet title={p.name} onClose={onClose}>
      <div className="space-y-3 pb-6">
        <div className="flex items-center gap-3">
          {p.photo && <img src={p.photo} alt="" className="h-20 w-20 rounded-xl object-cover" />}
          <div className="text-base">
            <p>{p.category} · vendu au/à la {p.unit}</p>
            {p.trackStock ? <StockBadge qty={s.qty} unit={p.unit} threshold={p.threshold} /> : <p className="text-slate-600">Stock non suivi</p>}
          </div>
        </div>
        {s.qty < 0 && p.trackStock && <p className="rounded-xl bg-purple-100 p-2 text-lg font-bold" data-testid="verifier">❓ À vérifier : tu as vendu plus que ce que tu as noté. Un achat a peut-être été oublié.</p>}

        <div className="grid grid-cols-3 gap-2">
          <button data-testid="act-achat" onClick={() => setAction({ a: 'achat' })} className="rounded-2xl bg-amber-300 p-2 text-base font-extrabold text-slate-950"><span className="block text-3xl">📦</span>J'ai acheté</button>
          <button data-testid="act-vente" onClick={() => setAction({ a: 'vente' })} className="rounded-2xl bg-green-800 p-2 text-base font-extrabold text-white"><span className="block text-3xl">💰</span>J'ai vendu</button>
          <button data-testid="act-sortie" onClick={() => setAction({ a: 'sortie' })} className="rounded-2xl bg-red-700 p-2 text-base font-extrabold text-white"><span className="block text-3xl">💔</span>Perte ou casse</button>
        </div>

        <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Période">
          {([['jour', "Aujourd'hui"], ['mois', 'Ce mois'], ['tout', 'Depuis le début']] as [PeriodKey, string][]).map(([k, l]) => (
            <button key={k} role="radio" aria-checked={period === k} onClick={() => setPeriod(k)}
              className={`rounded-xl border-2 py-2 text-sm font-bold ${period === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}>{l}</button>
          ))}
        </div>

        <Card>
          <Row label="📦 Acheté" value={formatQty(s.bought, p.unit)} testId="d-bought" />
          <Row label="💰 Vendu" value={formatQty(s.sold, p.unit)} testId="d-sold" />
          <Row label="💔 Perdu / cassé" value={formatQty(s.lost, p.unit)} testId="d-lost" />
          {s.conso !== 0 && <Row label="🎁 Consommé / offert" value={formatQty(s.conso, p.unit)} />}
          {s.corrected !== 0 && <Row label="🧮 Corrections" value={formatQty(s.corrected, p.unit)} />}
          {p.trackStock && <Row label="Reste aujourd'hui" value={formatQty(s.qty, p.unit)} strong testId="d-qty" />}
          {p.trackStock && <Row label="Valeur du stock" value={formatF(s.value)} testId="d-value" />}
        </Card>
        <Card>
          <Row label="Prix d'achat moyen" value={s.avgCost === null ? 'inconnu' : `${formatF(Math.round(s.avgCost))} / ${p.unit}`} testId="d-cost" />
          <Row label="Prix de vente" value={`${formatF(p.price)} / ${p.unit}`} />
          <Row label="Marge par unité" value={marginUnit === null ? 'Marge inconnue' : formatSigned(Math.round(marginUnit))} />
          <Row label="Ventes (période)" value={formatF(s.salesAmount)} testId="d-sales" />
          <Row label="Marge (période)" value={s.cogsKnown ? formatSigned(s.salesAmount - s.cogs) : 'Marge inconnue'} strong testId="d-margin" />
          {s.lostValue > 0 && <Row label="Valeur perdue" value={formatF(s.lostValue)} testId="d-lostvalue" />}
          <p className="mt-1 text-sm text-slate-700">Prix d'achat moyen : à chaque achat, on mélange l'ancien stock et le nouveau selon leurs quantités. La marge = ventes − coût moyen des unités vendues.</p>
        </Card>

        <Card>
          <p className="mb-1 font-bold">Ventes de ce mois, jour par jour</p>
          <svg viewBox={`0 0 ${sales.length * 10} 60`} className="h-20 w-full" role="img" aria-label="Ventes par jour">
            {sales.map((v, i) => <rect key={i} x={i * 10 + 1} width="8" y={58 - (v / maxSale) * 56} height={Math.max((v / maxSale) * 56, v ? 2 : 0.5)} fill="#166534" />)}
          </svg>
        </Card>

        <Card>
          <h3 className="mb-2 text-lg font-bold">Historique</h3>
          {history.length === 0 && <p className="text-base text-slate-600">Rien pour l'instant.</p>}
          <ul className="divide-y-2 divide-slate-100" data-testid="history">
            {history.map((m) => {
              const a = actionFor(m);
              return (
                <li key={m.id} className="py-2" data-testid="history-line" data-type={m.type}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block text-sm text-slate-600">{formatDayShort(m.date)}</span>
                      <b>{TYPE_LABELS[m.type].icon} {TYPE_LABELS[m.type].label}</b>
                      {m.reason && <span className="block text-sm">{m.reason}</span>}
                      {m.supplier && <span className="block text-sm">Fournisseur : {m.supplier}</span>}
                    </span>
                    <span className="tabular shrink-0 text-right">
                      <b className="block">{m.type === 'correction' && (m.qty ?? 0) > 0 ? '+' : ''}{formatQty(m.qty ?? 0, p.unit)}</b>
                      {m.purchaseUnit && m.purchaseUnit !== p.unit && <span className="block text-sm">({formatQty(m.purchaseQty ?? 0, m.purchaseUnit)})</span>}
                      {m.amount > 0 && <span className="block text-sm">{formatF(m.amount)}</span>}
                    </span>
                  </div>
                  <div className="mt-1 flex gap-2">
                    {a && <button onClick={() => setAction({ a, editing: m })} className="rounded-lg bg-slate-100 px-3 py-1 text-base font-semibold">✏️ Corriger</button>}
                    <button onClick={() => setDel(m)} className="rounded-lg bg-slate-100 px-3 py-1 text-base font-semibold">🗑️ Supprimer</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        {(p.priceHistory?.length ?? 0) > 1 && (
          <Card className="text-base">
            <h3 className="mb-1 font-bold">Historique des prix</h3>
            <ul>{[...p.priceHistory!].reverse().map((h, i) => <li key={i}>{formatDayShort(h.date)} : vente {formatF(h.price)}{h.costPrice ? `, achat ${formatF(h.costPrice)}` : ''}</li>)}</ul>
          </Card>
        )}

        <BigButton className="bg-slate-200 text-slate-900" onClick={onEdit} testId="edit-product">✏️ Modifier la fiche</BigButton>
        {p.trackStock && <button className="w-full py-2 text-base underline" onClick={() => setAction({ a: 'initial' })}>🏁 Noter un stock de départ</button>}
        <BigButton className="bg-slate-200 text-slate-900" onClick={() => setConfirmArchive(true)} testId="archive-product">{p.archived ? '♻️ Remettre dans la liste' : list.length ? '🗄️ Archiver (garder l’historique)' : '🗑️ Supprimer ce produit'}</BigButton>
      </div>

      {action && <StockMoveSheet product={p} action={action.a} editing={action.editing} date={today} minDate={ledger.startDate} units={data.units} notify={notify} onClose={() => setAction(null)} />}
      {del && (
        <Confirm danger message={<>Supprimer cette ligne ?<br /><b>{TYPE_LABELS[del.type].label} · {formatQty(del.qty ?? 0, p.unit)}</b>{del.amount > 0 && <><br />La caisse sera recalculée.</>}</>}
          confirmLabel="🗑️ Oui, supprimer" onCancel={() => setDel(null)}
          onConfirm={async () => { const m = del; setDel(null); await db.movements.delete(m.id!); notify('Ligne supprimée', () => db.movements.put(m)); }} />
      )}
      {confirmArchive && (
        <Confirm message={p.archived ? 'Remettre ce produit dans la liste ?' : list.length ? 'Archiver ce produit ? Il disparaît des listes, son historique reste.' : 'Supprimer ce produit ? (il n’a encore ni vente ni achat)'}
          confirmLabel="✔ Oui" danger={!p.archived && !list.length} onCancel={() => setConfirmArchive(false)}
          onConfirm={async () => {
            setConfirmArchive(false);
            if (p.archived) { await db.products.put({ ...p, archived: false }); notify('Produit remis dans la liste'); return; }
            // Jamais de suppression définitive si le produit a des mouvements.
            if ((await db.movements.where('productId').equals(p.id!).count()) > 0) {
              await db.products.put({ ...p, archived: true });
              notify('Produit archivé', () => db.products.put(p));
            } else {
              await db.products.delete(p.id!);
              notify('Produit supprimé', () => db.products.put(p));
            }
            onClose();
          }} />
      )}
    </Sheet>
  );
}

function StockCountSheet({ data, stats, notify, onClose }: { data: Data; stats: Map<number, StockStats>; notify: Notify; onClose: () => void }) {
  const today: ISODate = todayISO();
  const products = data.products.filter((p) => p.trackStock && !p.archived).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const [counted, setCounted] = useState<Record<number, string>>({});
  const [confirm, setConfirm] = useState(false);
  const gaps = products.flatMap((p) => {
    const raw = counted[p.id!];
    if (raw === undefined || raw === '') return [];
    const c = parseQty(raw, unitIsDecimal(data.units, p.unit));
    if (c === null) return [];
    const expected = stats.get(p.id!)!.qty;
    const gap = Math.round((c - expected) * 1000) / 1000;
    return gap === 0 ? [] : [{ p, c, expected, gap }];
  });
  return (
    <Sheet title="🧮 Compter le stock" onClose={onClose}>
      <p className="mb-3 text-base">Écris ce que tu comptes vraiment. Laisse vide ce que tu n'as pas compté.</p>
      <ul className="space-y-2">
        {products.map((p) => {
          const expected = stats.get(p.id!)!.qty;
          const raw = counted[p.id!] ?? '';
          const c = raw === '' ? null : parseQty(raw, unitIsDecimal(data.units, p.unit));
          const gap = c === null ? null : Math.round((c - expected) * 1000) / 1000;
          return (
            <li key={p.id} className="rounded-xl border-2 border-slate-200 p-2" data-testid="count-line">
              <p className="text-lg font-bold">{p.name}</p>
              <div className="flex items-center gap-2">
                <span className="flex-1 text-base">Attendu : <b>{formatQty(expected, p.unit)}</b></span>
                <input inputMode={unitIsDecimal(data.units, p.unit) ? 'decimal' : 'numeric'} aria-label={`Compté pour ${p.name}`} value={raw}
                  onChange={(e) => setCounted({ ...counted, [p.id!]: e.target.value })}
                  className="tabular w-24 rounded-xl border-2 border-slate-400 px-2 py-2 text-center text-2xl" />
              </div>
              {raw !== '' && c === null && <p className="text-base font-bold text-red-800">Nombre invalide</p>}
              {gap !== null && <p className={`text-base font-bold ${gap === 0 ? 'text-green-800' : 'text-red-800'}`} data-testid="count-gap-line">{gap === 0 ? '✔ Le compte est bon' : `✖ Écart : ${gap > 0 ? '+' : ''}${formatQty(gap, p.unit)}`}</p>}
            </li>
          );
        })}
      </ul>
      {products.length === 0 && <p className="text-base">Aucun produit avec suivi du stock.</p>}
      <div className="mt-4 pb-6">
        <BigButton testId="save-count-stock" disabled={gaps.length === 0} onClick={() => setConfirm(true)}>✔ Enregistrer {gaps.length} correction{gaps.length > 1 ? 's' : ''}</BigButton>
      </div>
      {confirm && (
        <Confirm message={<>Enregistrer ces corrections ? Elles restent visibles dans l'historique.<ul className="mt-2">{gaps.map((g) => <li key={g.p.id}>• {g.p.name} : {g.gap > 0 ? '+' : ''}{formatQty(g.gap, g.p.unit)}</li>)}</ul></>}
          confirmLabel="✔ Oui, enregistrer" onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            const now = Date.now();
            const ids = (await db.movements.bulkAdd(gaps.map((g, i) => ({
              date: today, type: 'correction' as const, productId: g.p.id, label: g.p.name, qty: g.gap, amount: 0, createdAt: now + i,
              reason: `Comptage : ${formatQty(g.c, g.p.unit)} comptés, ${formatQty(g.expected, g.p.unit)} attendus`,
            })), { allKeys: true })) as number[];
            notify(`${ids.length} correction(s) enregistrée(s)`, () => db.movements.bulkDelete(ids));
            onClose();
          }} />
      )}
    </Sheet>
  );
}
