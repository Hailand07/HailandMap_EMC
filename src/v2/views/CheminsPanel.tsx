import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Building } from '../../types';
import { affiner, deciderChemin, loadChemins, longueurM, messageErreur, REGLAGES_DEFAUT, type Chemin, type LngLat, type Reglages, type Statut } from '../../lib/chemins';
import { fmtDate } from '../common/status';

interface Props {
  buildings: Building[];
  onOpenPoint: (lng: number, lat: number) => void;
  onCount?: (n: number) => void;
}

const FILTRES: { id: Statut; label: string }[] = [
  { id: 'a_verifier', label: 'À vérifier' }, { id: 'bord_de_route', label: 'Bord de route' }, { id: 'certifie', label: 'Certifiés' }, { id: 'rejete', label: 'Rejetés' },
];
const ringOf = (g: any): [number, number][] => ((g?.type === 'Polygon' ? g.coordinates?.[0] : g?.type === 'MultiPolygon' ? g.coordinates?.[0]?.[0] : null) as [number, number][]) ?? [];

/**
 * Onglet « Chemins » de la Revue (HailandX §104.6, lot DK2) : le chemin du livreur entre la fin de la route et la porte, collecté
 * par Flotte à la remise. L'agent le compare aux autres passages vers la même adresse, l'affine (points imprécis retirés, tracé
 * simplifié) et le certifie — il sera proposé en pointillé au livreur suivant —, ou le classe « porte au bord de la route », ou le rejette.
 */
export const CheminsPanel: React.FC<Props> = ({ buildings, onOpenPoint, onCount }) => {
  const [filtre, setFiltre] = useState<Statut>('a_verifier');
  const [liste, setListe] = useState<Chemin[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [choisiId, setChoisiId] = useState<string | null>(null);
  const [reglages, setReglages] = useState<Reglages>(REGLAGES_DEFAUT);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState(false);
  const [motif, setMotif] = useState('');

  const recharger = useCallback(async () => {
    try {
      const l = await loadChemins(filtre);
      setListe(l); setErreur(null);
      if (filtre === 'a_verifier') onCount?.(l.length);
    } catch (e) { setErreur(messageErreur(e)); }
  }, [filtre, onCount]);
  useEffect(() => { void recharger(); }, [recharger]);

  const choisi = liste.find((c) => c.id === choisiId) ?? liste[0] ?? null;
  useEffect(() => { setRefus(false); setMotif(''); setReglages(REGLAGES_DEFAUT); }, [choisi?.id]);
  const affine: LngLat[] = useMemo(() => (choisi ? (choisi.points_certifies ?? affiner(choisi, reglages)) : []), [choisi, reglages]);

  async function decider(statut: 'certifie' | 'rejete' | 'bord_de_route') {
    if (!choisi) return;
    setOccupe(true); setErreur(null);
    try { await deciderChemin(choisi.id, statut, statut === 'certifie' ? affine : null, statut === 'rejete' ? motif.trim() : null); setChoisiId(null); await recharger(); }
    catch (e) { setErreur(messageErreur(e)); }
    setOccupe(false);
  }
  const modifiable = choisi && (choisi.statut === 'a_verifier' || choisi.statut === 'bord_de_route');

  return (
    <div className="flex h-full min-h-0 flex-1 max-md:flex-col">
      <section aria-label="Chemins collectés" className="flex w-[340px] shrink-0 flex-col border-r border-hx-line bg-hx-panel max-md:max-h-[40%] max-md:w-full max-md:border-b max-md:border-r-0">
        <div className="flex flex-wrap gap-1 border-b border-hx-line px-3.5 py-2.5">
          {FILTRES.map((f) => (
            <button key={f.id} type="button" onClick={() => { setFiltre(f.id); setChoisiId(null); }} aria-pressed={filtre === f.id} className={`h-[28px] rounded-md px-2.5 text-[12px] transition ${filtre === f.id ? 'bg-hx-hover font-semibold text-hx-text' : 'text-hx-dim hover:bg-hx-hover/40'}`}>
              {f.label}{filtre === f.id ? ` · ${liste.length}` : ''}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {erreur && <div className="px-4 py-3 text-[12.5px] text-hx-bad">{erreur}</div>}
          {!erreur && liste.length === 0 && <div className="px-4 py-8 text-[13px] text-hx-faint">{filtre === 'a_verifier' ? 'Aucun chemin à vérifier : ils arrivent à chaque remise faite avec Flotte.' : 'Aucun chemin.'}</div>}
          {liste.map((c) => (
            <button key={c.id} type="button" onClick={() => setChoisiId(c.id)} className={`flex w-full flex-col gap-1 border-b border-hx-line px-3.5 py-3 text-left transition hover:bg-hx-hover/30 ${choisi?.id === c.id ? 'border-l-2 border-l-hx-accent bg-hx-accent-soft' : ''}`}>
              <div className="flex justify-between text-[11.5px]"><span className="font-semibold text-hx-warn">{c.longueur_m} m · {c.nb_points} points</span><span className="text-hx-faint">{fmtDate(c.created_at)}</span></div>
              <div className="text-[14px]">{c.adresse || 'Adresse sans nom'}{c.quartier ? ` · ${c.quartier}` : ''}</div>
              <div className="text-[12px] text-hx-dim">{c.courier_name || 'Un livreur'} · {c.passages} passage{c.passages > 1 ? 's' : ''} vers cette adresse</div>
            </button>
          ))}
        </div>
      </section>

      {choisi ? (
        <aside aria-label="Détail du chemin" className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-hx-panel p-[18px]">
          <div className="flex max-w-[680px] flex-col gap-4">
            <div>
              <div className="text-[11px] tracking-[0.08em] text-hx-faint">DE LA FIN DE LA ROUTE À LA PORTE · COLLECTÉ PAR FLOTTE À LA REMISE</div>
              <div className="mt-1 text-[18px] font-semibold">{choisi.adresse || 'Adresse sans nom'}{choisi.quartier ? ` · ${choisi.quartier}` : ''}</div>
              <div className="mt-1 text-[12.5px] text-hx-dim">{choisi.courier_name || 'Un livreur'} · {fmtDate(choisi.created_at)} · précision moyenne {choisi.precision_moy_m != null ? `${Math.round(choisi.precision_moy_m)} m` : '—'}{choisi.building_id ? ' · bâtiment certifié' : ''}</div>
            </div>
            <Plan chemin={choisi} affine={affine} buildings={buildings} />
            <div className="flex flex-wrap gap-3 text-[11.5px] text-hx-dim">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#9aa3b8]" />chemin brut (rouge : imprécis)</span>
              <span className="flex items-center gap-1.5"><span className="h-1 w-4 rounded bg-[#3dd68c]" />chemin {choisi.statut === 'certifie' ? 'certifié' : 'affiné'}</span>
              <span className="flex items-center gap-1.5"><span className="h-1 w-4 rounded bg-[#b28cf0]" />autres passages</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 bg-[#f5b83d]" />fin de la route</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#ff5a5f]" />porte</span>
            </div>
            <dl className="m-0 grid grid-cols-[180px_1fr] gap-y-2 text-[13px]">
              <dt className="text-hx-dim">Chemin parcouru</dt><dd className="m-0">{choisi.longueur_m} m · {choisi.nb_points} points</dd>
              <dt className="text-hx-dim">{choisi.statut === 'certifie' ? 'Chemin certifié' : 'Chemin affiné'}</dt><dd className="m-0">{Math.round(choisi.longueur_certifiee_m ?? longueurM(affine))} m · {affine.length} points</dd>
              <dt className="text-hx-dim">Passages vers l’adresse</dt><dd className="m-0">{choisi.passages} (confiance plus grande à chaque passage concordant)</dd>
              {choisi.decided_at && (<><dt className="text-hx-dim">Décidé le</dt><dd className="m-0">{fmtDate(choisi.decided_at)}</dd></>)}
              {choisi.note && (<><dt className="text-hx-dim">Note</dt><dd className={`m-0 ${choisi.statut === 'rejete' ? 'text-hx-bad' : ''}`}>{choisi.note}</dd></>)}
            </dl>
            {modifiable && (
              <div className="flex flex-col gap-3 rounded-lg border border-hx-line p-3.5 text-[13px]">
                <div className="font-semibold">Affiner avant de certifier</div>
                <label className="flex items-center gap-3"><span className="w-[220px] text-hx-dim">Retirer les points moins précis que</span>
                  <input type="range" min={8} max={60} step={1} value={reglages.precisionMaxM} onChange={(e) => setReglages({ ...reglages, precisionMaxM: Number(e.target.value) })} className="flex-1" /><span className="w-12 text-right">{reglages.precisionMaxM} m</span></label>
                <label className="flex items-center gap-3"><span className="w-[220px] text-hx-dim">Lisser le tracé (tolérance)</span>
                  <input type="range" min={0} max={8} step={0.5} value={reglages.toleranceM} onChange={(e) => setReglages({ ...reglages, toleranceM: Number(e.target.value) })} className="flex-1" /><span className="w-12 text-right">{reglages.toleranceM} m</span></label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={reglages.finirALaPorte} onChange={(e) => setReglages({ ...reglages, finirALaPorte: e.target.checked })} />Finir exactement à la porte enregistrée</label>
              </div>
            )}
            {erreur && <div className="text-[12.5px] text-hx-bad">{erreur}</div>}
            <div className="flex flex-wrap gap-2">
              {modifiable && (
                <>
                  <button type="button" disabled={occupe || affine.length < 2} onClick={() => void decider('certifie')} className="h-[34px] rounded-lg bg-hx-accent px-3.5 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-40">Certifier ce chemin</button>
                  {choisi.statut !== 'bord_de_route' && <button type="button" disabled={occupe} onClick={() => void decider('bord_de_route')} className="h-[34px] rounded-lg border border-hx-line2 px-3.5 text-[13px] transition hover:bg-hx-hover/40">Porte au bord de la route</button>}
                  <button type="button" disabled={occupe} onClick={() => setRefus((v) => !v)} className="h-[34px] rounded-lg border border-hx-bad/50 px-3.5 text-[13px] text-hx-bad transition hover:bg-hx-bad/10">Rejeter…</button>
                </>
              )}
              <button type="button" onClick={() => onOpenPoint(choisi.porte_lng, choisi.porte_lat)} className="h-[34px] rounded-lg border border-hx-line2 px-3.5 text-[13px] transition hover:bg-hx-hover/40">Voir la porte sur la carte</button>
            </div>
            {modifiable && !refus && (
              <p className="m-0 rounded-lg border border-hx-line px-3.5 py-3 text-[12.5px] text-hx-dim">
                Certifier enregistre le chemin affiné (le chemin brut reste conservé). À la prochaine livraison à cette adresse, le livreur et le client
                verront l’itinéraire de la route, puis ce chemin en pointillé jusqu’à la porte. « Porte au bord de la route » : rien à ajouter à l’itinéraire.
              </p>
            )}
            {refus && (
              <div className="flex flex-col gap-2 rounded-lg border border-hx-line p-3.5">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold">Motif du rejet <span className="font-normal text-hx-faint">(10 caractères au moins)</span></span>
                  <textarea rows={3} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. GPS trop imprécis, le livreur a fait demi-tour." className="resize-none rounded-lg border border-hx-line2 bg-hx-base/60 px-3 py-2 text-[13px] outline-none focus:border-hx-accent" />
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setRefus(false); setMotif(''); }} className="h-9 rounded-lg border border-hx-line2 px-3.5 text-[13px]">Annuler</button>
                  <button type="button" disabled={occupe || motif.trim().length < 10} onClick={() => void decider('rejete')} className="h-9 flex-1 rounded-lg bg-hx-bad text-[13px] font-semibold text-white disabled:opacity-40">Confirmer le rejet</button>
                </div>
              </div>
            )}
          </div>
        </aside>
      ) : (
        <div className="flex flex-1 items-center justify-center text-[14px] text-hx-faint">Aucun chemin.</div>
      )}
    </div>
  );
};

/** Plan schématique (SVG, sans fond de carte ni jeton) : bâtiments du registre autour, chemin brut, affiné, autres passages. */
const Plan: React.FC<{ chemin: Chemin; affine: LngLat[]; buildings: Building[] }> = ({ chemin, affine, buildings }) => {
  const scene = useMemo(() => {
    const tous: LngLat[] = [...chemin.points.map((p) => [p[0], p[1]] as LngLat), [chemin.fin_route_lng, chemin.fin_route_lat], [chemin.porte_lng, chemin.porte_lat], ...affine];
    const lng0 = tous.reduce((n, p) => n + p[0], 0) / tous.length, lat0 = tous.reduce((n, p) => n + p[1], 0) / tous.length;
    const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
    const m = (p: LngLat): [number, number] => [(p[0] - lng0) * kx, -(p[1] - lat0) * ky];
    const ext = Math.max(25, ...tous.map((p) => Math.max(Math.abs(m(p)[0]), Math.abs(m(p)[1])))) * 1.25;
    const ligne = (pts: LngLat[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${m(p)[0].toFixed(1)} ${m(p)[1].toFixed(1)}`).join('');
    const proches = buildings.map((b) => ringOf(b.geom)).filter((r) => r.length > 2 && r.some((p) => { const [x, y] = m(p); return Math.abs(x) < ext * 1.5 && Math.abs(y) < ext; })).slice(0, 200);
    return { m, ext, ligne, proches };
  }, [chemin, affine, buildings]);
  const { m, ext, ligne, proches } = scene;
  const w = ext * 3, h = ext * 2, s = ext / 60;
  return (
    <svg viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} className="h-[340px] w-full rounded-lg border border-hx-line bg-hx-map" role="img" aria-label="Plan du chemin entre la fin de la route et la porte">
      {proches.map((r, i) => <path key={i} d={`${ligne(r)}Z`} fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.22)" strokeWidth={0.6 * s} />)}
      {chemin.autres.map((a) => <path key={a.id} d={ligne(a.points.map((p) => [p[0], p[1]] as LngLat))} fill="none" stroke="#b28cf0" strokeOpacity={0.55} strokeWidth={1.6 * s} strokeLinecap="round" strokeLinejoin="round" />)}
      <path d={ligne(chemin.points.map((p) => [p[0], p[1]] as LngLat))} fill="none" stroke="#9aa3b8" strokeOpacity={0.6} strokeWidth={1.2 * s} strokeDasharray={`${2 * s} ${2 * s}`} />
      {chemin.points.map((p, i) => <circle key={i} cx={m([p[0], p[1]])[0]} cy={m([p[0], p[1]])[1]} r={1.6 * s} fill={p[3] > 25 ? '#ff5a5f' : '#9aa3b8'} />)}
      <path d={ligne(affine)} fill="none" stroke="#3dd68c" strokeWidth={2.6 * s} strokeLinecap="round" strokeLinejoin="round" />
      <rect x={m([chemin.fin_route_lng, chemin.fin_route_lat])[0] - 3 * s} y={m([chemin.fin_route_lng, chemin.fin_route_lat])[1] - 3 * s} width={6 * s} height={6 * s} fill="#f5b83d" />
      <circle cx={m([chemin.porte_lng, chemin.porte_lat])[0]} cy={m([chemin.porte_lng, chemin.porte_lat])[1]} r={3.6 * s} fill="#ff5a5f" stroke="#fff" strokeWidth={0.8 * s} />
      <text x={-w / 2 + 6 * s} y={h / 2 - 6 * s} fill="rgba(255,255,255,0.5)" fontSize={3.6 * s}>{Math.round(ext * 2)} m de haut</text>
    </svg>
  );
};
