import { useEffect, useState } from 'react';
import { db, isPersisted, META_CATEGORIES, META_LEDGER, META_UNITS, requestPersistence, setMeta } from '../lib/db';
import { formatDayLong, formatDayShort, todayISO } from '../lib/dates';
import { formatF } from '../lib/money';
import type { Data } from '../lib/useData';
import { Keypad } from '../components/Keypad';
import { RestoreButton } from '../components/Restore';
import type { Notify } from '../components/Toast';
import { BigButton, Card, Confirm, Screen, Sheet } from '../components/ui';

export function SettingsScreen({ data, notify, onBackup }: { data: Data; notify: Notify; onBackup: () => void }) {
  const [products, setProducts] = useState(false);
  const [start, setStart] = useState(false);
  const [persisted, setPersisted] = useState<boolean | undefined>(undefined);
  const [installable, setInstallable] = useState(false);
  useEffect(() => {
    isPersisted().then(setPersisted);
    setInstallable(!!(window as unknown as { __installPrompt?: Event }).__installPrompt);
  }, []);
  const ledger = data.ledger!;

  return (
    <Screen title="⚙️ Réglages">
      <Card className="space-y-3">
        <h2 className="text-lg font-bold">🛟 Ne jamais perdre mon carnet</h2>
        <p className="text-base">
          Dernière sauvegarde : <b data-testid="last-backup">{data.lastBackupAt ? formatDayShort(new Date(data.lastBackupAt).toISOString().slice(0, 10)) : 'jamais'}</b>
        </p>
        <BigButton onClick={onBackup} testId="backup" className="bg-green-800 text-white">💾 Sauvegarder (WhatsApp…)</BigButton>
        <p className="text-sm text-slate-700">Envoie le fichier sur WhatsApp (à toi-même ou à ton fils). Pour le récupérer sur un autre téléphone : « Restaurer ».</p>
        <RestoreButton notify={notify} hasData={data.movements.length > 0} />
      </Card>

      <BigButton onClick={() => setProducts(true)} className="bg-slate-200 text-slate-900" testId="open-lists">🏷️ Catégories et unités</BigButton>
      <BigButton onClick={() => setStart(true)} className="bg-slate-200 text-slate-900">💵 Caisse de départ : {formatF(ledger.startCash)}</BigButton>

      {installable && (
        <BigButton className="bg-slate-800 text-white" onClick={async () => {
          const p = (window as unknown as { __installPrompt?: { prompt: () => Promise<void> } }).__installPrompt;
          await p?.prompt();
          setInstallable(false);
        }}>📲 Installer sur l'écran d'accueil</BigButton>
      )}

      <Card className="space-y-1 text-base">
        <p>Carnet commencé le {formatDayLong(ledger.startDate)} {ledger.startDate.slice(0, 4)}.</p>
        <p>{data.movements.length} lignes notées.</p>
        <p data-testid="persist-status">
          Stockage protégé : {persisted === undefined ? 'inconnu' : persisted ? '✔ oui' : '✖ non'}
          {persisted === false && (
            <button className="ml-2 underline" onClick={async () => setPersisted(await requestPersistence())}>Demander</button>
          )}
        </p>
        <p className="text-sm text-slate-600">Version {__APP_VERSION__}. Les mises à jour ne touchent jamais aux données.</p>
      </Card>

      {products && <ListsSheet data={data} notify={notify} onClose={() => setProducts(false)} />}
      {start && <StartEditor startCash={ledger.startCash} startDate={ledger.startDate} lastAllowed={firstEntryDate(data) ?? todayISO()} notify={notify} onClose={() => setStart(false)} />}
    </Screen>
  );
}

function firstEntryDate(data: Data) {
  return data.movements.reduce<string | undefined>((min, m) => (!min || m.date < min ? m.date : min), undefined);
}

function StartEditor({ startCash, startDate, lastAllowed, onClose, notify }: { startCash: number; startDate: string; lastAllowed: string; onClose: () => void; notify: Notify }) {
  const [digits, setDigits] = useState(String(startCash || ''));
  const [date, setDate] = useState(startDate);
  const [confirm, setConfirm] = useState(false);
  return (
    <Sheet title="💵 Caisse de départ" onClose={onClose}>
      <p className="mb-2 text-lg">Jour de début du carnet :</p>
      <input type="date" value={date} max={lastAllowed} onChange={(e) => e.target.value && setDate(e.target.value)} className="mb-3 w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-lg" />
      <p className="mb-2 text-lg">Argent dans la caisse le matin de ce jour :</p>
      <Keypad digits={digits} onChange={setDigits} />
      <p className="my-3 text-base">⚠ Changer ce montant change la caisse de tous les jours et de tous les mois.</p>
      <BigButton onClick={() => setConfirm(true)}>✔ ENREGISTRER</BigButton>
      {confirm && (
        <Confirm message="Changer la caisse de départ ? Tous les calculs seront refaits." confirmLabel="✔ Oui, changer" onCancel={() => setConfirm(false)}
          onConfirm={async () => {
            const prev = { startCash, startDate };
            await setMeta(META_LEDGER, { startCash: Number(digits || 0), startDate: date });
            notify('Caisse de départ changée', () => db.meta.put({ key: META_LEDGER, value: prev }));
            onClose();
          }} />
      )}
    </Sheet>
  );
}

/** Listes modifiables : catégories et unités. On ne retire que ce qui n'est utilisé par aucun produit. */
function ListsSheet({ data, notify, onClose }: { data: Data; notify: Notify; onClose: () => void }) {
  const [cat, setCat] = useState('');
  const [unit, setUnit] = useState('');
  const [decimal, setDecimal] = useState(false);
  const usedCat = (c: string) => data.products.some((p) => p.category === c);
  const usedUnit = (u: string) => data.products.some((p) => p.unit === u || p.purchaseUnit === u);
  return (
    <Sheet title="🏷️ Catégories et unités" onClose={onClose}>
      <Card className="mb-3">
        <h3 className="mb-2 text-lg font-bold">Catégories</h3>
        <ul className="divide-y-2 divide-slate-100">
          {data.categories.map((c) => (
            <li key={c} className="flex items-center justify-between py-2 text-lg">{c}
              {!usedCat(c) && <button className="rounded-lg bg-slate-100 px-3 py-1 text-base" onClick={async () => { await setMeta(META_CATEGORIES, data.categories.filter((x) => x !== c)); notify('Catégorie retirée'); }}>Retirer</button>}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input value={cat} onChange={(e) => setCat(e.target.value)} placeholder="Nouvelle catégorie" className="min-w-0 flex-1 rounded-xl border-2 border-slate-300 px-3 py-2 text-lg" />
          <button className="rounded-xl bg-green-800 px-3 font-bold text-white" onClick={async () => { const c = cat.trim(); if (c && !data.categories.includes(c)) await setMeta(META_CATEGORIES, [...data.categories, c]); setCat(''); }}>+ Ajouter</button>
        </div>
      </Card>
      <Card>
        <h3 className="mb-2 text-lg font-bold">Unités</h3>
        <ul className="divide-y-2 divide-slate-100">
          {data.units.map((u) => (
            <li key={u.name} className="flex items-center justify-between gap-2 py-2 text-lg">
              <span>{u.name} <span className="text-sm">{u.decimal ? '(virgule permise : 2,5)' : '(nombres entiers)'}</span></span>
              {!usedUnit(u.name) && <button className="rounded-lg bg-slate-100 px-3 py-1 text-base" onClick={async () => { await setMeta(META_UNITS, data.units.filter((x) => x.name !== u.name)); notify('Unité retirée'); }}>Retirer</button>}
            </li>
          ))}
        </ul>
        <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Nouvelle unité" className="mt-2 w-full rounded-xl border-2 border-slate-300 px-3 py-2 text-lg" />
        <label className="mt-2 flex items-center gap-2 text-base"><input type="checkbox" checked={decimal} onChange={(e) => setDecimal(e.target.checked)} className="h-6 w-6" /> Se vend au poids (virgule permise)</label>
        <BigButton className="mt-2 bg-green-800 text-white" onClick={async () => { const u = unit.trim(); if (u && !data.units.some((x) => x.name === u)) await setMeta(META_UNITS, [...data.units, { name: u, decimal }]); setUnit(''); setDecimal(false); }}>+ Ajouter l'unité</BigButton>
      </Card>
    </Sheet>
  );
}
