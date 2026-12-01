import React from 'react';

/**
 * Chargement commun à tout l'écosystème Hailand : au milieu de l'écran, 7 petits losanges vert citron (la couleur du logo) ;
 * l'un après l'autre glisse dans la place vide, comme un taquin (choix du fondateur le 2026-12-01, d'après une animation Lottie
 * qu'il a fournie, refaite en CSS : rien à télécharger en plus, visible dès le rendu serveur). Sans fond.
 * CSS seulement (classes `hx-chargement*` et `hx-glisse`) ; losanges immobiles qui pulsent si le téléphone demande moins de mouvement.
 * Calque fixe et transparent : l'en-tête de la page reste visible et utilisable. `enLigne` : dans le flux (carte, panneau).
 * Copie conforme de `packages/ui/src/Chargement.tsx` (dépôt HailandX_Scorpion) — modifier les trois ensemble.
 */
export const Chargement: React.FC<{ texte?: string; enLigne?: boolean }> = ({ texte, enLigne = false }) => (
  <div role="status" aria-live="polite" className={enLigne ? 'hx-chargement hx-chargement-ligne' : 'hx-chargement'}>
    <span className="hx-glisse" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></span>
    {texte ? <span className="hx-chargement-texte">{texte}</span> : <span className="sr-only">Chargement…</span>}
  </div>
);
