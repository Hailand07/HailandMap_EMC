/**
 * Test de bout en bout de HailandMap (navigateur réel, base simulée).
 *
 *   npm run test:e2e
 *
 * - La base Supabase est SIMULÉE (requêtes interceptées) : aucune lecture ni écriture réelle.
 * - Les parcours qui utilisent la carte demandent `VITE_MAPBOX_ACCESS_TOKEN` (jeton public) et un accès réseau à Mapbox ;
 *   sans jeton ils sont ignorés et le dit clairement.
 * - Navigateur : variable CHROMIUM_PATH, sinon /opt/pw-browsers/chromium (cloud), sinon celui de Playwright.
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const PORT = Number(process.env.E2E_PORT || 3114);
const BASE = `http://127.0.0.1:${PORT}/`;
const HAS_TOKEN = Boolean(process.env.VITE_MAPBOX_ACCESS_TOKEN);
const AGENT_ID = '3f9a21c4-7d58-4e0b-b1a6-2c84d0e57f19';
// Une concession déjà au registre, à Coleah Domino (sert de point d'arrivée sur la carte).
const FIXTURE = {
  id: 'fx-cr003', hailand_code: 'GN-Z4530-CR003', zone_code: 'Z4530', building_type: 'R', has_courtyard: true, parent_building_id: null,
  floor_count: 0, unit_count: 1, status: 'actif', is_validated: true, commune: 'Matam', quartier: 'Coleah Domino',
  geom: { type: 'Polygon', coordinates: [[[-13.6777, 9.5306], [-13.6773, 9.5306], [-13.6773, 9.5309], [-13.6777, 9.5309], [-13.6777, 9.5306]]] },
  courtyard_geom: null, centroid: { type: 'Point', coordinates: [-13.6775, 9.53075] }, created_at: '2026-09-16T00:00:00Z',
};

const DECLARATION = {
  id: 'd0000000-0000-4000-8000-000000000001', user_id: 'u1', detected_level: 2, hailand_code: 'GN-CKY-01-03-008-0042',
  gps_point: { type: 'Point', coordinates: [-13.6762, 9.5316] }, anchor_point: { type: 'Point', coordinates: [-13.6762, 9.5316] },
  osm_polygon_geom: null, commune_id: 'com-matam', quartier_id: 'qtr-osm-5567222', admin_source: 'quartier',
  declared_label: 'Chez Mariama', declared_building_type: 'R', declared_floor_count: 1, declared_units_per_floor: 2,
  declared_landmark: 'Derrière la mosquée', declared_note: null, location_floor: null, location_door: null,
  certification_requested_at: '2026-10-05T10:00:00Z', certified_building_id: null, unit_id: null, link_method: null, linked_at: null,
  created_at: '2026-10-05T09:00:00Z',
};
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};
const skip = (name, why) => {
  results.push({ name, ok: true, skipped: true });
  console.log(`- ${name} (ignoré : ${why})`);
};

function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const root = '/opt/pw-browsers';
  if (existsSync(root)) {
    const dir = readdirSync(root).find((d) => d.startsWith('chromium-'));
    if (dir && existsSync(`${root}/${dir}/chrome-linux/chrome`)) return `${root}/${dir}/chrome-linux/chrome`;
    if (existsSync(`${root}/chromium`)) return `${root}/chromium`;
  }
  return undefined;
}

async function startServer() {
  const proc = spawn('npx', ['vite', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], { stdio: 'pipe', env: process.env, detached: true });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('le serveur de développement ne démarre pas')), 60000);
    proc.stdout.on('data', (d) => { if (String(d).includes('Local:')) { clearTimeout(t); resolve(); } });
    proc.on('exit', (c) => reject(new Error(`serveur arrêté (${c})`)));
  });
  return proc;
}

/** Simule Supabase : authentification par code, table des agents, lecture du registre. */
async function mockSupabase(page, { agent = 'admin', registry = 'ok', writes = [], declarations = [] } = {}) {
  await page.route('**/auth/v1/settings', (r) => r.fulfill({ json: { external: { email: true, phone: true } } }));
  await page.route('**/auth/v1/otp', (r) => r.fulfill({ json: {} }));
  await page.route('**/auth/v1/verify', (r) =>
    r.fulfill({ json: { access_token: 'a.b.c', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: { id: AGENT_ID, aud: 'authenticated', role: 'authenticated', phone: '224600000000', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } } }),
  );
  await page.route('**/rest/v1/agents*', (r) =>
    agent === 'admin'
      ? r.fulfill({ json: { role: 'admin', active: true } })
      : r.fulfill({ status: 406, json: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } }),
  );
  await page.route('**/rest/v1/**', async (r) => {
    const req = r.request();
    const table = req.url().split('/rest/v1/')[1].split(/[?/]/)[0];
    // Les fonctions de lecture (listes de la Revue) passent par POST /rpc : ce ne sont pas des écritures.
    if (table === 'rpc' && /^rpc\/(fn_releves|fn_chemins|fn_facades_revue|fn_pending_revisions|fn_building_revisions)\b/.test(req.url().split('/rest/v1/')[1])) return r.fulfill({ json: [] });
    if (req.method() !== 'GET') {
      writes.push({ method: req.method(), table: table === 'rpc' ? req.url().split('/rest/v1/')[1].split('?')[0] : table, body: req.postData() || '' });
      return r.fulfill({ status: 201, json: [] });
    }
    if (table === 'agents') return r.fallback();
    if (registry === 'down' && table === 'buildings') return r.abort();
    if (table === 'buildings' && registry === 'one') return r.fulfill({ json: [FIXTURE] });
    if (table === 'declarations') return r.fulfill({ json: declarations });
    return r.fulfill({ json: [] });
  });
}

async function login(page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('6XX XX XX XX').waitFor({ timeout: 15000 });
  await page.getByPlaceholder('6XX XX XX XX').fill('600000000');
  await page.getByRole('button', { name: /Recevoir le code/ }).click();
  await page.getByText('Entrez le code reçu').waitFor({ timeout: 25000 });
  await page.getByLabel('Chiffre 1').click();
  await page.keyboard.type('123456', { delay: 40 });
}

async function main() {
  const server = await startServer();
  const browser = await chromium.launch({ executablePath: chromiumPath(), args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    // 1. Ouverture et connexion
    {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      await mockSupabase(page, { agent: 'none' });
      await page.goto(BASE, { waitUntil: 'domcontentloaded' });
      check('écran d’ouverture affiché', await page.getByText('L’atelier cadastral de l’adressage en Guinée').isVisible({ timeout: 5000 }).catch(() => false));
      await page.getByPlaceholder('6XX XX XX XX').waitFor({ timeout: 15000 });
      check('connexion : le téléphone est proposé en premier', (await page.getByRole('tab', { name: 'Téléphone' }).getAttribute('aria-selected')) === 'true');
      await page.getByPlaceholder('6XX XX XX XX').fill('600000000');
      await page.getByRole('button', { name: /Recevoir le code/ }).click();
      await page.getByText('Entrez le code reçu').waitFor({ timeout: 25000 });
      check('code : six cases de saisie', (await page.getByLabel(/^Chiffre \d$/).count()) === 6);
      await page.getByLabel('Chiffre 1').click();
      await page.keyboard.type('123456', { delay: 40 });
      await page.getByText('Compte non autorisé').waitFor({ timeout: 25000 }).catch(async (e) => { console.log('TEXTE PAGE:', (await page.locator('body').innerText()).slice(0, 400)); throw e; });
      check('compte absent de la table des agents : « Compte non autorisé »', true);
      check('l’identifiant du compte est affiché', await page.getByText(AGENT_ID).isVisible());
      await page.context().close();
    }

    // 1b. Lien ouvert depuis WhatsApp (navigateur intégré sur iPhone) : avertissement dès l'ouverture ; dans Safari, aucun
    {
      const WEBVIEW_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
      const SAFARI_IOS = `${WEBVIEW_IOS.replace('Mobile/15E148', 'Version/17.4 Mobile/15E148')} Safari/604.1`;
      for (const [name, userAgent, expected] of [['WhatsApp (navigateur intégré)', WEBVIEW_IOS, true], ['Safari', SAFARI_IOS, false]]) {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent });
        const page = await ctx.newPage();
        await mockSupabase(page, { agent: 'none' });
        await page.goto(BASE, { waitUntil: 'domcontentloaded' });
        await page.getByPlaceholder('6XX XX XX XX').waitFor({ timeout: 15000 });
        const shown = await page.getByRole('alert', { name: 'Ouvrir dans le navigateur' }).isVisible().catch(() => false);
        check(`iPhone ${name} : ${expected ? 'avertissement « Ouvrir dans Safari » affiché' : 'aucun avertissement'}`, shown === expected);
        await ctx.close();
      }
    }

    // 2. Agent autorisé : aucune écriture au chargement ; registre vide accepté
    {
      const writes = [];
      const errors = [];
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await mockSupabase(page, { agent: 'admin', writes });
      await login(page);
      await page.getByRole('button', { name: 'Revue' }).first().waitFor({ timeout: 20000 });
      check('agent autorisé : l’atelier s’ouvre', true);
      await page.waitForTimeout(HAS_TOKEN ? 6000 : 2000);
      // Seules écritures attendues à l'ouverture : la reconnaissance d'un fondateur et le journal de connexion (HailandX §94).
      const registre = writes.filter((w) => !/^rpc\/fn_connexion_(fondateur|appareil)$/.test(w.table));
      check('aucune écriture dans le registre au chargement (seul le journal de connexion est écrit)', registre.length === 0, JSON.stringify(registre.map((w) => `${w.method} ${w.table}`)));
      check('aucune erreur de page', errors.length === 0, errors.join(' | ').slice(0, 300));
      check('registre vide : aucune fausse donnée affichée', await page.getByText('0 bâtiments').first().isVisible().catch(() => false));
      for (const mod of ['Revue', 'Registre', 'Pilotage']) {
        await page.getByRole('button', { name: mod, exact: true }).first().click();
        await page.waitForTimeout(800);
      }
      check('navigation entre les modules sans erreur', errors.length === 0, errors.join(' | ').slice(0, 300));
      await page.getByRole('button', { name: 'Réglages' }).first().click();
      check('fenêtre des réglages', await page.getByText('Paramètres cartographiques').isVisible());
      await page.context().close();
    }

    // 2 bis. Revue → Demandes : une déclaration de résident (indice de niveau 2, vérification demandée)
    {
      const errors = [];
      const writes = [];
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await mockSupabase(page, { agent: 'admin', declarations: [DECLARATION], writes });
      await login(page);
      await page.getByRole('button', { name: 'Revue', exact: true }).first().waitFor({ timeout: 25000 });
      await page.getByRole('button', { name: 'Revue', exact: true }).first().click();
      check('Revue : onglet « Demandes » avec la déclaration', await page.getByRole('button', { name: 'Demandes · 1' }).waitFor({ timeout: 8000 }).then(() => true).catch(() => false));
      await page.getByRole('button', { name: 'Demandes · 1' }).click().catch(() => {}); // la Revue s'ouvre sur « Relevés Flotte » (§84)
      await page.getByText('INDICE · POLYGONE OSM (NIVEAU 2)').waitFor({ timeout: 8000 }).catch(() => {});
      check('la déclaration est un indice non officiel (niveau 2)', await page.getByText('INDICE · POLYGONE OSM (NIVEAU 2)').isVisible().catch(() => false));
      check('« vérification demandée » est signalée', await page.getByText(/VÉRIFICATION DEMANDÉE/).first().isVisible().catch(() => false));
      check('aucun bâtiment certifié proche : « le bâtiment reste à créer »', await page.getByText('Aucun : le bâtiment reste à créer.').isVisible().catch(() => false));
      check('Demandes : bouton « Certifier ce bâtiment »', await page.getByRole('button', { name: /Certifier ce bâtiment/ }).isVisible().catch(() => false));
      await page.getByRole('button', { name: /Refuser la demande/ }).click().catch(() => {});
      check('refus : le motif est exigé (10 caractères)', await page.getByRole('button', { name: 'Confirmer le refus' }).isDisabled().catch(() => false));
      await page.getByPlaceholder(/Ex\. le bâtiment/).fill('Bâtiment non identifiable : indiquez un repère précis.').catch(() => {});
      await page.getByRole('button', { name: 'Confirmer le refus' }).click().catch(() => {});
      await page.waitForTimeout(1200);
      check('refus : la décision et son motif sont envoyés à la base', Boolean(writes.find((w) => w.method === 'POST' && w.table.startsWith('rpc') && /p_note/.test(w.body))), JSON.stringify(writes.map((w) => w.table)));
      check('Revue : onglet « Modifications »', await page.getByRole('button', { name: /^Modifications/ }).isVisible().catch(() => false));
      if (HAS_TOKEN) {
        await page.getByRole('button', { name: /Certifier ce bâtiment/ }).click();
        const banner = page.getByText('CERTIFICATION DEMANDÉE PAR UN RÉSIDENT');
        check('certification : l’assistant s’ouvre avec le bandeau de la demande', await banner.waitFor({ timeout: 15000 }).then(() => true).catch(() => false));
        check('certification : la conséquence est annoncée (niveau 3, même code)', await page.getByText(/garde le code/).isVisible().catch(() => false));
        if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/certification.png` });
        await page.getByRole('button', { name: 'Revenir à la demande' }).click().catch(() => {});
        check('certification : « Revenir à la demande » ramène à la Revue', await page.getByRole('button', { name: /^Demandes/ }).isVisible({ timeout: 8000 }).catch(() => false));
      }
      check('aucune erreur de page (Demandes)', errors.length === 0, errors.join(' | ').slice(0, 300));
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/revue-demandes.png` });
      await page.context().close();
    }

    // 2 ter. Revue → Chemins (HailandX §104.6, lot DK2) : chemin du dernier kilomètre collecté par Flotte, affiné puis certifié
    {
      const errors = [];
      const decisions = [];
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await mockSupabase(page, { agent: 'admin', registry: 'one' });
      const N = (m) => 9.5306 + m / 111195;
      const points = [[-13.6779, N(-30), 1, 6], [-13.6779, N(-15), 2, 5], [-13.67785, N(-8), 3, 48], [-13.6778, N(0), 4, 6], [-13.6776, N(0), 5, 7], [-13.6775, N(1), 6, 5]];
      const CHEMIN = { id: 'k1', created_at: '2026-12-08T09:00:00Z', statut: 'a_verifier', courier_name: 'Mamadou Bah', adresse: 'Chez Mariama', quartier: 'Coleah Domino', building_id: 'fx-cr003', declaration_id: DECLARATION.id,
        fin_route_lat: N(-30), fin_route_lng: -13.6779, porte_lat: N(1), porte_lng: -13.6775, points, nb_points: points.length, longueur_m: 72, precision_moy_m: 13, note: null, decided_at: null,
        points_certifies: null, longueur_certifiee_m: null, passages: 2, autres: [{ id: 'k0', statut: 'certifie', points: [[-13.6779, N(-30)], [-13.6779, N(0)], [-13.6775, N(1)]] }] };
      await page.route('**/rest/v1/rpc/fn_chemins*', (r) => r.fulfill({ json: [CHEMIN] }));
      await page.route('**/rest/v1/rpc/fn_chemin_decider*', (r) => { decisions.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 204, body: '' }); });
      await login(page);
      await page.getByRole('button', { name: 'Revue', exact: true }).first().waitFor({ timeout: 25000 });
      await page.getByRole('button', { name: 'Revue', exact: true }).first().click();
      await page.getByRole('button', { name: /^Chemins/ }).click();
      check('Revue : onglet « Chemins » avec le chemin à vérifier', await page.getByRole('button', { name: /Chez Mariama · Coleah Domino/ }).waitFor({ timeout: 8000 }).then(() => true).catch(() => false));
      check('Chemins : plan du chemin (brut, affiné, autres passages)', await page.getByRole('img', { name: /Plan du chemin/ }).isVisible().catch(() => false));
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/revue-chemins.png` });
      await page.getByRole('button', { name: 'Rejeter…' }).click();
      check('rejet d’un chemin : le motif est exigé (10 caractères)', await page.getByRole('button', { name: 'Confirmer le rejet' }).isDisabled().catch(() => false));
      await page.getByRole('button', { name: 'Annuler' }).click();
      await page.getByRole('button', { name: 'Certifier ce chemin' }).click();
      await page.waitForTimeout(500);
      const d = decisions[0];
      check('certification : le tracé affiné est envoyé, sans le point imprécis, et finit à la porte',
        d?.p_statut === 'certifie' && Array.isArray(d.p_points) && d.p_points.length >= 2 && !d.p_points.some((p) => p[0] === -13.67785) && d.p_points[d.p_points.length - 1][0] === -13.6775, JSON.stringify(d).slice(0, 200));
      check('aucune erreur de page (Chemins)', errors.length === 0, errors.join(' | ').slice(0, 300));
      await page.context().close();
    }

    // 2 quater. Revue → Façades (HailandX §123) : photo de façade à vérifier, rejet avec motif, acceptation
    {
      const errors = [];
      const decisions = [];
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await mockSupabase(page, { agent: 'admin', registry: 'one' });
      const FACADE = { id: 'f1', genre: 'photo', statut: 'a_verifier', photo: null, note: null, created_at: '2026-12-18T09:00:00Z', decided_at: null,
        adresse: { id: 'a1', quartier: 'Coleah Domino', commune: 'Matam', hailand_code: 'HX-123', level: 2, lat: 9.5306, lng: -13.6779 },
        boutique: null, source: 'client', auteur_nom: 'Mariama', auteur_tel: '62••••12', connue: null, signalee: null, photo_client: null };
      await page.route('**/rest/v1/rpc/fn_facades_revue*', (r) => r.fulfill({ json: [FACADE] }));
      await page.route('**/rest/v1/rpc/fn_facade_client_decider*', (r) => { decisions.push(JSON.parse(r.request().postData() || '{}')); return r.fulfill({ status: 204, body: '' }); });
      await login(page);
      await page.getByRole('button', { name: 'Revue', exact: true }).first().waitFor({ timeout: 25000 });
      await page.getByRole('button', { name: 'Revue', exact: true }).first().click();
      await page.getByRole('button', { name: /^Façades/ }).click();
      check('Revue : onglet « Façades » avec la photo à vérifier', await page.getByRole('button', { name: /Coleah Domino · Matam/ }).first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false));
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/revue-facades.png` });
      await page.getByRole('button', { name: 'Rejeter…' }).click();
      check('rejet d’une photo de façade : le motif est exigé (5 caractères)', await page.getByRole('button', { name: 'Confirmer le rejet' }).isDisabled().catch(() => false));
      await page.getByRole('button', { name: 'Annuler' }).click();
      await page.getByRole('button', { name: 'Accepter la photo' }).click();
      await page.waitForTimeout(500);
      check('acceptation : la décision est envoyée', decisions[0]?.p_id === 'f1' && decisions[0]?.p_accepter === true, JSON.stringify(decisions[0] ?? null));
      check('aucune erreur de page (Façades)', errors.length === 0, errors.join(' | ').slice(0, 300));
      await page.context().close();
    }

    // 3. Base injoignable : bandeau et « Réessayer »
    {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      await mockSupabase(page, { agent: 'admin', registry: 'down' });
      await login(page);
      await page.getByRole('alert').waitFor({ timeout: 20000 });
      check('base injoignable : bandeau d’erreur avec « Réessayer »', await page.getByRole('button', { name: 'Réessayer' }).isVisible());
      await page.context().close();
    }

    // 4. Création d’un bâtiment jusqu’à l’enregistrement (envoi intercepté)
    if (!HAS_TOKEN) {
      skip('création d’un bâtiment sur la carte', 'VITE_MAPBOX_ACCESS_TOKEN absent');
    } else {
      const writes = [];
      const errors = [];
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await mockSupabase(page, { agent: 'admin', registry: 'one', writes });
      await login(page);
      await page.getByText('GN-Z4530-CR003').first().waitFor({ timeout: 30000 });
      check('la fiche du registre apparaît dans l’arbre du territoire', true);
      await page.getByText('GN-Z4530-CR003').first().click();
      await page.waitForTimeout(9000);
      check('sélectionner une fiche ouvre sa fiche flottante', await page.getByRole('button', { name: 'Voir la fiche' }).isVisible().catch(() => false));
      await page.getByRole('button', { name: 'Fermer' }).first().click().catch(() => {});
      await page.mouse.click(1170, 330);
      const create = page.getByRole('button', { name: /Créer la fiche/ });
      const hasCandidate = await create.first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
      check('cliquer un bâtiment non relevé propose « Créer la fiche »', hasCandidate);
      if (hasCandidate) {
        await page.getByRole('button', { name: 'Fermer' }).first().click().catch(() => {});
        await page.waitForTimeout(600);
        check('bâtiment OSM : aucune fausse fiche après fermeture', !(await page.getByRole('button', { name: /Voir la fiche|Ouvrir au registre/ }).isVisible().catch(() => false)));
        await page.mouse.click(1170, 330);
        await create.first().waitFor({ timeout: 8000 }).catch(() => {});
      }
      if (hasCandidate) {
        await create.first().click();
        let last = '';
        for (let i = 0; i < 6; i++) {
          const next = page.getByRole('button', { name: /Suivant|Enregistrer/ }).last();
          last = (await next.textContent().catch(() => '')) || '';
          if (!last) break;
          await next.click().catch(() => {});
          await page.waitForTimeout(1200);
          if (/Enregistrer/.test(last)) break;
        }
        check('l’assistant mène à « Enregistrer et certifier »', /Enregistrer/.test(last), last);
        await page.waitForTimeout(2500);
        const post = writes.find((w) => w.method === 'POST' && w.table === 'buildings');
        check('l’enregistrement envoie une fiche à la base (interceptée)', Boolean(post));
        if (post) {
          const body = JSON.parse(post.body);
          const row = Array.isArray(body) ? body[0] : body;
          check('le code a le format GN-Z…-R…', /^GN-Z\d+-R\d{3}$/.test(row.hailand_code), row.hailand_code);
          check('la fiche est signée par l’agent connecté', row.submitted_by === AGENT_ID, String(row.submitted_by));
          check('statut « actif » et certifié par l’agent', row.status === 'actif' && row.is_validated === true);
        }
        const rpc = writes.find((w) => w.table.startsWith('rpc'));
        check('les unités du bâtiment sont enregistrées après la fiche', Boolean(rpc) && /p_units/.test(rpc.body), rpc ? rpc.body.slice(0, 120) : 'aucun appel');
        if (post) {
          const row = (() => { const b = JSON.parse(post.body); return Array.isArray(b) ? b[0] : b; })();
          check('l’origine de l’enregistrement est tracée (bâtiment OSM)', row.registration_origin === 'osm', String(row.registration_origin));
        }
        await page.getByRole('button', { name: 'Fermer' }).first().click().catch(() => {});
        await page.waitForTimeout(1500);
        await page.mouse.click(1170, 330);
        await page.waitForTimeout(2000);
        const sheetBtn = page.getByRole('button', { name: 'Voir la fiche' });
        check('le bâtiment enregistré montre « Voir la fiche » (plus « Créer la fiche »)', await sheetBtn.isVisible().catch(() => false) && !(await page.getByRole('button', { name: /Créer la fiche/ }).isVisible().catch(() => false)));
        await sheetBtn.click().catch(() => {});
        check('la fiche s’ouvre avec historique et modification', await page.getByRole('dialog', { name: 'Fiche du bâtiment' }).isVisible({ timeout: 5000 }).catch(() => false));
        await page.getByRole('button', { name: /Modifier|Proposer une modification/ }).first().click().catch(() => {});
        check('la fiche propose de retracer le contour', await page.getByRole('button', { name: /Retracer le contour/ }).isVisible().catch(() => false));
        check('la fiche propose d’éditer les unités (génération, unité unique)', await page.getByRole('button', { name: 'Unité unique' }).isVisible().catch(() => false));
        check('la modification exige une justification', await page.getByText(/Justification/).isVisible().catch(() => false) && await page.getByRole('button', { name: /^Appliquer|^Proposer/ }).isDisabled().catch(() => false));
        if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/fiche.png` });
      }
      check('aucune erreur de page pendant la création', errors.length === 0, errors.join(' | ').slice(0, 300));
      await page.context().close();
    }
    // 5. Mobile (390 × 844) : commandes de la carte sans chevauchement, pied de la fiche d'enregistrement visible, masquage sans trace
    if (!HAS_TOKEN) {
      skip('mobile : commandes, fiche d’enregistrement et masquage des empreintes', 'jeton Mapbox absent');
    } else {
      const errors = [];
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await mockSupabase(page, { agent: 'admin', registry: 'one' });
      await login(page);
      await page.waitForFunction(() => !!window.__hxMap, null, { timeout: 40000 });
      await page.evaluate(() => window.__hxMap.jumpTo({ center: [-13.6775, 9.53075], zoom: 18.5, pitch: 0, bearing: 0 }));
      await page.waitForTimeout(6000);
      const box = async (sel) => page.evaluate((q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; }, sel);
      const overlap = (x, y) => x && y && x.l < y.r && x.r > y.l && x.t < y.b && x.b > y.t;
      // Application ancrée à la zone visible : l'en-tête est entièrement visible et la page ne peut pas défiler sous la barre du navigateur
      await page.evaluate(() => window.scrollTo(0, 120));
      const head = await box('header');
      const docScroll = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: window.innerHeight, y: window.scrollY }));
      check('mobile : l’en-tête est entièrement visible (page non décalable sous la barre du navigateur)', head && head.t === 0 && docScroll.y === 0 && docScroll.sh <= docScroll.ih + 1, JSON.stringify({ head, docScroll }));
      await page.getByRole('radio', { name: 'Satellite' }).tap();
      await page.waitForSelector('[aria-label="Réglages du satellite"]', { timeout: 15000 });
      const opts = await box('[aria-label="Réglages du satellite"]');
      const zoomBtn = await box('[aria-label="Zoomer"]');
      const gps = await box('#btn-recenter-gps');
      const toolbar = await box('[aria-label="Outils de l’Atelier"], [aria-label^="Outils"]');
      check('mobile : les réglages du satellite ne recouvrent ni le zoom ni la position', !overlap(opts, zoomBtn) && !overlap(opts, gps), JSON.stringify({ opts, zoomBtn, gps }));
      if (toolbar) check('mobile : les réglages du satellite ne recouvrent pas la barre d’outils', !overlap(opts, toolbar), JSON.stringify({ opts, toolbar }));
      await page.getByRole('radio', { name: 'Plan' }).tap();
      await page.waitForFunction(() => { const src = window.__hxMap.getSource('hidden-polygons-mask'); return !!(src && src._data && src._data.features && src._data.features.length > 0); }, null, { timeout: 20000 }).catch(() => {});
      // Masquage : la couche de découpe reçoit l'empreinte exacte des bâtiments OSM sous le bâtiment enregistré
      const clip = await page.evaluate(() => { const m = window.__hxMap; const src = m.getSource('hidden-polygons-mask'); return { features: src && src._data && src._data.features ? src._data.features.length : -1, cover: !!m.getLayer('hidden-polygons-outline-cover'), clip: !!m.getLayer('hidden-polygons-clip-3d') }; });
      check('masquage : la couche de découpe et le recouvrement du liseré existent', clip.clip && clip.cover, JSON.stringify(clip));
      check('masquage : les empreintes OSM sous le bâtiment enregistré sont découpées', clip.features > 0, JSON.stringify(clip));
      // Fiche d'enregistrement : « Annuler » et « Suivant » au-dessus de la barre des modules
      const pt = await page.evaluate(() => { const p = window.__hxMap.project([-13.6775, 9.53075]); return [p.x, p.y + 260]; });
      await page.touchscreen.tap(pt[0], pt[1]);
      const create = page.getByRole('button', { name: /Créer la fiche/ }).first();
      if (await create.isVisible({ timeout: 6000 }).catch(() => false)) {
        await create.tap();
        await page.getByRole('button', { name: /^Suivant/ }).waitFor({ timeout: 10000 });
        const nextBtn = await page.getByRole('button', { name: /^Suivant/ }).evaluate((e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; });
        check('mobile : le pied de la fiche d’enregistrement est entièrement visible (barre des modules retirée)', nextBtn.b <= 844 && !(await page.getByRole('navigation', { name: 'Modules' }).isVisible().catch(() => false)), JSON.stringify(nextBtn));
      } else {
        skip('mobile : pied de la fiche d’enregistrement', 'aucun point libre trouvé sous le bâtiment du test');
      }
      check('mobile : aucune erreur de page', errors.length === 0, errors.join(' | ').slice(0, 300));
      await ctx.close();
    }

    // 6. Mobile (390 × 844) : enregistrement COMPLET d'un bâtiment direct puis d'une concession, étape par étape (tâches sur la carte, pied du panneau)
    if (!HAS_TOKEN) {
      skip('mobile : enregistrement complet (bâtiment et concession)', 'jeton Mapbox absent');
    } else {
      const mobile = async () => {
        const writes = [];
        const errors = [];
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        const page = await ctx.newPage();
        page.on('pageerror', (e) => errors.push(e.message));
        await mockSupabase(page, { agent: 'admin', registry: 'one', writes });
        await login(page);
        await page.waitForFunction(() => !!window.__hxMap, null, { timeout: 40000 });
        await page.evaluate(() => window.__hxMap.jumpTo({ center: [-13.6775, 9.53075], zoom: 18.5, pitch: 0, bearing: 0 }));
        await page.waitForTimeout(6000);
        const pt = await page.evaluate(() => { const p = window.__hxMap.project([-13.6775, 9.53075]); return [p.x, p.y + 260]; });
        await page.touchscreen.tap(pt[0], pt[1]);
        return { writes, errors, ctx, page };
      };
      const asideBox = (page) => page.evaluate(() => { const e = document.querySelector('aside[aria-label="Assistant de création"]'); const b = e && e.getBoundingClientRect(); return b && { t: Math.round(b.top), h: Math.round(b.height) }; });
      const centerOf = (page) => page.evaluate(() => { const m = window.__hxMap; const p = m.project(m.getCenter()); return [p.x, p.y]; });

      // 6a. Bâtiment direct
      {
        const { writes, errors, ctx, page } = await mobile();
        await page.getByRole('button', { name: /Créer la fiche/ }).first().tap();
        await page.getByRole('button', { name: /^Suivant/ }).waitFor({ timeout: 10000 });
        const half = await asideBox(page);
        check('mobile : l’assistant s’ouvre à mi-hauteur, la carte reste visible au-dessus', half && half.t > 300 && half.t < 520, JSON.stringify(half));
        check('mobile : la barre des modules est retirée pendant l’assistant', !(await page.getByRole('navigation', { name: 'Modules' }).isVisible().catch(() => false)));
        await page.getByRole('button', { name: /^Suivant/ }).tap();
        await page.getByRole('button', { name: /^Suivant/ }).tap();
        const full = await asideBox(page);
        check('mobile : les formulaires s’ouvrent en plein panneau avec le pied visible', full && full.h > 700 && await page.getByRole('button', { name: /^Suivant/ }).isVisible(), JSON.stringify(full));
        await page.getByRole('button', { name: /Poser l’entrée sur la carte/ }).tap();
        await page.waitForTimeout(1200);
        const bar = await asideBox(page);
        check('mobile : poser l’entrée réduit le panneau à une barre (la carte est libre)', bar && bar.h < 220, JSON.stringify(bar));
        await page.touchscreen.tap(150, 250);
        await page.waitForTimeout(1200);
        check('mobile : toucher la carte pose l’entrée et rouvre le formulaire', !(await page.getByRole('status').isVisible().catch(() => false)) && await page.getByRole('button', { name: 'Déplacer' }).isVisible().catch(() => false));
        await page.getByRole('button', { name: /^Suivant/ }).tap();
        const save = page.getByRole('button', { name: /^Enregistrer et certifier/ });
        await save.waitFor({ timeout: 8000 });
        const sb = await save.evaluate((e) => { const r = e.getBoundingClientRect(); return { b: Math.round(r.bottom), h: Math.round(r.height) }; });
        check('mobile : « Enregistrer et certifier » est entièrement visible et haut de 44 px ou plus', sb.b <= 844 && sb.h >= 44, JSON.stringify(sb));
        await save.tap();
        await page.waitForTimeout(3000);
        const post = writes.find((w) => w.method === 'POST' && w.table === 'buildings');
        check('mobile : le bâtiment est enregistré (envoi intercepté)', Boolean(post));
        if (post) {
          const row = (() => { const b = JSON.parse(post.body); return Array.isArray(b) ? b[0] : b; })();
          check('mobile : l’entrée posée au doigt est enregistrée', Boolean(row.entry_point_geom), JSON.stringify(row.entry_point_geom));
        }
        check('mobile : l’assistant se ferme après l’enregistrement', !(await page.locator('aside[aria-label="Assistant de création"]').isVisible().catch(() => false)));
        check('mobile : aucune erreur de page (bâtiment)', errors.length === 0, errors.join(' | ').slice(0, 300));
        await ctx.close();
      }

      // 6b. Concession : tracé d'un bâtiment au doigt, attributs, portail, enregistrement
      {
        const { writes, errors, ctx, page } = await mobile();
        await page.getByRole('button', { name: /Dans une concession/ }).first().tap();
        await page.getByRole('button', { name: /Ajouter le premier bâtiment/ }).tap();
        await page.waitForTimeout(1500);
        const bar = await asideBox(page);
        check('mobile : tracer un bâtiment réduit le panneau à une barre', bar && bar.h < 230, JSON.stringify(bar));
        await page.getByRole('button', { name: 'Tracé libre' }).tap();
        await page.waitForTimeout(800);
        const c = await centerOf(page);
        for (const [dx, dy] of [[-28, -28], [28, -28], [28, 28], [-28, 28]]) { await page.touchscreen.tap(c[0] + dx, c[1] + dy); await page.waitForTimeout(350); }
        check('mobile : les sommets posés au doigt sont comptés', await page.getByRole('status').getByText(/4 posés/).isVisible().catch(() => false));
        await page.getByRole('button', { name: 'Défaire' }).tap();
        check('mobile : « Défaire » retire le dernier sommet', await page.getByRole('status').getByText(/3 posés/).isVisible().catch(() => false));
        await page.touchscreen.tap(c[0] - 28, c[1] + 28);
        await page.waitForTimeout(400);
        await page.getByRole('button', { name: 'Valider' }).tap();
        await page.waitForTimeout(1500);
        check('mobile : le bâtiment A est retenu', await page.getByText('Bâtiment A').first().isVisible().catch(() => false));
        await page.getByRole('button', { name: /^Suivant/ }).tap();
        await page.getByRole('button', { name: /Bâtiment A/ }).first().tap();
        await page.getByRole('button', { name: /Enregistrer le bâtiment A/ }).tap();
        await page.waitForTimeout(800);
        await page.getByRole('button', { name: /^Suivant/ }).tap();
        await page.getByRole('button', { name: /Poser le portail sur la carte/ }).tap();
        await page.waitForTimeout(1200);
        check('mobile : poser le portail réduit le panneau à une barre', (await asideBox(page)).h < 220);
        const c2 = await centerOf(page);
        await page.touchscreen.tap(c2[0] + 30, c2[1] - 10);
        await page.waitForTimeout(1200);
        await page.getByRole('button', { name: /^Suivant/ }).tap();
        const save = page.getByRole('button', { name: /^Enregistrer et certifier/ });
        await save.waitFor({ timeout: 8000 });
        check('mobile : « Enregistrer et certifier » est visible (concession)', await save.isVisible());
        await save.tap();
        await page.waitForTimeout(3500);
        const rows = writes.filter((w) => w.method === 'POST' && w.table === 'buildings').flatMap((w) => { const b = JSON.parse(w.body); return Array.isArray(b) ? b : [b]; });
        check('mobile : la concession et son bâtiment sont enregistrés', rows.some((r) => r.has_courtyard === true) && rows.some((r) => /-RA$/.test(r.hailand_code)), JSON.stringify(rows.map((r) => r.hailand_code)));
        check('mobile : aucune erreur de page (concession)', errors.length === 0, errors.join(' | ').slice(0, 300));
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    try { process.kill(-server.pid); } catch { server.kill(); }
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} contrôles réussis${failed.length ? ` — ${failed.length} en échec` : ''}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error('Échec du test :', e.message); process.exit(1); });
