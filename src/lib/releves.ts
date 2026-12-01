import { supabase } from './supabase';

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
}

/** Relevés d'un état (lecture réservée aux agents par la base). */
export async function loadReleves(status: Releve['status']): Promise<Releve[]> {
  const { data, error } = await supabase.rpc('fn_releves', { p_status: status });
  if (error) throw error;
  return (data ?? []) as Releve[];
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
