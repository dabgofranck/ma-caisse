import { describe, expect, it } from 'vitest';
import {
  cashAtEndOf, daySummary, forgottenDays, isRavitaillement, monthSummary,
  profitWithStock, stockStartOf, totalsOf, type Movement, type MovementType,
} from '../src/lib/calc';
import { formatF, formatSigned, parseAmount } from '../src/lib/money';

let n = 0;
const mv = (date: string, type: MovementType, amount: number): Movement => ({ id: ++n, date, type, amount, createdAt: n });

/** Cas de test obligatoire de la demande. */
function casObligatoire(): Movement[] {
  return [
    mv('2026-12-01', 'vente', 45_000), mv('2026-12-01', 'achat', 30_000), mv('2026-12-01', 'charge', 2_000), mv('2026-12-01', 'maison', 5_000),
    mv('2026-12-02', 'vente', 38_000), mv('2026-12-02', 'charge', 1_500),
    mv('2026-12-03', 'vente', 20_000), mv('2026-12-03', 'achat', 40_000), mv('2026-12-03', 'maison', 3_000),
  ];
}
const ledger = { startDate: '2026-12-01', startCash: 50_000 };

describe('cas de test obligatoire', () => {
  const movs = casObligatoire();

  it('résultats journaliers 13 000, 36 500 et −20 000', () => {
    expect(daySummary(movs, ledger, '2026-12-01').resultat).toBe(13_000);
    expect(daySummary(movs, ledger, '2026-12-02').resultat).toBe(36_500);
    expect(daySummary(movs, ledger, '2026-12-03').resultat).toBe(-20_000);
  });

  it('résultat total 29 500 et caisse finale 71 500', () => {
    const m = monthSummary(movs, ledger, '2026-12');
    expect(m.resultat).toBe(29_500);
    expect(m.cashStart).toBe(50_000);
    expect(m.cashEnd).toBe(71_500);
    expect(cashAtEndOf(movs, ledger, '2026-12-03')).toBe(71_500);
  });

  it('bénéfice avec stock 44 500 (stock départ 10 000, fin 25 000)', () => {
    const m = monthSummary(movs, ledger, '2026-12');
    expect(profitWithStock(m, 10_000, 25_000)).toBe(44_500);
  });

  it('caisse jour par jour', () => {
    const m = monthSummary(movs, ledger, '2026-12');
    expect(m.days[0].cashEnd).toBe(58_000); // 50 000 + 13 000 − 5 000
    expect(m.days[1].cashEnd).toBe(94_500);
    expect(m.days[2].cashEnd).toBe(71_500);
    expect(m.days[2].cashStart).toBe(94_500);
  });

  it('le jour 3 est un jour de ravitaillement', () => {
    expect(isRavitaillement(daySummary(movs, ledger, '2026-12-03'))).toBe(true);
    expect(isRavitaillement(daySummary(movs, ledger, '2026-12-01'))).toBe(false);
  });
});

describe('report d’un mois sur l’autre', () => {
  it('la caisse de fin de mois devient la caisse de départ du mois suivant', () => {
    const movs = [...casObligatoire(), mv('2027-01-02', 'vente', 10_000)];
    const dec = monthSummary(movs, ledger, '2026-12');
    const jan = monthSummary(movs, ledger, '2027-01');
    expect(jan.cashStart).toBe(dec.cashEnd);
    expect(jan.cashEnd).toBe(81_500);
  });

  it('corriger un jour passé met à jour tous les mois suivants', () => {
    const movs = [...casObligatoire(), mv('2027-01-02', 'vente', 10_000)];
    expect(monthSummary(movs, ledger, '2027-02').cashStart).toBe(81_500);
    movs[0] = { ...movs[0], amount: 46_000 }; // correction de la vente du 1er décembre
    expect(monthSummary(movs, ledger, '2026-12').cashEnd).toBe(72_500);
    expect(monthSummary(movs, ledger, '2027-01').cashStart).toBe(72_500);
    expect(monthSummary(movs, ledger, '2027-02').cashStart).toBe(82_500);
  });

  it('un carnet commencé en milieu de mois ignore ce qui est avant la date de début', () => {
    const l = { startDate: '2026-12-10', startCash: 20_000 };
    const movs = [mv('2026-12-05', 'vente', 99_999), mv('2026-12-10', 'vente', 5_000)];
    const m = monthSummary(movs, l, '2026-12');
    expect(m.cashStart).toBe(20_000);
    expect(m.ventes).toBe(5_000);
    expect(m.cashEnd).toBe(25_000);
  });
});

describe('stock', () => {
  it('stock de départ = stock de fin du mois précédent si non saisi', () => {
    const stocks = [{ month: '2026-12', debut: 10_000, fin: 25_000 }, { month: '2027-01', fin: 5_000 }];
    expect(stockStartOf(stocks, '2026-12')).toBe(10_000);
    expect(stockStartOf(stocks, '2027-01')).toBe(25_000);
    expect(stockStartOf(stocks, '2027-03')).toBeUndefined();
  });
});

describe('jours oubliés', () => {
  it('ne compte ni les jours fermés, ni avant le début, ni le futur', () => {
    const l = { startDate: '2026-12-03', startCash: 0 };
    const f = forgottenDays('2026-12', new Set(['2026-12-03', '2026-12-05']), new Set(['2026-12-06']), l, '2026-12-08');
    expect(f).toEqual(['2026-12-04', '2026-12-07', '2026-12-08']);
  });
});

describe('totaux et formats', () => {
  it('dépenses = achats + charges ; maison à part', () => {
    const t = totalsOf(casObligatoire());
    expect(t).toMatchObject({ ventes: 103_000, achats: 70_000, charges: 3_500, maison: 8_000, depenses: 73_500, resultat: 29_500 });
  });

  it('formats FCFA', () => {
    expect(formatF(45_000)).toBe('45\u00A0000\u00A0F');
    expect(formatSigned(-20_000)).toBe('−\u00A020\u00A0000\u00A0F');
    expect(formatSigned(13_000)).toBe('+\u00A013\u00A0000\u00A0F');
    expect(formatF(1_250_000)).toBe('1\u00A0250\u00A0000\u00A0F');
    expect(parseAmount('45 000 F')).toBe(45_000);
    expect(parseAmount('')).toBeNull();
  });
});
