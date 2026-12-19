import { describe, expect, it } from 'vitest';
import { messageErreur, titreFacade, vueDuCiel } from './facades';

const adresse = { id: 'd', quartier: 'Kipé Dadia', commune: 'Ratoma', hailand_code: null, level: 2, lat: 9.6, lng: -13.6 };
describe('Revue → Façades', () => {
  it('titre : la boutique d’abord, sinon le quartier et la commune', () => {
    expect(titreFacade({ boutique: 'Kadi', adresse })).toBe('Kadi · Kipé Dadia');
    expect(titreFacade({ boutique: null, adresse })).toBe('Kipé Dadia · Ratoma');
    expect(titreFacade({ boutique: null, adresse: { ...adresse, quartier: null, commune: null } })).toBe('Adresse sans quartier');
  });
  it('vue du ciel seulement avec un jeton et un point', () => {
    expect(vueDuCiel(-13.6, 9.6, '')).toBeNull();
    expect(vueDuCiel(Number.NaN, 9.6, 'pk.x')).toBeNull();
    expect(vueDuCiel(-13.6, 9.6, 'pk.x')).toContain('-13.6,9.6');
  });
  it('messages lisibles', () => {
    expect(messageErreur(new Error('motif du rejet obligatoire (5 caractères au moins)'))).toMatch(/5 caractères/);
    expect(messageErreur(new Error('photo introuvable ou déjà traitée'))).toMatch(/autre agent/);
  });
});
