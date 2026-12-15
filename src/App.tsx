import { useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { makeBackup } from './lib/backup';
import { META_LAST_BACKUP, setMeta } from './lib/db';
import { monthOf, todayISO, type ISODate } from './lib/dates';
import { shareOrDownload } from './lib/share';
import { useData } from './lib/useData';
import { useToast } from './components/Toast';
import { BilanScreen } from './screens/Bilan';
import { DayScreen } from './screens/Day';
import { MonthScreen } from './screens/Month';
import { ProductsScreen } from './screens/Products';
import { SettingsScreen } from './screens/Settings';
import { SetupScreen } from './screens/Setup';

type Tab = 'jour' | 'produits' | 'mois' | 'bilan' | 'reglages';

const TABS: { key: Tab; icon: string; label: string }[] = [
  { key: 'jour', icon: '📝', label: 'Jour' },
  { key: 'produits', icon: '🍹', label: 'Produits' },
  { key: 'mois', icon: '📅', label: 'Mois' },
  { key: 'bilan', icon: '📊', label: 'Bilan' },
  { key: 'reglages', icon: '⚙️', label: 'Réglages' },
];

export function App() {
  const data = useData();
  const { notify, view: toast } = useToast();
  const [tab, setTab] = useState<Tab>('jour');
  const [date, setDate] = useState<ISODate>(todayISO());
  const [month, setMonth] = useState(monthOf(todayISO()));
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();

  // L'appli peut rester ouverte toute la nuit : au changement de jour, si elle regardait
  // « aujourd'hui », on passe au nouveau jour (sinon les ventes iraient sur la veille).
  const shownToday = useRef(todayISO());
  useEffect(() => {
    const check = () => {
      const now = todayISO();
      if (now === shownToday.current) return;
      const old = shownToday.current;
      shownToday.current = now;
      setDate((d) => (d === old ? now : d));
      setMonth((m) => (m === monthOf(old) ? monthOf(now) : m));
    };
    const timer = window.setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check); };
  }, []);

  if (data.loading) return null;
  if (!data.ledger) return <>{<SetupScreen notify={notify} />}{toast}</>;

  const backup = async () => {
    try {
      const { text, filename } = await makeBackup();
      const r = await shareOrDownload(new Blob([text], { type: 'text/plain' }), filename, 'Sauvegarde Ma Caisse');
      if (r === 'cancelled') return notify('Sauvegarde annulée');
      await setMeta(META_LAST_BACKUP, Date.now());
      notify(r === 'shared' ? 'Sauvegarde envoyée ✔' : 'Sauvegarde enregistrée dans Téléchargements ✔');
    } catch {
      notify("⚠ La sauvegarde n'a pas marché. Réessaie.");
    }
  };

  // Une date avant le début du carnet n'a pas de sens : on revient au début.
  const safeDate = date < data.ledger.startDate ? data.ledger.startDate : date;

  return (
    <>
      {needRefresh && (
        <div className="sticky top-0 z-30 flex items-center gap-2 bg-amber-300 px-3 py-2 text-slate-950">
          <span className="flex-1 text-base font-semibold">Nouvelle version prête. Tes données restent.</span>
          <button className="rounded-xl bg-slate-900 px-3 py-2 font-bold text-white" onClick={() => updateServiceWorker(true)}>Mettre à jour</button>
        </div>
      )}
      {tab === 'jour' && <DayScreen data={data} date={safeDate} setDate={setDate} notify={notify} onBackup={backup} />}
      {tab === 'produits' && <ProductsScreen data={data} notify={notify} />}
      {tab === 'mois' && <MonthScreen data={data} month={month} setMonth={setMonth} notify={notify}
        openDay={(d) => { setDate(d); setTab('jour'); window.scrollTo(0, 0); }} openBilan={() => setTab('bilan')} />}
      {tab === 'bilan' && <BilanScreen data={data} month={month} setMonth={setMonth} notify={notify} />}
      {tab === 'reglages' && <SettingsScreen data={data} notify={notify} onBackup={backup} />}
      {toast}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t-2 border-slate-300 bg-white pb-[env(safe-area-inset-bottom)]">
        {TABS.map((t) => (
          <button key={t.key} data-testid={`tab-${t.key}`} aria-current={tab === t.key ? 'page' : undefined}
            onClick={() => { setTab(t.key); window.scrollTo(0, 0); }}
            className={`flex h-20 min-w-0 flex-col items-center justify-center text-sm font-bold ${tab === t.key ? 'bg-green-900 text-white' : 'text-slate-800'}`}>
            <span className="text-2xl" aria-hidden>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </>
  );
}
