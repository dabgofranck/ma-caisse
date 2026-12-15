import type { CashType, MovementType } from './calc';

export interface TypeInfo {
  icon: string;
  label: string;
  /** Petite phrase d'aide sous le bouton. */
  hint: string;
  /** Classes de couleur du bouton (toujours accompagnées d'une icône et d'un mot). */
  btn: string;
  /** Libellés rapides proposés (catégories de la demande, pas des produits). */
  chips: string[];
}

export const TYPES: Record<CashType, TypeInfo> = {
  vente: { icon: '💰', label: 'Vente', hint: 'Argent encaissé', btn: 'bg-green-800 text-white', chips: [] },
  achat: { icon: '📦', label: 'Achat', hint: 'Marchandise, glace, charbon, gaz…', btn: 'bg-amber-300 text-slate-950', chips: ['Boissons', 'Poisson', 'Attiéké', 'Ingrédients', 'Glace', 'Charbon', 'Gaz', 'Transport', 'Autre'] },
  charge: { icon: '🔥', label: 'Charge', hint: 'Glace, charbon, gaz, transport…', btn: 'bg-orange-700 text-white', chips: ['Glace', 'Charbon', 'Gaz', 'Transport', 'Électricité', 'Loyer', 'Salaire', 'Autre'] },
  maison: { icon: '🏠', label: 'Maison', hint: 'Argent pris pour la famille', btn: 'bg-sky-800 text-white', chips: [] },
};

/**
 * Boutons proposés pour noter : Vente et Achat seulement (choix de la famille).
 * « charge » et « maison » restent lisibles dans les calculs, pour d'anciennes lignes ou sauvegardes.
 */
export const ENTRY_TYPES: CashType[] = ['vente', 'achat'];

/** Icône et mot pour n'importe quel mouvement (caisse ou stock). */
export const TYPE_LABELS: Record<MovementType, { icon: string; label: string }> = {
  vente: { icon: '💰', label: 'Vente' },
  achat: { icon: '📦', label: 'Achat' },
  charge: { icon: '🔥', label: 'Charge' },
  maison: { icon: '🏠', label: 'Maison' },
  perte: { icon: '💔', label: 'Perte / casse' },
  conso: { icon: '🎁', label: 'Consommé / offert' },
  correction: { icon: '🧮', label: 'Correction (comptage)' },
  initial: { icon: '🏁', label: 'Stock de départ' },
};

/** Motifs des sorties de stock sans vente. */
export const REASONS: Record<'perte' | 'conso', string[]> = {
  perte: ['Cassé', 'Périmé / avarié', 'Perdu / volé', 'Autre perte'],
  conso: ['Consommé à la maison', 'Offert', 'Autre'],
};
