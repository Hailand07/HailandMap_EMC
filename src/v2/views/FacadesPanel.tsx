import React, { useCallback, useEffect, useState } from 'react';
import { deciderPhoto, deciderSignalement, LIBELLE_SOURCE, loadFacades, messageErreur, photoUrl, titreFacade, vueDuCiel, type Facade, type Filtre } from '../../lib/facades';
import { fmtDate } from '../common/status';

interface Props {
  onOpenPoint: (lng: number, lat: number) => void;
  onCount?: (n: number) => void;
}

const FILTRES: { id: Filtre; label: string }[] = [
  { id: 'a_verifier', label: 'À vérifier' }, { id: 'signalees', label: 'Signalées' }, { id: 'acceptees', label: 'Acceptées' }, { id: 'rejetees', label: 'Rejetées' },
];
const COULEUR: Record<string, string> = { client: 'text-hx-accent-text', vendeur: 'text-hx-ok', livreur: 'text-hx-warn' };
const NIVEAU: Record<number, string> = { 1: 'niveau 1 (point GPS)', 2: 'niveau 2 (bâtiment identifié)', 3: 'niveau 3 (certifiée)' };
const ilYa = (iso: string) => {
  const h = (Date.now() - Date.parse(iso)) / 3_600_000;
  return h < 1 ? 'il y a moins d’1 h' : h < 24 ? `il y a ${Math.floor(h)} h` : fmtDate(iso);
};

/**
 * Onglet « Façades » de la Revue (HailandX §123, maquette validée par le fondateur) : l'agent vérifie chaque photo de façade
 * (client, vendeur ou livreur) en la comparant à la vue du ciel et à la façade déjà connue, puis l'accepte ou la rejette avec un
 * motif ; il tranche aussi les signalements « Ce n'est pas chez moi » (retirer la photo du livreur, ou la remettre).
 */
export const FacadesPanel: React.FC<Props> = ({ onOpenPoint, onCount }) => {
  const [filtre, setFiltre] = useState<Filtre>('a_verifier');
  const [liste, setListe] = useState<Facade[]>([]);
  const [compteSignalees, setCompteSignalees] = useState<number | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [choisiId, setChoisiId] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState(false);
  const [motif, setMotif] = useState('');
  const [grand, setGrand] = useState<string | null>(null);

  const recharger = useCallback(async () => {
    try {
      const [l, s] = await Promise.all([loadFacades(filtre), filtre === 'signalees' ? Promise.resolve(null) : loadFacades('signalees')]);
      setListe(l); setErreur(null);
      const nSig = filtre === 'signalees' ? l.length : s?.length ?? 0;
      setCompteSignalees(nSig);
      if (filtre === 'a_verifier') onCount?.(l.length + nSig);
    } catch (e) { setErreur(messageErreur(e)); }
  }, [filtre, onCount]);
  useEffect(() => { void recharger(); }, [recharger]);

  const choisi = liste.find((f) => f.id === choisiId) ?? liste[0] ?? null;
  useEffect(() => { setRefus(false); setMotif(''); }, [choisi?.id]);

  // Liens temporaires des trois images (photo, façade déjà connue, photo du client pour un signalement).
  const [urls, setUrls] = useState<{ photo: string | null; connue: string | null; client: string | null }>({ photo: null, connue: null, client: null });
  useEffect(() => {
    let vivant = true;
    setUrls({ photo: null, connue: null, client: null });
    if (!choisi) return;
    void Promise.all([photoUrl(choisi.photo), photoUrl(choisi.connue?.photo), photoUrl(choisi.photo_client)]).then(([photo, connue, client]) => { if (vivant) setUrls({ photo, connue, client }); });
    return () => { vivant = false; };
  }, [choisi]);

  const enAttente = !!choisi && choisi.statut === 'a_verifier';
  const signalement = choisi?.genre === 'signalement';

  async function decider(oui: boolean) {
    if (!choisi) return;
    setOccupe(true); setErreur(null);
    try {
      const m = motif.trim() || null;
      if (signalement) await deciderSignalement(choisi.id, oui, m);
      else await deciderPhoto(choisi.id, oui, oui ? null : m);
      setChoisiId(null); setRefus(false); setMotif('');
      await recharger();
    } catch (e) { setErreur(messageErreur(e)); await recharger(); }
    setOccupe(false);
  }

  // Raccourcis (maquette) : A accepter, R rejeter, ↓ / ↑ photo suivante ou précédente — jamais pendant la saisie d'un motif.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable)) return;
      if (!choisi || occupe) return;
      const i = liste.findIndex((f) => f.id === choisi.id);
      if (e.key === 'ArrowDown' && i < liste.length - 1) { e.preventDefault(); setChoisiId(liste[i + 1]!.id); }
      else if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); setChoisiId(liste[i - 1]!.id); }
      else if (!enAttente || signalement) return;
      else if (e.key === 'a') void decider(true);
      else if (e.key === 'r') setRefus(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const ciel = choisi ? vueDuCiel(choisi.adresse.lng, choisi.adresse.lat) : null;
  const auteur = choisi ? [choisi.auteur_nom, choisi.auteur_tel].filter(Boolean).join(' · ') : '';

  return (
    <div className="flex h-full min-h-0 flex-1 max-md:flex-col">
      <section aria-label="Photos de façade" className="flex w-[340px] shrink-0 flex-col border-r border-hx-line bg-hx-panel max-md:max-h-[40%] max-md:w-full max-md:border-b max-md:border-r-0">
        <div className="flex flex-wrap gap-1 border-b border-hx-line px-3.5 py-2.5">
          {FILTRES.map((f) => (
            <button key={f.id} type="button" onClick={() => { setFiltre(f.id); setChoisiId(null); }} aria-pressed={filtre === f.id} className={`h-[28px] rounded-md px-2.5 text-[12px] transition ${filtre === f.id ? 'bg-hx-hover font-semibold text-hx-text' : 'text-hx-dim hover:bg-hx-hover/40'}`}>
              {f.label}{filtre === f.id ? ` · ${liste.length}` : f.id === 'signalees' && compteSignalees ? ` · ${compteSignalees}` : ''}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {erreur && <div className="px-4 py-3 text-[12.5px] text-hx-bad">{erreur}</div>}
          {!erreur && liste.length === 0 && <div className="px-4 py-8 text-[13px] text-hx-faint">{filtre === 'a_verifier' ? 'Aucune photo à vérifier : elles arrivent quand un client, un vendeur ou un livreur photographie une façade.' : filtre === 'signalees' ? 'Aucun signalement.' : 'Rien ici.'}</div>}
          {liste.map((f) => (
            <button key={f.id} type="button" onClick={() => setChoisiId(f.id)} className={`flex w-full gap-3 border-b border-hx-line px-3.5 py-3 text-left transition hover:bg-hx-hover/30 ${choisi?.id === f.id ? 'border-l-2 border-l-hx-accent bg-hx-accent-soft' : ''}`}>
              <Vignette path={f.photo} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex justify-between gap-2 text-[11.5px]">
                  <span className={`font-semibold ${f.genre === 'signalement' ? 'text-hx-bad' : COULEUR[f.source]}`}>{f.genre === 'signalement' ? '« Ce n’est pas chez moi »' : LIBELLE_SOURCE[f.source]}</span>
                  <span className="shrink-0 text-hx-faint">{ilYa(f.created_at)}</span>
                </span>
                <span className="truncate text-[14px]">{titreFacade(f)}</span>
                <span className="truncate text-[12px] text-hx-dim">
                  {f.genre === 'signalement' ? `Photo de ${f.signalee?.par ?? 'un livreur'}${f.signalee?.quand ? `, ${fmtDate(f.signalee.quand)}` : ''}` : `Niveau ${f.adresse.level ?? 1} · ${f.source === 'livreur' ? 'prise au retrait' : f.source === 'vendeur' ? 'photo du vendeur' : 'photo du client'}`}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {choisi ? (
        <aside aria-label="Détail de la façade" className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-hx-panel p-[18px]">
          <div className="flex max-w-[980px] flex-col gap-4">
            <div>
              <div className="text-[11px] tracking-[0.08em] text-hx-faint">
                {signalement ? 'SIGNALEMENT · LA PHOTO DU LIVREUR NE MONTRERAIT PAS CETTE ADRESSE'
                  : choisi.source === 'livreur' ? 'PHOTO DE FAÇADE · PRISE PAR UN LIVREUR AU RETRAIT'
                  : choisi.source === 'vendeur' ? 'PHOTO DE FAÇADE · AJOUTÉE PAR LE VENDEUR (ADRESSE DE LA BOUTIQUE)'
                  : 'PHOTO DE FAÇADE · AJOUTÉE PAR LE CLIENT DANS « MES ADRESSES »'}
              </div>
              <div className="mt-1 text-[18px] font-semibold">{titreFacade(choisi)}{choisi.adresse.hailand_code ? ` · ${choisi.adresse.hailand_code}` : ''}</div>
              <div className="mt-1 text-[12.5px] text-hx-dim">
                {signalement ? 'Signalé par ' : ''}{auteur || 'Auteur inconnu'} · {fmtDate(choisi.created_at)} · adresse au {NIVEAU[choisi.adresse.level ?? 1] ?? `niveau ${choisi.adresse.level}`}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 max-md:grid-cols-1">
              <Image src={urls.photo} legende={signalement ? 'Photo signalée' : 'Photo à vérifier'} alerte={signalement} onOuvrir={setGrand} />
              <Image src={ciel} legende="Vue du ciel · point de l’adresse" onOuvrir={setGrand} vide="Vue du ciel indisponible (jeton Mapbox absent)." />
              {signalement
                ? <Image src={urls.client} legende="Photo du client" onOuvrir={setGrand} vide="Pas encore de photo du client. Il pourra en ajouter une si celle-ci est retirée." />
                : <Image src={urls.connue} legende={choisi.connue ? `Déjà connue · ${choisi.connue.source}, ${fmtDate(choisi.connue.quand)}` : 'Façade déjà connue'} onOuvrir={setGrand} vide="Aucune façade vérifiée pour cette adresse." />}
            </div>

            <dl className="m-0 grid grid-cols-[200px_1fr] gap-y-2 text-[13px] max-md:grid-cols-1">
              <dt className="text-hx-dim">Envoyée depuis</dt>
              <dd className="m-0">{signalement ? 'HailandX → Mes adresses (« Ce n’est pas chez moi »)' : choisi.source === 'livreur' ? 'Flotte → retrait du colis' : choisi.source === 'vendeur' ? 'HailandX Vendeur → Réglages → Adresse' : 'HailandX → Mes adresses'}</dd>
              {signalement && (<><dt className="text-hx-dim">Photo prise par</dt><dd className="m-0">{choisi.signalee?.par ?? 'Un livreur'}{choisi.signalee?.quand ? `, ${fmtDate(choisi.signalee.quand)}` : ''}{choisi.signalee?.releve ? ` · relevé ${choisi.signalee.releve === 'accepte' ? 'approuvé' : choisi.signalee.releve === 'refuse' ? 'refusé' : 'à vérifier'}` : ''}</dd></>)}
              <dt className="text-hx-dim">{enAttente ? 'Après la décision' : 'Décision'}</dt>
              <dd className="m-0">{enAttente
                ? (signalement ? 'Le client ne voit déjà plus cette photo. Retirer : elle reste masquée partout et le livreur est prévenu. La remettre : le client la revoit.' : 'Acceptée : « vérifiée » chez son auteur, et les livreurs la voient à l’arrivée. Rejetée : elle disparaît, l’auteur reçoit le motif.')
                : `${choisi.statut === 'acceptee' ? (signalement ? 'Photo retirée' : 'Acceptée') : choisi.statut === 'rejetee' ? (signalement ? 'Photo remise' : 'Rejetée') : 'Remplacée par une photo plus récente'}${choisi.decided_at ? ` le ${fmtDate(choisi.decided_at)}` : ''}`}</dd>
              {choisi.note && (<><dt className="text-hx-dim">Motif</dt><dd className="m-0 text-hx-bad">{choisi.note}</dd></>)}
            </dl>

            {erreur && <div className="text-[12.5px] text-hx-bad">{erreur}</div>}
            <div className="flex flex-wrap gap-2">
              {enAttente && !signalement && (
                <>
                  <button type="button" disabled={occupe} onClick={() => void decider(true)} className="h-[34px] rounded-lg bg-hx-accent px-3.5 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-40">Accepter la photo</button>
                  <button type="button" disabled={occupe} onClick={() => setRefus((v) => !v)} className="h-[34px] rounded-lg border border-hx-bad/50 px-3.5 text-[13px] text-hx-bad transition hover:bg-hx-bad/10">Rejeter…</button>
                </>
              )}
              {enAttente && signalement && (
                <>
                  <button type="button" disabled={occupe} onClick={() => void decider(true)} className="h-[34px] rounded-lg bg-hx-accent px-3.5 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-40">Le client a raison : retirer la photo</button>
                  <button type="button" disabled={occupe} onClick={() => void decider(false)} className="h-[34px] rounded-lg border border-hx-line2 px-3.5 text-[13px] transition hover:bg-hx-hover/40">La photo est juste : la remettre</button>
                </>
              )}
              <button type="button" onClick={() => onOpenPoint(choisi.adresse.lng, choisi.adresse.lat)} className="h-[34px] rounded-lg border border-hx-line2 px-3.5 text-[13px] transition hover:bg-hx-hover/40">Voir l’adresse sur la carte</button>
              {urls.photo && <button type="button" onClick={() => setGrand(urls.photo)} className="h-[34px] rounded-lg border border-hx-line2 px-3.5 text-[13px] transition hover:bg-hx-hover/40">Agrandir la photo</button>}
            </div>
            {enAttente && !signalement && !refus && (
              <p className="m-0 rounded-lg border border-hx-line px-3.5 py-3 text-[12.5px] text-hx-dim">
                Accepter : la photo devient la façade vérifiée de l’adresse. Rejeter (motif obligatoire, ex. « photo floue », « pas la bonne maison ») : elle disparaît chez son auteur, qui peut en reprendre une. Raccourcis : A accepter, R rejeter, ↓ suivante.
              </p>
            )}
            {refus && (
              <div className="flex flex-col gap-2 rounded-lg border border-hx-line p-3.5">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold">Motif du rejet <span className="font-normal text-hx-faint">(5 caractères au moins, montré à l’auteur)</span></span>
                  <textarea rows={3} autoFocus value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. Photo floue, la porte ne se voit pas." className="resize-none rounded-lg border border-hx-line2 bg-hx-base/60 px-3 py-2 text-[13px] outline-none focus:border-hx-accent" />
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setRefus(false); setMotif(''); }} className="h-9 rounded-lg border border-hx-line2 px-3.5 text-[13px]">Annuler</button>
                  <button type="button" disabled={occupe || motif.trim().length < 5} onClick={() => void decider(false)} className="h-9 flex-1 rounded-lg bg-hx-bad text-[13px] font-semibold text-white disabled:opacity-40">Confirmer le rejet</button>
                </div>
              </div>
            )}
          </div>
        </aside>
      ) : (
        <div className="flex flex-1 items-center justify-center text-[14px] text-hx-faint">Aucune photo.</div>
      )}

      {grand && (
        <div role="dialog" aria-modal="true" aria-label="Photo agrandie" className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6" onClick={() => setGrand(null)}>
          <img src={grand} alt="Photo agrandie" className="max-h-full max-w-full rounded-lg object-contain" />
          <button type="button" onClick={() => setGrand(null)} className="absolute right-4 top-4 h-10 rounded-lg bg-hx-panel px-3.5 text-[13px]">Fermer</button>
        </div>
      )}
    </div>
  );
};

/** Petite photo de la liste (lien temporaire). */
const Vignette: React.FC<{ path: string }> = ({ path }) => {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { let v = true; void photoUrl(path).then((u) => { if (v) setSrc(u); }); return () => { v = false; }; }, [path]);
  return src
    ? <img src={src} alt="" className="h-14 w-14 shrink-0 rounded-lg bg-hx-line2 object-cover" />
    : <span aria-hidden="true" className="h-14 w-14 shrink-0 rounded-lg bg-hx-line2" />;
};

/** Une des trois images du détail, cliquable pour l'agrandir. */
const Image: React.FC<{ src: string | null; legende: string; alerte?: boolean; vide?: string; onOuvrir: (s: string) => void }> = ({ src, legende, alerte, vide, onOuvrir }) => (
  <figure className="m-0 flex flex-col gap-1.5">
    {src
      ? <button type="button" onClick={() => onOuvrir(src)} className={`block h-[230px] overflow-hidden rounded-lg bg-hx-line2 ${alerte ? 'outline outline-2 outline-hx-bad' : ''}`} aria-label={`Agrandir : ${legende}`}><img src={src} alt={legende} className="h-full w-full object-cover" /></button>
      : <div className="flex h-[230px] items-center justify-center rounded-lg border border-dashed border-hx-line2 bg-hx-map p-4 text-center text-[12.5px] text-hx-dim">{vide ?? 'Chargement…'}</div>}
    <figcaption className="text-[12px] font-semibold">{legende}</figcaption>
  </figure>
);
