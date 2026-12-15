import { useRef, useState } from 'react';
import { parseBackup, previewBackup, restoreBackup, type BackupFile, type BackupPreview } from '../lib/backup';
import { formatDayShort } from '../lib/dates';
import { formatF } from '../lib/money';
import type { Notify } from './Toast';
import { BigButton, Confirm } from './ui';

/** Bouton « Restaurer » : choisir le fichier, voir son contenu, confirmer. */
export function RestoreButton({ notify, hasData, className }: { notify: Notify; hasData: boolean; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ file: BackupFile; preview: BackupPreview } | null>(null);
  return (
    <>
      <input ref={input} type="file" accept=".txt,.json,text/plain,application/json" className="hidden" data-testid="restore-input"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const file = parseBackup(await f.text());
            setPending({ file, preview: previewBackup(file) });
          } catch (err) {
            notify('⚠ ' + (err as Error).message);
          }
        }} />
      <BigButton onClick={() => input.current?.click()} className={className ?? 'bg-slate-200 text-slate-900'} testId="restore">📂 Restaurer une sauvegarde</BigButton>
      {pending && (
        <Confirm
          danger={hasData}
          message={
            <div className="space-y-1">
              <p className="font-bold">Sauvegarde du {formatDayShort(pending.file.exportedAt.slice(0, 10))}</p>
              <p>{pending.preview.lines} lignes{pending.preview.firstDate ? `, du ${formatDayShort(pending.preview.firstDate)} au ${formatDayShort(pending.preview.lastDate!)}` : ''}.</p>
              {pending.preview.cash !== undefined && <p>Argent en caisse à la fin : <b>{formatF(pending.preview.cash)}</b></p>}
              {hasData && <p className="font-bold text-red-800">⚠ Le carnet de ce téléphone sera remplacé par cette sauvegarde.</p>}
            </div>
          }
          confirmLabel="📂 Oui, restaurer"
          onCancel={() => setPending(null)}
          onConfirm={async () => {
            const p = pending;
            setPending(null);
            try {
              await restoreBackup(p.file);
              notify('Carnet restauré ✔');
            } catch {
              notify("⚠ La restauration n'a pas marché. Ton carnet n'a pas changé.");
            }
          }}
        />
      )}
    </>
  );
}
