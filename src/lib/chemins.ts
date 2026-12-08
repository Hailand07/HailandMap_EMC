import { supabase } from './supabase';

/**
 * Chemins du dernier kilomètre (HailandX §104.6, lots DK1 à DK3) : Flotte enregistre, à chaque remise, le chemin du livreur
 * entre la fin de la route (là où l'itinéraire Mapbox s'arrête) et la porte du client. Ici, l'agent les vérifie : il les voit
 * avec les autres passages vers la même adresse, les affine, puis les certifie, les rejette (motif) ou les classe « porte au
 * bord de la route ». Le chemin certifié est proposé au livreur suivant, en pointillé jusqu'à la porte.
 */
export type Statut = 'a_verifier' | 'bord_de_route' | 'certifie' | 'rejete';
/** Point brut de Flotte : [lng, lat, instant (s), précision (m)]. */
export type PointBrut = [number, number, number, number];
export type LngLat = [number, number];

export interface Chemin {
  id: string;
  created_at: string;
  statut: Statut;
  courier_name: string | null;
  adresse: string | null;
  quartier: string | null;
  building_id: string | null;
  declaration_id: string | null;
  fin_route_lat: number; fin_route_lng: number;
  porte_lat: number; porte_lng: number;
  points: PointBrut[];
  nb_points: number;
  longueur_m: number;
  precision_moy_m: number | null;
  note: string | null;
  decided_at: string | null;
  points_certifies: LngLat[] | null;
  longueur_certifiee_m: number | null;
  passages: number;
  autres: { id: string; statut: Statut; points: (PointBrut | LngLat)[] }[];
}

export async function loadChemins(statut: Statut): Promise<Chemin[]> {
  const { data, error } = await supabase.rpc('fn_chemins', { p_statut: statut });
  if (error) throw error;
  return (data ?? []) as Chemin[];
}

export async function deciderChemin(id: string, statut: 'certifie' | 'rejete' | 'bord_de_route', points: LngLat[] | null, note: string | null): Promise<void> {
  const { error } = await supabase.rpc('fn_chemin_decider', { p_id: id, p_statut: statut, p_points: points, p_note: note });
  if (error) throw error;
}

/** Distance en mètres entre deux points [lng, lat] (même formule que la base : private.distance_m). */
export function distanceM(a: LngLat, b: LngLat): number {
  const r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r, dLng = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
export const longueurM = (pts: LngLat[]) => pts.slice(1).reduce((n, p, i) => n + distanceM(pts[i]!, p), 0);

/** Distance (m) d'un point à un segment, en projection locale (suffisant à l'échelle d'une ruelle). */
function ecartM(p: LngLat, a: LngLat, b: LngLat): number {
  const kx = 111320 * Math.cos((a[1] * Math.PI) / 180), ky = 110540;
  const [px, py, ax, ay, bx, by] = [p[0] * kx, p[1] * ky, a[0] * kx, a[1] * ky, b[0] * kx, b[1] * ky];
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Simplification de Douglas–Peucker : garde les virages, retire les points alignés (tolérance en mètres). */
export function simplifier(pts: LngLat[], toleranceM: number): LngLat[] {
  if (pts.length <= 2 || toleranceM <= 0) return pts.slice();
  let max = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = ecartM(pts[i]!, pts[0]!, pts[pts.length - 1]!); if (d > max) { max = d; idx = i; } }
  if (max <= toleranceM) return [pts[0]!, pts[pts.length - 1]!];
  return [...simplifier(pts.slice(0, idx + 1), toleranceM).slice(0, -1), ...simplifier(pts.slice(idx), toleranceM)];
}

export interface Reglages { precisionMaxM: number; toleranceM: number; finirALaPorte: boolean }
export const REGLAGES_DEFAUT: Reglages = { precisionMaxM: 25, toleranceM: 2, finirALaPorte: true };

/**
 * Chemin affiné à partir du brut : retire les points dont la précision GPS est pire que `precisionMaxM` (le premier et le dernier
 * sont toujours gardés), simplifie le tracé (`toleranceM`), et termine exactement à la porte enregistrée si demandé.
 */
export function affiner(c: Pick<Chemin, 'points' | 'porte_lat' | 'porte_lng'>, r: Reglages = REGLAGES_DEFAUT): LngLat[] {
  const brut = c.points;
  if (brut.length === 0) return [];
  const gardes = brut.filter((p, i) => i === 0 || i === brut.length - 1 || !(p[3] > 0) || p[3] <= r.precisionMaxM).map((p) => [p[0], p[1]] as LngLat);
  let pts = simplifier(gardes, r.toleranceM);
  if (r.finirALaPorte) {
    const porte: LngLat = [c.porte_lng, c.porte_lat];
    const dernier = pts[pts.length - 1]!;
    if (distanceM(dernier, porte) > 0.5) pts = distanceM(dernier, porte) < 3 ? [...pts.slice(0, -1), porte] : [...pts, porte];
  }
  return pts.map(([x, y]) => [Math.round(x * 1e7) / 1e7, Math.round(y * 1e7) / 1e7] as LngLat);
}

/** Message lisible pour une erreur de la base. */
export function messageErreur(e: unknown): string {
  const m = String((e as { message?: string })?.message ?? e ?? '');
  if (m.includes('MOTIF_DE_REFUS')) return 'Indiquez un motif d’au moins 10 caractères.';
  if (m.includes('RESERVE_AUX_AGENTS')) return 'Réservé aux agents HailandMap.';
  return m.replace(/^chemin : /, '') || 'Opération impossible : rien n’a été modifié.';
}
