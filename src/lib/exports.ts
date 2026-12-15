/** Exports du mois : CSV (tableur) et PDF. */
import { monthSummary, type Ledger, type Movement } from './calc';
import { firstDay, formatDayShort, formatMonth, lastDay, monthOf, type MonthKey } from './dates';
import { formatPlain } from './money';
import { TYPE_LABELS } from './types';
import type { Product } from './db';
import { byProduct, replay, type MonthSplit } from './stock';

function fileMonth(m: MonthKey) {
  return formatMonth(m).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(' ', '-');
}

const csvCell = (v: string | number | undefined) => {
  const s = v === undefined ? '' : String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function monthCsv(movements: Movement[], ledger: Ledger, month: MonthKey, stock?: MonthSplit) {
  const s = monthSummary(movements, ledger, month);
  const rows: (string | number | undefined)[][] = [['Date', 'Type', 'Libellé', 'Quantité', 'Prix unitaire', 'Montant (F)']];
  const lines = movements
    .filter((m) => monthOf(m.date) === month && m.date >= ledger.startDate)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  for (const m of lines) rows.push([formatDayShort(m.date), TYPE_LABELS[m.type].label, m.label ?? m.reason, m.qty, m.unitPrice, m.amount]);
  rows.push([]);
  rows.push(['Caisse de départ', '', '', '', '', s.cashStart]);
  rows.push(['Total ventes', '', '', '', '', s.ventes]);
  rows.push(['Total achats', '', '', '', '', s.achats]);
  if (s.charges) rows.push(['Total charges', '', '', '', '', s.charges]);
  rows.push([s.charges ? 'Bénéfice (ventes - achats - charges)' : 'Bénéfice (ventes - achats)', '', '', '', '', s.resultat]);
  if (s.maison) rows.push(['Argent pris pour la maison', '', '', '', '', s.maison]);
  rows.push(['Caisse finale', '', '', '', '', s.cashEnd]);
  if (stock) {
    rows.push(['Produits suivis : ventes', '', '', '', '', stock.tracked.ventes]);
    rows.push(['Produits suivis : achats', '', '', '', '', stock.tracked.achats]);
    rows.push(['Produits suivis : stock de départ', '', '', '', '', stock.tracked.debut]);
    rows.push(['Produits suivis : stock de fin', '', '', '', '', stock.tracked.fin]);
    rows.push(['Bénéfice avec stock (produits suivis)', '', '', '', '', stock.tracked.benefice]);
    rows.push([(stock.rest.charges ? 'Ce qui reste (autres ventes - autres achats - charges)' : 'Ce qui reste (autres ventes - autres achats)'), '', '', '', '', stock.rest.resultat]);
    rows.push(['Les deux ensemble', '', '', '', '', stock.total]);
  }
  const text = '\uFEFF' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
  return { blob: new Blob([text], { type: 'text/csv' }), filename: `ma-caisse-${fileMonth(month)}.csv` };
}

export async function monthPdf(movements: Movement[], ledger: Ledger, month: MonthKey, stock?: MonthSplit) {
  const { jsPDF } = await import('jspdf');
  const s = monthSummary(movements, ledger, month);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const F = (n: number) => formatPlain(n) + ' F';
  let y = 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(`Ma Caisse - bilan de ${formatMonth(month)}`, 14, y);
  y += 10;
  doc.setFontSize(12);
  doc.setFont('helvetica', 'normal');
  const sentences = [
    `Caisse au début du mois : ${F(s.cashStart)}`,
    `Ventes : ${F(s.ventes)}`,
    s.charges ? `Achats : ${F(s.depenses)} (achats ${F(s.achats)} + charges ${F(s.charges)})` : `Achats : ${F(s.achats)}`,
    `Bénéfice (ventes - achats) : ${s.resultat >= 0 ? '+' : ''}${F(s.resultat)}`,
    ...(s.maison ? [`Argent pris pour la maison : ${F(s.maison)}`] : []),
    `Il reste dans la caisse : ${F(s.cashEnd)}`,
  ];
  if (stock) {
    const sg = (n: number) => (n >= 0 ? '+' : '') + F(n);
    sentences.push(`Produits suivis : stock début ${F(stock.tracked.debut)}, fin ${F(stock.tracked.fin)}`);
    sentences.push(`Bénéfice avec stock (produits suivis) : ${sg(stock.tracked.benefice)}`);
    sentences.push(`Ce qui reste (le reste, sans stock) : ${sg(stock.rest.resultat)}`);
    sentences.push(`Les deux ensemble : ${sg(stock.total)}`);
  } else {
    sentences.push('Stock non compté : le résultat est "ce qui reste", pas le bénéfice exact.');
  }
  for (const line of sentences) {
    doc.text(line, 14, y);
    y += 7;
  }
  y += 4;
  const cols = [
    { t: 'Jour', x: 14, a: 'left' as const },
    { t: 'Ventes', x: 58, a: 'right' as const },
    { t: 'Achats', x: 84, a: 'right' as const },
    { t: 'Charges', x: 108, a: 'right' as const },
    { t: 'Maison', x: 130, a: 'right' as const },
    { t: 'Résultat', x: 160, a: 'right' as const },
    { t: 'Caisse soir', x: 194, a: 'right' as const },
  ];
  const header = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    for (const c of cols) doc.text(c.t, c.x, y, { align: c.a });
    doc.line(14, y + 1.5, 196, y + 1.5);
    y += 6;
    doc.setFont('helvetica', 'normal');
  };
  header();
  for (const d of s.days) {
    if (!d.hasEntries) continue;
    if (y > 280) {
      doc.addPage();
      y = 18;
      header();
    }
    const vals = [formatDayShort(d.date), formatPlain(d.ventes), formatPlain(d.achats), formatPlain(d.charges), formatPlain(d.maison), (d.resultat > 0 ? '+' : '') + formatPlain(d.resultat), formatPlain(d.cashEnd)];
    cols.forEach((c, i) => doc.text(vals[i], c.x, y, { align: c.a }));
    y += 6;
  }
  doc.setFontSize(8);
  doc.text(`Créé le ${new Date().toLocaleDateString('fr-FR')} avec Ma Caisse. Montants en FCFA.`, 14, 290);
  return { blob: doc.output('blob'), filename: `ma-caisse-${fileMonth(month)}.pdf` };
}

const dec = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');

/** « Stock et ventes par produit » pour un mois. Quantités en unité de vente. */
export function stockCsv(products: Product[], movements: Movement[], month: MonthKey) {
  const grouped = byProduct(movements);
  const first = firstDay(month);
  const last = lastDay(month);
  const rows: (string | number | undefined)[][] = [[
    'Produit', 'Catégorie', 'Unité', 'Stock suivi', 'Stock début', 'Acheté', 'Vendu', 'Pertes', 'Consommé/offert', 'Corrections', 'Stock fin',
    'Achats (F)', 'Ventes (F)', 'Coût des ventes (F)', 'Marge (F)', 'Valeur pertes (F)', 'Coût moyen fin (F)', 'Valeur stock fin (F)', 'Archivé',
  ]];
  for (const p of [...products].sort((a, b) => a.name.localeCompare(b.name, 'fr'))) {
    const list = grouped.get(p.id!) ?? [];
    const start = replay(p, list, (m) => m.date < first || (m.type === 'initial' && monthOf(m.date) === month));
    const s = replay(p, list, (m) => m.date <= last, (m) => m.date >= first && m.type !== 'initial');
    rows.push([
      p.name, p.category, p.unit, p.trackStock ? 'oui' : 'non', dec(start.qty), dec(s.bought), dec(s.sold), dec(s.lost), dec(s.conso), dec(s.corrected), dec(s.qty),
      s.boughtAmount, s.salesAmount, s.cogsKnown ? s.cogs : 'inconnu', s.cogsKnown ? s.salesAmount - s.cogs : 'inconnue', s.lostValue,
      s.avgCost === null ? 'inconnu' : Math.round(s.avgCost), p.trackStock ? s.value : '', p.archived ? 'oui' : '',
    ]);
  }
  const unattached = movements.filter((m) => m.type === 'vente' && m.productId === undefined && monthOf(m.date) === month).reduce((a, m) => a + m.amount, 0);
  rows.push([]);
  rows.push(['Ventes non rattachées à des produits (saisie rapide)', '', '', '', '', '', '', '', '', '', '', '', unattached]);
  const text = '\uFEFF' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
  return { blob: new Blob([text], { type: 'text/csv' }), filename: `ma-caisse-stock-${fileMonth(month)}.csv` };
}
