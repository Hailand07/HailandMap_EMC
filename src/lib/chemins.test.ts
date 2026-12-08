import { describe, expect, it } from 'vitest';
import { affiner, distanceM, longueurM, messageErreur, simplifier, type LngLat, type PointBrut } from './chemins';

const LNG = -13.5643, LAT = 9.692;
const nord = (m: number) => LAT + m / 111_195;
const est = (m: number) => LNG + m / (111_320 * Math.cos((LAT * Math.PI) / 180));

describe('chemins du dernier kilomètre (DK2)', () => {
  it('distance et longueur, comme la base', () => {
    expect(distanceM([LNG, nord(0)], [LNG, nord(47)])).toBeCloseTo(47, 0);
    expect(longueurM([[LNG, nord(0)], [LNG, nord(10)], [LNG, nord(30)]])).toBeCloseTo(30, 0);
  });
  it('simplification : retire les points alignés, garde le virage', () => {
    const l: LngLat[] = [[LNG, nord(0)], [LNG, nord(10)], [LNG, nord(20)], [est(15), nord(20)], [est(30), nord(20)]];
    expect(simplifier(l, 2)).toEqual([l[0], l[2], l[4]]);
  });
  it('affiner : points imprécis retirés (sauf premier et dernier), fin exacte à la porte', () => {
    const brut: PointBrut[] = [[LNG, nord(0), 1, 6], [est(9), nord(12), 2, 60], [LNG, nord(25), 3, 5], [LNG, nord(46), 4, 40]];
    const r = affiner({ points: brut, porte_lat: nord(47), porte_lng: LNG });
    expect(r.some((p) => p[0] === Math.round(est(9) * 1e7) / 1e7)).toBe(false);
    expect(r[r.length - 1]).toEqual([Math.round(LNG * 1e7) / 1e7, Math.round(nord(47) * 1e7) / 1e7]);
    expect(r[0]).toEqual([Math.round(LNG * 1e7) / 1e7, Math.round(nord(0) * 1e7) / 1e7]);
  });
  it('porte loin du dernier point : ajoutée à la fin', () => {
    const r = affiner({ points: [[LNG, nord(0), 1, 5], [LNG, nord(30), 2, 5]], porte_lat: nord(45), porte_lng: LNG });
    expect(r).toHaveLength(3);
  });
  it('messages d’erreur lisibles', () => {
    expect(messageErreur({ message: 'MOTIF_DE_REFUS' })).toMatch(/10 caractères/);
    expect(messageErreur({ message: 'chemin : déjà traité' })).toBe('déjà traité');
  });
});
