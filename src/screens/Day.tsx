import { useRef, useState } from 'react';
import { cashGap, daySummary, isRavitaillement, type CashType, type Movement } from '../lib/calc';
import { db } from '../lib/db';
import { addDays, daysBetween, formatDayLong, todayISO, type ISODate } from '../lib/dates';
import { formatF, formatSigned } from '../lib/money';
import { ENTRY_TYPES, TYPE_LABELS, TYPES } from '../lib/types';
import { formatNumber, formatQty } from '../lib/qty';
import { StockMoveSheet, type StockAction } from '../components/StockMoveSheet';
import type { Data } from '../lib/useData';
import { EntrySheet } from '../components/EntrySheet';
import { Keypad } from '../components/Keypad';
import type { Notify } from '../components/Toast';
import { BigButton, Card, Confirm, NavArrow, Result, Row, Screen, Sheet } from '../components/ui';

export function DayScreen({ data, date, setDate, notify, onBackup }: { data: Data; date: ISODate; setDate: (d: ISODate) => void; notify: Notify; onBackup: () => void }) {
  const ledger = data.ledger!;
  const today = todayISO();
  const [entry, setEntry] = useState<{ type: CashType; editing?: Movement } | null>(null);
  const [stockEdit, setStockEdit] = useState<{ m: Movement; a: StockAction } | null>(null);
  const productOf = (m: Movement) => data.products.find((p) => p.id === m.productId);
  const edit = (m: Movement) => {
    const a: StockAction | null = m.type === 'perte' || m.type === 'conso' ? 'sortie' : m.type === 'initial' ? 'initial' : m.type === 'achat' && productOf(m) ? 'achat' : null;
    if (a && productOf(m)) setStockEdit({ m, a });
    else if (m.type !== 'correction') setEntry({ type: m.type as CashType, editing: m });
  };
  const [toDelete, setToDelete] = useState<Movement | null>(null);
  const [counting, setCounting] = useState(false);
  const dateInput = useRef<HTMLInputElement>(null);

  const s = daySummary(data.movements, ledger, date);
  const lines = data.movements.filter((m) => m.date === date).sort((a, b) => a.createdAt - b.createdAt);
  const closed = data.closedDays.has(date);
  const count = [...data.cashCounts].reverse().find((c) => c.date === date);
  const ravitaillement = isRavitaillement(s);
  const needBackup = data.movements.length > 0 && (!data.lastBackupAt || Date.now() - data.lastBackupAt > 7 * 86_400_000);
  const backupDays = data.lastBackupAt ? Math.floor((Date.now() - data.lastBackupAt) / 86_400_000) : null;

  const title = date === today ? "Aujourd'hui" : date === addDays(today, -1) ? 'Hier' : 'Jour passé';

  return (
    <Screen
      title={
        <button className="relative w-full leading-tight" onClick={() => dateInput.current?.showPicker?.()} data-testid="day-title">
          <span className="block text-base font-normal">{title} 📅</span>
          <span className="block">{formatDayLong(date)}</span>
          <input ref={dateInput} type="date" aria-label="Choisir un jour" data-testid="date-input" min={ledger.startDate} max={today} value={date}
            onChange={(e) => e.target.value && e.target.value >= ledger.startDate && e.target.value <= today && setDate(e.target.value)}
            className="absolute inset-0 opacity-0" />
        </button>
      }
      left={<NavArrow dir="prev" label="Jour d'avant" disabled={date <= ledger.startDate} onClick={() => setDate(addDays(date, -1))} />}
      right={<NavArrow dir="next" label="Jour d'après" disabled={date >= today} onClick={() => setDate(addDays(date, 1))} />}
    >
      {needBackup && (
        <button onClick={onBackup} data-testid="backup-reminder" className="w-full rounded-2xl border-4 border-amber-500 bg-amber-100 p-3 text-left text-lg font-bold">
          ⚠ {backupDays === null ? 'Tu n’as jamais sauvegardé ton carnet.' : `Pas de sauvegarde depuis ${backupDays} jours.`}
          <span className="mt-1 block text-base font-semibold underline">💾 Appuie ici pour sauvegarder</span>
        </button>
      )}

      {date !== today && (
        <button onClick={() => setDate(today)} className="w-full rounded-xl bg-slate-100 py-2 text-base font-semibold">↩ Revenir à aujourd'hui</button>
      )}

      <div className="grid grid-cols-2 gap-3">
        {ENTRY_TYPES.map((t) => (
          <button key={t} data-testid={`add-${t}`} onClick={() => setEntry({ type: t })}
            className={`flex min-h-32 flex-col items-center justify-center rounded-2xl p-2 text-center shadow active:scale-95 ${TYPES[t].btn}`}>
            <span className="text-4xl" aria-hidden>{TYPES[t].icon}</span>
            <span className="text-xl font-extrabold uppercase">{TYPES[t].label}</span>
            <span className="text-sm leading-tight">{TYPES[t].hint}</span>
          </button>
        ))}
      </div>

      {closed && (
        <Card className="border-slate-500 bg-slate-100">
          <p className="text-lg font-bold">🚫 Jour fermé (pas de vente)</p>
          <button className="mt-2 text-base font-semibold underline" onClick={async () => { await db.closedDays.delete(date); notify('Le jour est rouvert'); }}>Rouvrir ce jour</button>
        </Card>
      )}

      <Card>
        <Row label="💰 Vendu" value={formatF(s.ventes)} testId="day-ventes" />
        <Row label="📦 Acheté" value={formatF(s.achats)} testId="day-achats" />
        {s.charges > 0 && <Row label="🔥 Charges" value={formatF(s.charges)} testId="day-charges" />}
        <div className="my-1 border-t-2 border-slate-200" />
        <div className="flex flex-wrap items-baseline justify-between gap-2 py-1">
          <span className="text-lg font-bold">Bénéfice du jour</span>
          <Result value={s.resultat} positive="gagné" negative="en moins" testId="day-resultat" />
        </div>
        {ravitaillement && (
          <p className="rounded-xl bg-amber-100 p-2 text-base font-semibold" data-testid="ravitaillement">
            📦 Jour de ravitaillement : tu as acheté de la marchandise. Ce n'est pas une perte, elle sera vendue les jours suivants.
          </p>
        )}
        {s.maison > 0 && <Row label="🏠 Pris pour la maison" value={formatF(s.maison)} testId="day-maison" />}
        <div className="my-1 border-t-2 border-slate-200" />
        <Row label="Caisse ce matin" value={formatF(s.cashStart)} />
        <Row label="💵 Dans la caisse ce soir" value={formatF(s.cashEnd)} strong testId="day-caisse" />
      </Card>

      <Card>
        {count ? (
          <CountResult counted={count.amount} expected={s.cashEnd} />
        ) : (
          <p className="mb-2 text-base">Compte l'argent de la caisse le soir, après avoir tout noté.</p>
        )}
        <BigButton onClick={() => setCounting(true)} testId="count-cash" className="bg-slate-800 text-white">🧮 {count ? 'Recompter' : 'Compter ma caisse'}</BigButton>
      </Card>

      <Card>
        <h2 className="mb-2 text-lg font-bold">Lignes du jour ({lines.length})</h2>
        {lines.length === 0 && <p className="text-base text-slate-600">Rien n'est noté ce jour-là.</p>}
        <ul className="divide-y-2 divide-slate-100">
          {lines.map((m) => (
            <li key={m.id} className="py-2" data-testid="line">
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 text-lg">
                  {TYPE_LABELS[m.type].icon} <b>{TYPE_LABELS[m.type].label}</b>
                  {m.label && <span className="text-slate-700"> · {m.label}</span>}
                  {m.qty !== undefined && m.unitPrice !== undefined && <span className="block text-sm text-slate-600">{productOf(m) ? formatQty(m.qty, productOf(m)!.unit) : formatNumber(m.qty)} × {formatF(m.unitPrice)}</span>}
                  {m.qty !== undefined && m.unitPrice === undefined && <span className="block text-sm text-slate-600">{productOf(m) ? formatQty(m.qty, productOf(m)!.unit) : formatNumber(m.qty)}{m.reason ? ` · ${m.reason}` : ''}</span>}
                </span>
                <span className="tabular shrink-0 text-lg font-bold">{['perte', 'conso', 'correction', 'initial'].includes(m.type) ? <span className="text-sm font-semibold">stock seul</span> : formatF(m.amount)}</span>
              </div>
              <div className="mt-1 flex gap-2">
                {m.type !== 'correction' && <button onClick={() => edit(m)} className="rounded-lg bg-slate-100 px-3 py-2 text-base font-semibold">✏️ Modifier</button>}
                <button onClick={() => setToDelete(m)} data-testid="delete-line" className="rounded-lg bg-slate-100 px-3 py-2 text-base font-semibold">🗑️ Supprimer</button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {!closed && lines.length === 0 && (
        <button className="w-full rounded-xl border-2 border-slate-300 py-3 text-base font-semibold" data-testid="mark-closed"
          onClick={async () => { await db.closedDays.put({ date }); notify('Jour marqué fermé', () => db.closedDays.delete(date)); }}>
          🚫 Marquer ce jour fermé (pas de vente)
        </button>
      )}

      {entry && <EntrySheet type={entry.type} editing={entry.editing} date={date} products={data.products} units={data.units} notify={notify} onClose={() => setEntry(null)} />}
      {stockEdit && <StockMoveSheet product={productOf(stockEdit.m)!} action={stockEdit.a} editing={stockEdit.m} date={date} minDate={ledger.startDate} units={data.units} notify={notify} onClose={() => setStockEdit(null)} />}
      {counting && <CountSheet date={date} expected={s.cashEnd} notify={notify} onClose={() => setCounting(false)} />}
      {toDelete && (
        <Confirm danger message={<>Supprimer cette ligne ?<br /><b>{TYPE_LABELS[toDelete.type].icon} {TYPE_LABELS[toDelete.type].label} · {formatF(toDelete.amount)}</b></>}
          confirmLabel="🗑️ Oui, supprimer" onCancel={() => setToDelete(null)}
          onConfirm={async () => {
            const m = toDelete;
            setToDelete(null);
            await db.movements.delete(m.id!);
            notify('Ligne supprimée', () => db.movements.put(m));
          }} />
      )}
    </Screen>
  );
}

function CountResult({ counted, expected }: { counted: number; expected: number }) {
  const gap = cashGap(counted, expected);
  return (
    <div className="mb-2 space-y-1 text-base" data-testid="count-result">
      <Row label="Argent compté" value={formatF(counted)} />
      <Row label="Argent calculé" value={formatF(expected)} />
      <p className={`rounded-xl p-2 text-lg font-bold ${gap === 0 ? 'bg-green-100 text-green-900' : 'bg-red-100 text-red-800'}`} data-testid="count-gap">
        {gap === 0 ? '✔ Le compte est bon.' : gap < 0 ? `✖ Il manque ${formatF(-gap)} (écart ${formatSigned(gap)}).` : `✖ Il y a ${formatF(gap)} en trop (écart ${formatSigned(gap)}).`}
      </p>
      {gap !== 0 && <p className="text-sm text-slate-700">Vérifie si une vente ou une dépense a été oubliée.</p>}
    </div>
  );
}

function CountSheet({ date, expected, onClose, notify }: { date: ISODate; expected: number; onClose: () => void; notify: Notify }) {
  const [digits, setDigits] = useState('');
  const [done, setDone] = useState<number | null>(null);
  const late = daysBetween(date, todayISO()) > 0;
  return (
    <Sheet title="🧮 Compter ma caisse" onClose={onClose}>
      {done === null ? (
        <>
          <p className="mb-3 text-lg">Combien d'argent y a-t-il <b>vraiment</b> dans la caisse{late ? ' ce soir-là' : ' maintenant'} ?</p>
          <Keypad digits={digits} onChange={setDigits} />
          <div className="mt-4">
            <BigButton testId="save-count" onClick={async () => {
              if (digits === '') return notify("Tape d'abord l'argent compté.");
              const amount = Number(digits);
              const id = await db.cashCounts.add({ date, amount, createdAt: Date.now() });
              notify('Comptage noté', () => db.cashCounts.delete(id));
              setDone(amount);
            }}>✔ VÉRIFIER</BigButton>
          </div>
        </>
      ) : (
        <>
          <CountResult counted={done} expected={expected} />
          <BigButton onClick={onClose}>OK</BigButton>
        </>
      )}
    </Sheet>
  );
}
