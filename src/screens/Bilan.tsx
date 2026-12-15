import { useMemo, useState } from 'react';
import { monthSummary } from '../lib/calc';
import { monthSplit } from '../lib/stock';
import { addMonths, formatMonth, monthName, monthOf, todayISO, type MonthKey } from '../lib/dates';
import { monthCsv, monthPdf, stockCsv } from '../lib/exports';
import { formatF } from '../lib/money';
import { shareOrDownload } from '../lib/share';
import type { Data } from '../lib/useData';
import type { Notify } from '../components/Toast';
import { BigButton, Card, NavArrow, Result, Row, Screen } from '../components/ui';

export function BilanScreen({ data, month, setMonth, notify }: { data: Data; month: MonthKey; setMonth: (m: MonthKey) => void; notify: Notify }) {
  const ledger = data.ledger!;
  const today = todayISO();
  const s = monthSummary(data.movements, ledger, month);
  const split = useMemo(() => monthSplit(data.products, data.movements, month, ledger.startDate), [data.products, data.movements, month, ledger.startDate]);
  // Stock de départ et de fin : calculés depuis le journal des produits suivis, sans ressaisie.
  const hasStock = split.tracked.count > 0;
  const ongoing = month === monthOf(today);
  const [busy, setBusy] = useState(false);

  const exportFile = async (kind: 'pdf' | 'csv' | 'stock') => {
    setBusy(true);
    try {
      const stock = hasStock ? split : undefined;
      const f = kind === 'stock' ? stockCsv(data.products, data.movements, month) : kind === 'csv' ? monthCsv(data.movements, ledger, month, stock) : await monthPdf(data.movements, ledger, month, stock);
      const r = await shareOrDownload(f.blob, f.filename, `Bilan ${formatMonth(month)}`);
      if (r !== 'cancelled') notify(kind === 'pdf' ? 'PDF créé ✔' : 'Fichier tableur créé ✔');
    } catch {
      notify("Désolé, le fichier n'a pas pu être créé.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={<span>Bilan de {monthName(month)}{ongoing ? <span className="block text-sm font-normal">(mois en cours)</span> : ''}</span>}
      left={<NavArrow dir="prev" label="Mois d'avant" disabled={month <= monthOf(ledger.startDate)} onClick={() => setMonth(addMonths(month, -1))} />}
      right={<NavArrow dir="next" label="Mois d'après" disabled={month >= monthOf(today)} onClick={() => setMonth(addMonths(month, 1))} />}>

      <Card className="space-y-3 text-xl leading-snug" >
        <p>Au début du mois, il y avait <b className="tabular">{formatF(s.cashStart)}</b> dans la caisse.</p>
        <p>💰 Tu as vendu <b className="tabular" data-testid="bilan-ventes">{formatF(s.ventes)}</b>.</p>
        <p>📦 Tu as acheté pour <b className="tabular" data-testid="bilan-depenses">{formatF(s.depenses)}</b>.
          {s.charges > 0 && <span className="block text-base text-slate-700">(achats {formatF(s.achats)} + charges {formatF(s.charges)})</span>}</p>
        {s.maison > 0 && <p>🏠 Tu as pris <b className="tabular">{formatF(s.maison)}</b> pour la maison.</p>}
        <p className={`rounded-2xl border-4 p-3 text-2xl font-extrabold ${s.cashEnd >= 0 ? 'border-green-700' : 'border-red-700'}`}>
          💵 Il reste <span className="tabular" data-testid="bilan-caisse">{formatF(s.cashEnd)}</span> dans la caisse.
          {!ongoing && <span className="block text-base font-semibold">Cet argent sert à démarrer le mois suivant.</span>}
        </p>
      </Card>

      <Card>
        <p className="text-lg font-bold">Bénéfice (ventes − achats) :</p>
        <div className="flex justify-end"><Result value={s.resultat} positive="positif" negative="négatif" size="text-3xl" testId="bilan-resultat" /></div>
        <p className="mt-2 text-base">
          {s.resultat >= 0
            ? `Le commerce a rapporté ${formatF(s.resultat)} ce mois${ongoing ? '-ci jusqu’à maintenant' : ''}.`
            : 'Le résultat est négatif. Si tu as acheté beaucoup de marchandise encore en stock, ce n’est pas forcément une perte : compte le stock pour savoir.'}
        </p>
        {!hasStock && <p className="mt-2 rounded-xl bg-slate-100 p-2 text-base">ℹ Le stock n'est pas compté : c'est <b>ce qui reste</b>, pas le bénéfice exact.</p>}
      </Card>

      {hasStock ? (
        <>
          <Card>
            <h2 className="mb-1 text-lg font-bold">📦 Produits suivis en stock ({split.tracked.count})</h2>
            <Row label="Ventes de ces produits" value={formatF(split.tracked.ventes)} testId="bilan-suivis-ventes" />
            <Row label="Achats de ces produits" value={formatF(split.tracked.achats)} testId="bilan-suivis-achats" />
            <Row label="Stock au début du mois" value={formatF(split.tracked.debut)} testId="bilan-stock-debut" />
            <Row label={ongoing ? "Stock aujourd'hui" : 'Stock à la fin du mois'} value={formatF(split.tracked.fin)} testId="bilan-stock-fin" />
            <p className="mt-2 text-lg font-bold">Bénéfice avec stock (produits suivis) :</p>
            <div className="flex justify-end"><Result value={split.tracked.benefice} positive="bénéfice" negative="perte" size="text-3xl" testId="bilan-benefice-stock" /></div>
            <p className="mt-1 text-sm text-slate-700">= ventes − (stock début + achats − stock fin), au prix d'achat moyen.</p>
          </Card>
          <Card>
            <h2 className="mb-1 text-lg font-bold">🧺 Le reste : ce qui reste</h2>
            <p className="mb-1 text-sm text-slate-700">Produits sans suivi du stock et montants saisis en total. Pas de stock compté ici : ce n'est pas un bénéfice exact.</p>
            <Row label="Autres ventes" value={formatF(split.rest.ventes)} testId="bilan-reste-ventes" />
            <Row label="Autres achats" value={formatF(split.rest.achats)} testId="bilan-reste-achats" />
            {split.rest.charges > 0 && <Row label="Charges" value={formatF(split.rest.charges)} />}
            <div className="flex flex-wrap items-baseline justify-between gap-2 py-1">
              <span className="text-lg font-bold">Ce qui reste</span>
              <Result value={split.rest.resultat} testId="bilan-reste" />
            </div>
          </Card>
          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-lg font-bold">Les deux ensemble</span>
              <Result value={split.total} testId="bilan-benefice-total" />
            </div>
          </Card>
        </>
      ) : (
        <Card><p className="text-base">📦 Aucun produit n'a le suivi du stock. Active-le dans « Mes produits » pour connaître le bénéfice exact.</p></Card>
      )}

      <div className="grid grid-cols-2 gap-2">
        <BigButton disabled={busy} onClick={() => exportFile('pdf')} className="bg-slate-800 text-white" testId="export-pdf">📄 PDF</BigButton>
        <BigButton disabled={busy} onClick={() => exportFile('csv')} className="bg-slate-800 text-white" testId="export-csv">📊 Tableur</BigButton>
      </div>
      <BigButton disabled={busy} onClick={() => exportFile('stock')} className="bg-slate-200 text-slate-900" testId="export-stock">📦 Stock et ventes par produit (tableur)</BigButton>

    </Screen>
  );
}

