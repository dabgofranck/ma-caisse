import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface ToastMsg {
  id: number;
  text: string;
  undo?: () => Promise<unknown> | void;
}

export type Notify = (text: string, undo?: ToastMsg['undo']) => void;

/** Hauteur réelle de la barre d'onglets du bas (mesurée : elle dépend de la taille du texte). */
const navHeight = () => document.querySelector('nav')?.getBoundingClientRect().height ?? 0;

/**
 * Message en bas de l'écran, avec « ANNULER » si possible.
 * Il ne recouvre jamais rien : pendant qu'il est affiché, les variables CSS
 * --toast-h (sa hauteur) et --toast-reserve (sa hauteur + la barre du bas)
 * réduisent les fiches et ajoutent une marge aux écrans.
 */
export function useToast() {
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const notify: Notify = useCallback((text, undo) => {
    window.clearTimeout(timer.current);
    setToast({ id: Date.now(), text, undo });
    timer.current = window.setTimeout(() => setToast(null), undo ? 10_000 : 4_000);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    const apply = () => {
      // marge du dessous (4 px) + hauteur réelle + 8 px d'air
      const nav = Math.ceil(navHeight());
      const h = toast && box.current ? Math.ceil(box.current.getBoundingClientRect().height) + 12 : 0;
      root.setProperty('--nav-h', `${nav}px`);
      root.setProperty('--toast-h', `${h}px`);
      root.setProperty('--toast-reserve', h ? `${h + nav}px` : '0px');
    };
    apply();
    // La hauteur peut changer après coup (police, icônes, rotation) : on la suit.
    const ro = toast && box.current ? new ResizeObserver(apply) : null;
    if (ro && box.current) ro.observe(box.current);
    return () => ro?.disconnect();
  }, [toast]);
  const view = toast ? (
    <div ref={box} className="fixed inset-x-0 z-50 flex justify-center px-3" style={{ bottom: 'calc(var(--nav-h, 92px) + 4px)' }} role="status" data-testid="toast">
      <div className="flex w-full max-w-md items-center gap-2 rounded-2xl bg-slate-900 px-4 py-2 text-white shadow-lg">
        <span className="min-w-0 flex-1 text-lg leading-tight">{toast.text}</span>
        {toast.undo && (
          <button
            data-testid="toast-undo"
            className="shrink-0 rounded-xl bg-amber-300 px-3 py-2 text-lg font-extrabold text-slate-950"
            onClick={async () => {
              const u = toast.undo!;
              setToast(null);
              await u();
              notify('Annulé ✔');
            }}
          >
            ↩ ANNULER
          </button>
        )}
      </div>
    </div>
  ) : null;
  return { notify, view };
}
