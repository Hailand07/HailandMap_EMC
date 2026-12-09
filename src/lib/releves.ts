import { supabase } from './supabase';
import { lireFiche, type FicheLieu, type Usage } from './lieu';

/**
 * Relevés d'emplacement faits par les livreurs de la Flotte (HailandX §83–§84) : depuis que le client n'indique plus chez lui,
 * le livreur l'appelle pour les indications, puis à la porte relève la position, la photo de la façade et le nom de l'adresse.
 * L'agent approuve (adresse du client créée à la porte, rattachée seule si la porte tombe dans un bâtiment certifié) ou refuse.
 */
export interface Releve {
  id: string;
  created_at: string;
  status: 'a_verifier' | 'accepte' | 'refuse';
  lat: number;
  lng: number;
  label: 'Domicile' | 'Travail' | 'Autre';
  repere: string | null;
  facade_photo: string;
  note: string | null;
  decided_at: string | null;
  address_id: string | null;
  courier_name: string | null;
  quartier: string | null;
  commune: string | null;
  /** Fiche du lieu relevée par le livreur (§108) : type de lieu, cour, portail, couleur, bâtiments numérotés. Absente avant le 2026-12-09. */
  fiche: FicheLieu | null;
}

/** Relevés d'un état (lecture réservée aux agents par la base). */
export async function loadReleves(status: Releve['status']): Promise<Releve[]> {
  const { data, error } = await supabase.rpc('fn_releves', { p_status: status });
  if (error) throw error;
  return ((data ?? []) as Releve[]).map((r) => ({ ...r, fiche: lireFiche(r.fiche) }));
}

/** Lien temporaire vers la photo de la façade (stockage privé `hx-preuves`, lisible par les agents pour les relevés). */
export async function facadeUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('hx-preuves').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/** Approuve : renvoie l'identifiant de l'adresse du client (créée ou déjà enregistrée à moins de 15 m). */
export async function acceptReleve(id: string): Promise<string> {
  const { data, error } = await supabase.rpc('fn_releve_accepter', { p_survey: id });
  if (error) throw error;
  return data as string;
}

export async function refuseReleve(id: string, note: string): Promise<void> {
  const { error } = await supabase.rpc('fn_releve_refuser', { p_survey: id, p_note: note });
  if (error) throw error;
}

/** Pré-remplissage de la certification à partir de la fiche relevée (§108) : bâtiment du client (sinon le n° 1), étages, repère, contour. */
export interface PrefillReleve { buildingType: string; floorsCount: number; landmarkNote: string | null; contour: [number, number][] | null }
const TYPE: Record<Usage, string> = { habitation: 'R', commerce: 'C', mixte: 'M', bureau: 'A', autre: 'R' };
export function prefillDepuisReleve(r: Pick<Releve, 'fiche' | 'repere'>): PrefillReleve | null {
  const b = r.fiche?.batiments.find((x) => x.client) ?? r.fiche?.batiments[0];
  if (!b) return null;
  return { buildingType: TYPE[b.usage] ?? 'R', floorsCount: b.etages, landmarkNote: r.repere, contour: b.contour ?? null };
}
