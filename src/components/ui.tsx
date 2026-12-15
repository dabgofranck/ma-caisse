import type { ReactNode } from 'react';
import { formatSigned } from '../lib/money';

export function Screen({ title, children, left, right }: { title: ReactNode; children: ReactNode; left?: ReactNode; right?: ReactNode }) {
  return (
    <div className="min-h-dvh" style={{ paddingBottom: 'calc(7rem + var(--toast-h, 0px))' }}>
      <header className="sticky top-0 z-10 flex items-center gap-1 bg-green-900 px-2 py-2 text-white shadow">
        <div className="w-12 shrink-0">{left}</div>
        <h1 className="min-w-0 flex-1 text-center text-xl font-bold leading-tight">{title}</h1>
        <div className="w-12 shrink-0 text-right">{right}</div>
      </header>
      <main className="mx-auto max-w-md space-y-4 px-3 pt-3">{children}</main>
    </div>
  );
}

export function NavArrow({ dir, onClick, disabled, label }: { dir: 'prev' | 'next'; onClick: () => void; disabled?: boolean; label: string }) {
  return (
    <button aria-label={label} disabled={disabled} onClick={onClick} className="flex h-12 w-12 items-center justify-center rounded-xl bg-green-800 text-2xl font-bold">
      {dir === 'prev' ? '◀' : '▶'}
    </button>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border-2 border-slate-200 bg-white p-3 ${className}`}>{children}</section>;
}

export function Row({ label, value, strong, testId }: { label: ReactNode; value: ReactNode; strong?: boolean; testId?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-2 py-1 ${strong ? 'text-lg font-bold' : ''}`}>
      <span className="min-w-0">{label}</span>
      <span className="tabular shrink-0 text-right font-semibold" data-testid={testId}>{value}</span>
    </div>
  );
}

/** Montant signé, en couleur ET avec un symbole et un mot (jamais la couleur seule). */
export function Result({ value, positive = 'positif', negative = 'négatif', size = 'text-2xl', testId }: { value: number; positive?: string; negative?: string; size?: string; testId?: string }) {
  const pos = value >= 0;
  return (
    <span className={`tabular inline-flex flex-wrap items-baseline justify-end gap-x-2 font-extrabold ${size} ${pos ? 'text-green-800' : 'text-red-700'}`}>
      <span data-testid={testId}>{(pos ? '▲ ' : '▼ ') + formatSigned(value)}</span>
      <span className="text-base font-bold uppercase">{value === 0 ? 'zéro' : pos ? positive : negative}</span>
    </span>
  );
}

export function BigButton({ children, onClick, className = '', disabled, testId, type = 'button' }: { children: ReactNode; onClick?: () => void; className?: string; disabled?: boolean; testId?: string; type?: 'button' | 'submit' }) {
  return (
    <button type={type} data-testid={testId} disabled={disabled} onClick={onClick} className={`flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-lg font-bold shadow-sm active:scale-[.98] ${className || 'bg-green-800 text-white'}`}>
      {children}
    </button>
  );
}

/** Fiche plein écran. Quand un message est affiché, elle s'arrête au-dessus de lui : il ne cache jamais un bouton. */
export function Sheet({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 top-0 z-40 flex flex-col bg-white" style={{ bottom: 'var(--toast-reserve, 0px)' }} role="dialog" aria-modal="true">
      <header className="flex items-center gap-2 bg-green-900 px-2 py-2 text-white">
        <button onClick={onClose} className="flex h-12 items-center gap-1 rounded-xl bg-green-800 px-3 text-lg font-bold">✕ Fermer</button>
        <h2 className="min-w-0 flex-1 text-center text-xl font-bold">{title}</h2>
      </header>
      <div className="mx-auto w-full max-w-md flex-1 overflow-y-auto px-3 py-3">{children}</div>
    </div>
  );
}

export function Confirm({ message, confirmLabel, onConfirm, onCancel, danger }: { message: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; danger?: boolean }) {
  return (
    <div className="fixed inset-x-0 top-0 z-50 flex items-end justify-center bg-black/60 p-3" style={{ bottom: 'var(--toast-reserve, 0px)' }} role="alertdialog" aria-modal="true">
      <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4">
        <div className="text-lg">{message}</div>
        <BigButton onClick={onConfirm} className={danger ? 'bg-red-700 text-white' : 'bg-green-800 text-white'} testId="confirm-yes">{confirmLabel}</BigButton>
        <BigButton onClick={onCancel} className="bg-slate-200 text-slate-900" testId="confirm-no">Non, retour</BigButton>
      </div>
    </div>
  );
}
