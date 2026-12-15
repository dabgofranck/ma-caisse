import { useState } from 'react';
import { forgottenDays, monthSummary, type DaySummary } from '../lib/calc';
import { db } from '../lib/db';
import { addMonths, formatMonth, monthOf, todayISO, weekdayMonFirst, type ISODate, type MonthKey } from '../lib/dates';
import { formatF } from '../lib/money';
import type { Data } from '../lib/useData';
import type { Notify } from '../components/Toast';
import { BigButton, Card, NavArrow, Result, Row, Screen } from '../components/ui';

export function MonthScreen({ data, month, setMonth, openDay, openBilan, notify }: { data: Data; month: MonthKey; setMonth: (m: MonthKey) => void; openDay: (d: ISODate) => void; openBilan: () => void; notify: Notify }) {
  const ledger = data.ledger!;
  const today = todayISO();
  const [editClosed, setEditClosed] = useState(false);
  const s = monthSummary(data.movements, ledger, month);
  const withEntries = new Set(data.movements.map((m) => m.date));
  const forgotten = new Set(forgottenDays(month, withEntries, data.closedDays, ledger, today));
  const blanks = weekdayMonFirst(`${month}-01`);

  const status = (d: ISODate) => {
    if (withEntries.has(d) && d >= ledger.startDate) return { sym: '✔', word: 'noté', cls: 'bg-green-100 border-green-700 text-green-950' };
    if (data.closedDays.has(d)) return { sym: '🚫', word: 'fermé', cls: 'bg-slate-200 border-slate-500 text-slate-800' };
    if (forgotten.has(d)) return { sym: '❗', word: 'oublié', cls: 'bg-red-50 border-red-600 text-red-800' };
    return { sym: '', word: d < ledger.startDate ? 'avant le début' : 'à venir', cls: 'bg-white border-slate-200 text-slate-400' };
  };

  const toggleClosed = async (d: ISODate) => {
    if (data.closedDays.has(d)) await db.closedDays.delete(d);
    else await db.closedDays.put({ date: d });
  };

  return (
    <Screen title={<span className="capitalize">{formatMonth(month)}</span>}
      left={<NavArrow dir="prev" label="Mois d'avant" disabled={month <= monthOf(ledger.startDate)} onClick={() => setMonth(addMonths(month, -1))} />}
      right={<NavArrow dir="next" label="Mois d'après" disabled={month >= monthOf(today)} onClick={() => setMonth(addMonths(month, 1))} />}>

      <Card>
        <div className="mb-1 grid grid-cols-7 gap-1 text-center text-sm font-bold text-slate-600">
          {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i}>{d}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-1" data-testid="calendar">
          {Array.from({ length: blanks }, (_, i) => <span key={'b' + i} />)}
          {s.days.map((d) => {
            const st = status(d.date);
            const usable = d.date >= ledger.startDate && d.date <= today;
            const clickable = editClosed ? d.date >= ledger.startDate && !(withEntries.has(d.date)) : usable;
            return (
              <button key={d.date} disabled={!clickable} aria-label={`${Number(d.date.slice(8))} : ${st.word}`} data-status={st.word}
                onClick={() => (editClosed ? toggleClosed(d.date) : openDay(d.date))}
                className={`flex aspect-square flex-col items-center justify-center rounded-lg border-2 text-base font-bold leading-none disabled:opacity-100 ${st.cls} ${d.date === today ? 'ring-4 ring-amber-400' : ''}`}>
                <span>{Number(d.date.slice(8))}</span>
                <span className="text-xs">{st.sym}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-sm">✔ noté · ❗ oublié · 🚫 fermé</p>
        {forgotten.size > 0 && !editClosed && <p className="mt-1 text-base font-semibold text-red-800" data-testid="forgotten">❗ {forgotten.size} jour{forgotten.size > 1 ? 's' : ''} sans rien de noté. Touche le jour pour le remplir.</p>}
        <button className={`mt-2 w-full rounded-xl border-2 py-2 text-base font-semibold ${editClosed ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300'}`}
          data-testid="edit-closed" onClick={() => { if (editClosed) notify('Jours fermés enregistrés'); setEditClosed(!editClosed); }}>
          {editClosed ? '✔ Terminé' : '🚫 Choisir mes jours fermés'}
        </button>
        {editClosed && <p className="mt-1 text-base">Touche les jours où le commerce est fermé (même les jours à venir). Touche encore pour enlever.</p>}
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-bold">Résultat de chaque jour</h2>
        <DayChart days={s.days.filter((d) => d.date >= ledger.startDate && d.date <= today)} />
      </Card>

      <Card>
        <Row label="Caisse au début du mois" value={formatF(s.cashStart)} />
        <Row label="💰 Vendu" value={formatF(s.ventes)} testId="month-ventes" />
        <Row label="📦 Achats" value={formatF(s.achats)} />
        {s.charges > 0 && <Row label="🔥 Charges" value={formatF(s.charges)} />}
        <div className="flex flex-wrap items-baseline justify-between gap-2 py-1">
          <span className="text-lg font-bold">Bénéfice</span>
          <Result value={s.resultat} testId="month-resultat" />
        </div>
        {s.maison > 0 && <Row label="🏠 Pris pour la maison" value={formatF(s.maison)} />}
        <Row label="💵 Dans la caisse" value={formatF(s.cashEnd)} strong testId="month-caisse" />
      </Card>
      <BigButton onClick={openBilan} testId="open-bilan">📊 Voir le bilan du mois</BigButton>
    </Screen>
  );
}

/** Barres simples : au-dessus de la ligne = jour positif, en dessous = négatif. */
function DayChart({ days }: { days: DaySummary[] }) {
  const all = days.filter((d) => d.hasEntries);
  if (all.length === 0) return <p className="text-base text-slate-600">Pas encore de jour noté.</p>;
  const max = Math.max(1, ...all.map((d) => Math.abs(d.resultat)));
  const W = 320, H = 140, mid = H / 2, bw = W / 31;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H + 14}`} className="w-full" role="img" aria-label="Graphique des résultats par jour">
        <line x1="0" x2={W} y1={mid} y2={mid} stroke="#0f172a" strokeWidth="1.5" />
        {days.map((d) => {
          const i = Number(d.date.slice(8)) - 1;
          if (!d.hasEntries) return null;
          const h = (Math.abs(d.resultat) / max) * (mid - 6);
          const pos = d.resultat >= 0;
          return <rect key={d.date} x={i * bw + 1} width={bw - 2} y={pos ? mid - h : mid} height={Math.max(h, 1.5)} fill={pos ? '#166534' : '#b91c1c'}><title>{d.date}</title></rect>;
        })}
        {[1, 10, 20, 30].map((n) => <text key={n} x={(n - 1) * bw + bw / 2} y={H + 12} fontSize="10" textAnchor="middle" fill="#334155">{n}</text>)}
      </svg>
      <figcaption className="text-sm">▲ au-dessus de la ligne : jour positif · ▼ en dessous : jour négatif (souvent un ravitaillement)</figcaption>
    </figure>
  );
}
