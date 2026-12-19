import { supabase } from './supabase';
import { facadeUrl } from './releves';
import { DEFAULT_MAPBOX_TOKEN } from '../map/constants';

/**
 * Revue → Façades (HailandX §123) : photos de façade envoyées par les clients (« Mes adresses »), les vendeurs (adresse de la
 * boutique) et les livreurs (façade de la boutique au retrait), et signalements « Ce n'est pas chez moi » d'une photo de livreur.
 * Données : `fn_facades_revue`, décisions : `fn_facade_client_decider`, `fn_facade_signalement_decider` (base partagée).
 */
export type Filtre = 'a_verifier' | 'signalees' | 'acceptees' | 'rejetees';
export type Source = 'client' | 'vendeur' | 'livreur';

export interface Facade {
  id: string; genre: 'photo' | 'signalement'; statut: 'a_verifier' | 'acceptee' | 'rejetee' | 'remplacee';
  photo: string; note: string | null; created_at: string; decided_at: string | null;
  adresse: { id: string; quartier: string | null; commune: string | null; hailand_code: string | null; level: number | null; lat: number; lng: number };
  boutique: string | null; source: Source; auteur_nom: string | null; auteur_tel: string | null;
  connue: { photo: string; quand: string; source: string } | null;
  signalee: { par: string; quand: string; releve: string | null } | null;
  photo_client: string | null;
}

export async function loadFacades(filtre: Filtre): Promise<Facade[]> {
  const { data, error } = await supabase.rpc('fn_facades_revue', { p_filtre: filtre });
  if (error) throw error;
  return (data as Facade[] | null) ?? [];
}

export async function deciderPhoto(id: string, accepter: boolean, motif: string | null): Promise<void> {
  const { error } = await supabase.rpc('fn_facade_client_decider', { p_id: id, p_accepter: accepter, p_motif: motif });
  if (error) throw error;
}

export async function deciderSignalement(id: string, retirer: boolean, motif: string | null): Promise<void> {
  const { error } = await supabase.rpc('fn_facade_signalement_decider', { p_id: id, p_retirer: retirer, p_motif: motif });
  if (error) throw error;
}

/** Lien temporaire d'une photo du stockage privé (les agents lisent toutes les photos de façade). */
export const photoUrl = (path: string | null | undefined) => (path ? facadeUrl(path) : Promise.resolve(null));

/** Vue du ciel fixe (Mapbox satellite) centrée sur le point de l'adresse, ou null sans jeton. */
export function vueDuCiel(lng: number, lat: number, token = DEFAULT_MAPBOX_TOKEN): string | null {
  if (!token || !Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/pin-l+ff5a5f(${lng},${lat})/${lng},${lat},18.4,0/600x460@2x?access_token=${token}&attribution=false&logo=false`;
}

export const LIBELLE_SOURCE: Record<Source, string> = { client: 'Client · adresse', vendeur: 'Vendeur · boutique', livreur: 'Livreur · boutique' };

/** Titre court de la ligne (boutique, sinon quartier et commune). */
export function titreFacade(f: Pick<Facade, 'boutique' | 'adresse'>): string {
  const lieu = [f.adresse.quartier, f.adresse.commune].filter(Boolean).join(' · ') || 'Adresse sans quartier';
  return f.boutique ? `${f.boutique}${f.adresse.quartier ? ` · ${f.adresse.quartier}` : ''}` : lieu;
}

export function messageErreur(e: unknown): string {
  const m = String((e as { message?: string })?.message ?? e ?? '');
  if (/motif/.test(m)) return 'Indiquez un motif d’au moins 5 caractères.';
  if (/réservé/.test(m)) return 'Réservé aux agents HailandMap.';
  if (/déjà traité/.test(m)) return 'Déjà traitée par un autre agent : la liste est rechargée.';
  return m || 'Opération impossible : rien n’a été modifié.';
}
