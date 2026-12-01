import React, { useCallback, useEffect, useState } from 'react';
import { acceptReleve, facadeUrl, loadReleves, refuseReleve, type Releve } from '../../lib/releves';
import type { Declaration } from '../../lib/attachment';
import { fmtDate } from '../common/status';

interface Props {
  declarations: Declaration[];
  onOpenPoint: (lng: number, lat: number) => void;
  /** Recharge les déclarations (l'adresse créée à l'approbation doit apparaître pour être certifiée). */
  onChanged: () => Promise<void> | void;
  /** Parcours existant « Certifier ce bâtiment » sur l'adresse créée. */
  onCertify: (declarationId: string) => void;
  onCount?: (n: number) => void;
}

type Filter = Releve['status'];

/**
 * Onglet « Relevés Flotte » de la Revue (HailandX §84) : les emplacements relevés par les livreurs à la remise, quand le client
 * avait été guidé par appel. L'agent regarde la façade et la porte sur la carte, puis approuve (adresse du client créée à la
 * porte ; niveau 3 tout de suite si la porte est dans un bâtiment certifié, sinon « Certifier ce bâtiment ») ou refuse avec un motif.
 */
export const RelevesPanel: React.FC<Props> = ({ declarations, onOpenPoint, onChanged, onCertify, onCount }) => {
  const [filter, setFilter] = useState<Filter>('a_verifier');
  const [list, setList] = useState<Releve[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState('');

  const reload = useCallback(async () => {
    try {
      const l = await loadReleves(filter);
      setList(l); setError(null);
      if (filter === 'a_verifier') onCount?.(l.length);
    } catch (e: any) { setError(e?.message || 'Relevés illisibles.'); }
  }, [filter, onCount]);
  useEffect(() => { void reload(); }, [reload]);

  const selected = list.find((r) => r.id === selectedId) ?? list[0] ?? null;
  useEffect(() => {
    setPhoto(null); setRefusing(false); setNote('');
    if (!selected) return;
    let live = true;
    void facadeUrl(selected.facade_photo).then((u) => { if (live) setPhoto(u); });
    return () => { live = false; };
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const address = selected?.address_id ? declarations.find((d) => d.id === selected.address_id) : undefined;

  async function approve() {
    if (!selected) return;
    setBusy(true); setError(null);
    try {
      await acceptReleve(selected.id);
      await onChanged();
      // Le relevé passe dans « Approuvés » : on le garde sélectionné pour enchaîner sur la certification si besoin.
      setSelectedId(selected.id);
      setFilter('accepte');
    } catch (e: any) { setError(e?.message || 'Approbation impossible : rien n’a été modifié.'); }
    setBusy(false);
  }
  async function refuse() {
    if (!selected) return;
    setBusy(true); setError(null);
    try { await refuseReleve(selected.id, note.trim()); await reload(); }
    catch (e: any) { setError(String(e?.message || '').includes('MOTIF_DE_REFUS') ? 'Indiquez un motif d’au moins 10 caractères.' : e?.message || 'Refus impossible.'); }
    setBusy(false);
  }

  return (
    <div className="flex h-full min-h-0 flex-1 max-md:flex-col">
      <section aria-label="Relevés des livreurs" className="flex w-[340px] shrink-0 flex-col border-r border-hx-line bg-hx-panel max-md:max-h-[40%] max-md:w-full max-md:border-b max-md:border-r-0">
        <div className="flex gap-1 border-b border-hx-line px-3.5 py-2.5">
          {(['a_verifier', 'accepte', 'refuse'] as Filter[]).map((f) => (
            <button key={f} type="button" onClick={() => { setFilter(f); setSelectedId(null); }} aria-pressed={filter === f} className={`h-[28px] rounded-md px-2.5 text-[12px] transition ${filter === f ? 'bg-hx-hover font-semibold text-hx-text' : 'text-hx-dim hover:bg-hx-hover/40'}`}>
              {f === 'a_verifier' ? `À vérifier${filter === f ? ` · ${list.length}` : ''}` : f === 'accepte' ? 'Approuvés' : 'Refusés'}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {error && <div className="px-4 py-3 text-[12.5px] text-hx-bad">{error}</div>}
          {!error && list.length === 0 && <div className="px-4 py-8 text-[13px] text-hx-faint">{filter === 'a_verifier' ? 'Aucun relevé à vérifier.' : 'Aucun relevé.'}</div>}
          {list.map((r) => (
            <button key={r.id} type="button" onClick={() => setSelectedId(r.id)} className={`flex w-full flex-col gap-1 border-b border-hx-line px-3.5 py-3 text-left transition hover:bg-hx-hover/30 ${selected?.id === r.id ? 'border-l-2 border-l-hx-accent bg-hx-accent-soft' : ''}`}>
              <div className="flex justify-between text-[11.5px]"><span className="font-semibold text-hx-warn">{r.label.toUpperCase()}</span><span className="text-hx-faint">{fmtDate(r.created_at)}</span></div>
              <div className="text-[14px]">{[r.quartier, r.commune].filter(Boolean).join(', ') || 'Quartier non identifié'}</div>
              <div className="text-[12px] text-hx-dim">Relevé par {r.courier_name || 'un livreur'}</div>
            </button>
          ))}
        </div>
      </section>

      {selected ? (
        <aside aria-label="Détail du relevé" className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-hx-panel p-[18px]">
          <div className="flex max-w-[560px] flex-col gap-4">
            <div>
              <div className="text-[11px] tracking-[0.08em] text-hx-faint">RELEVÉ PAR LE LIVREUR À LA REMISE</div>
              <div className="mt-1 text-[18px] font-semibold">{selected.label} · {[selected.quartier, selected.commune].filter(Boolean).join(', ') || 'quartier non identifié'}</div>
              <div className="mt-1 font-mono text-[12px] text-hx-dim">{selected.lat.toFixed(6)}, {selected.lng.toFixed(6)}</div>
            </div>
            {photo
              ? <a href={photo} target="_blank" rel="noopener noreferrer"><img src={photo} alt="Façade relevée par le livreur" className="max-h-[320px] w-full rounded-lg border border-hx-line object-cover" /></a>
              : <div className="flex h-[180px] items-center justify-center rounded-lg border border-hx-line text-[12.5px] text-hx-faint">Photo de la façade…</div>}
            <dl className="m-0 grid grid-cols-[150px_1fr] gap-y-2 text-[13px]">
              <dt className="text-hx-dim">Nom de l’adresse</dt><dd className="m-0">{selected.label}</dd>
              {selected.repere && (<><dt className="text-hx-dim">Repère</dt><dd className="m-0">{selected.repere}</dd></>)}
              <dt className="text-hx-dim">Livreur</dt><dd className="m-0">{selected.courier_name || '—'}</dd>
              <dt className="text-hx-dim">Relevé le</dt><dd className="m-0">{fmtDate(selected.created_at)}</dd>
              {selected.decided_at && (<><dt className="text-hx-dim">Décidé le</dt><dd className="m-0">{fmtDate(selected.decided_at)}</dd></>)}
              {selected.note && (<><dt className="text-hx-dim">Motif du refus</dt><dd className="m-0 text-hx-bad">{selected.note}</dd></>)}
            </dl>
            <div className="flex flex-wrap gap-2">
              {selected.status === 'a_verifier' && (
                <>
                  <button type="button" disabled={busy} onClick={approve} className="h-[34px] rounded-lg bg-hx-accent px-3.5 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-40">Approuver le relevé</button>
                  <button type="button" disabled={busy} onClick={() => setRefusing((v) => !v)} className="h-[34px] rounded-lg border border-hx-bad/50 px-3.5 text-[13px] text-hx-bad transition hover:bg-hx-bad/10">Refuser…</button>
                </>
              )}
              <button type="button" onClick={() => onOpenPoint(selected.lng, selected.lat)} className="h-[34px] rounded-lg border border-hx-line2 px-3.5 text-[13px] transition hover:bg-hx-hover/40">Voir la porte sur la carte</button>
            </div>
            {selected.status === 'a_verifier' && !refusing && (
              <p className="m-0 rounded-lg border border-hx-line px-3.5 py-3 text-[12.5px] text-hx-dim">
                Approuver crée l’adresse « {selected.label} » du client à cette porte. Si la porte est dans un bâtiment certifié, l’adresse y est rattachée aussitôt (niveau 3) ;
                sinon, certifiez le bâtiment juste après. Le client est prévenu : la prochaine fois, le livreur vient sans indications.
              </p>
            )}
            {refusing && (
              <div className="flex flex-col gap-2 rounded-lg border border-hx-line p-3.5">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold">Motif du refus <span className="font-normal text-hx-faint">(10 caractères au moins)</span></span>
                  <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. photo floue, la porte n’est pas identifiable." className="resize-none rounded-lg border border-hx-line2 bg-hx-base/60 px-3 py-2 text-[13px] outline-none focus:border-hx-accent" />
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setRefusing(false); setNote(''); }} className="h-9 rounded-lg border border-hx-line2 px-3.5 text-[13px]">Annuler</button>
                  <button type="button" disabled={busy || note.trim().length < 10} onClick={refuse} className="h-9 flex-1 rounded-lg bg-hx-bad text-[13px] font-semibold text-white disabled:opacity-40">Confirmer le refus</button>
                </div>
              </div>
            )}
            {selected.address_id && (() => {
              const d = address;
              const id = selected.address_id;
              return (
                <div className={`rounded-lg border p-3.5 text-[13px] ${d?.certified_building_id ? 'border-hx-ok/40 bg-hx-ok/5' : 'border-hx-warn/40 bg-hx-warn/5'}`}>
                  <div className={`font-semibold ${d?.certified_building_id ? 'text-hx-ok' : 'text-hx-warn'}`}>{d?.certified_building_id ? 'Adresse du client rattachée au bâtiment certifié (niveau 3)' : 'Adresse du client créée : bâtiment à certifier'}</div>
                  {d && <div className="mt-1 font-mono text-[12px] text-hx-dim">{d.hailand_code}</div>}
                  {!d?.certified_building_id && <button type="button" onClick={() => onCertify(id)} className="mt-3 h-[32px] rounded-lg bg-hx-accent px-3 text-[12.5px] font-semibold text-white">Certifier ce bâtiment (niveau 3)</button>}
                </div>
              );
            })()}
          </div>
        </aside>
      ) : (
        <div className="flex flex-1 items-center justify-center text-[14px] text-hx-faint">Aucun relevé.</div>
      )}
    </div>
  );
};
