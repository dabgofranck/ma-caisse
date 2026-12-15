import { useState } from 'react';
import { startLedger } from '../lib/db';
import { formatDayLong, todayISO } from '../lib/dates';
import { Keypad } from '../components/Keypad';
import { RestoreButton } from '../components/Restore';
import type { Notify } from '../components/Toast';
import { BigButton } from '../components/ui';

/** Premier lancement : caisse de départ et date de début. */
export function SetupScreen({ notify }: { notify: Notify }) {
  const [digits, setDigits] = useState('');
  const [date, setDate] = useState(todayISO());
  return (
    <div className="mx-auto max-w-md space-y-4 px-3 py-4">
      <h1 className="text-center text-3xl font-extrabold text-green-900">💵 Ma Caisse</h1>
      <p className="text-center text-lg">Ton carnet de ventes et de dépenses.</p>
      <div className="rounded-2xl border-2 border-slate-200 p-3">
        <p className="mb-1 text-lg font-bold">1. Quel jour commences-tu ?</p>
        <input type="date" value={date} max={todayISO()} onChange={(e) => e.target.value && setDate(e.target.value)} data-testid="setup-date"
          className="w-full rounded-xl border-2 border-slate-300 px-3 py-3 text-lg" aria-label="Jour de début" />
        <p className="mt-1 text-base text-slate-700">{formatDayLong(date)}</p>
      </div>
      <div className="rounded-2xl border-2 border-slate-200 p-3">
        <p className="mb-2 text-lg font-bold">2. Combien d'argent y a-t-il dans la caisse ce matin-là ?</p>
        <Keypad digits={digits} onChange={setDigits} />
      </div>
      <BigButton testId="setup-start" className="bg-green-800 text-white text-xl" onClick={async () => {
        await startLedger({ startDate: date, startCash: Number(digits || 0) });
        notify('Carnet ouvert ✔');
      }}>✔ COMMENCER</BigButton>
      <div className="border-t-2 border-slate-200 pt-4">
        <p className="mb-2 text-base">Tu as déjà un carnet sur un autre téléphone ?</p>
        <RestoreButton notify={notify} hasData={false} />
      </div>
    </div>
  );
}
