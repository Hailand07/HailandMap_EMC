# HAILANDMAP — Fiche projet (dépôt `Hailand07/HailandMap_EMC`)

> Lire d'abord [`ECOSYSTEME_HAILAND.md`](./ECOSYSTEME_HAILAND.md) (vision, base partagée, règles de communication).
> Ce fichier décrit **HailandMap uniquement** : rôle, architecture, flux d'enregistrement, règles de génération des codes, dette.
> Légende : ✅ constaté dans le code · 📄 documenté · ⚠️ à vérifier · 💡 proposé.
> **Dernière mise à jour :** 2026-10-02 · branche de travail : `claude/busy-cerf-cd22ke`

---

## 1. Rôle

**HailandMap** est l'**atelier de construction** du cadastre numérique : plateforme de cartographie 3D, de relevé, de qualification et de validation des concessions et bâtiments de Guinée (Conakry en priorité). Il **écrit** dans la base Supabase partagée ; **NavigationX** (dépôt `Lynx`) la lit et la présente aux utilisateurs.

Utilisateurs visés : agents recenseurs, géomètres, modérateurs cadastraux, administrateurs, à terme État et communes.

---

## 2. Stack et commandes ✅
React 19 · Vite 6 · TypeScript 5.8 · Tailwind 4 · Mapbox GL 3 · Turf.js · Three.js · Supabase JS · motion · lucide-react · Gemini (dépendance, usage non constaté). Fichier `package.json` nommé `react-example` ; gestionnaires `package-lock.json` + `bun.lock`.

| Commande | Effet |
|---|---|
| `npm run dev` | Vite, port 3000 |
| `npm run build` | build de production |
| `npm run lint` | `tsc --noEmit` |
| `npm test` | tests unitaires (Vitest) : géométrie, grille 200 m, volumes 3D, codes Hailand, adressage administratif, exports |
| `npm run test:e2e` | test de bout en bout dans un navigateur, **base simulée** (voir `tests/e2e/run.mjs`) ; les parcours sur la carte demandent `VITE_MAPBOX_ACCESS_TOKEN` |

**Configuration** : jeton Mapbox via `VITE_MAPBOX_ACCESS_TOKEN` (ou saisi dans l'interface, stocké dans `localStorage` clé `hailandmap_token`) ; style Mapbox personnalisé `mapbox://styles/hailand/cmqbiiccq000b01qr7ckjeut1`. ⚠️ L'**URL et la clé publique Supabase sont codées en dur** dans `src/lib/supabase.ts` (et `scripts/populate_database.js`).
✅ `README.md` a été réécrit (plus de marqueurs de conflit ni de texte générique AI Studio).

---

## 3. Structure du dépôt ✅

```
src/
  App.tsx (≈2 930 lignes)            # initialisation de la carte, sélection, dessin, grille, état des modules ; les gestionnaires d'événements de la carte sont dans src/map/handlers/ (handleMapLoad, handleMapClick, handleMapMouseMove ; ils reçoivent un `ctx` = instantané de l'état et des références du composant)
  main.tsx                           # point d'entrée : thème, AgentGate puis App
  types.ts                           # Building, Zone, Profile, Validation, territoires…
  index.css                          # jetons de couleur `hx-*` (Tailwind 4) et surcharges du thème
  lib/
    supabase.ts                      # client Supabase, génération/validation de Hailand-Code, CRUD buildings/zones/validations
    administrativeAddressingService.ts  # point-dans-polygone → hiérarchie admin, trigrammes, codes, backfill
    spatialReassignment.ts           # recalage commune des bâtiments (Turf)
    interactiveMapService.ts / interactiveMapEngine.ts  # « Carte Interactive » (Région→Préfecture→Commune→Quartier) + couches Mapbox
    agentAuth.ts / actor.ts          # connexion des agents (Supabase Auth) et auteur courant des écritures
    registryExports.ts               # exports CSV / GeoJSON et attestation du registre
    guineaBoundariesData.ts (6,4 Mo) / guineaOfflineData.ts (1,4 Mo)  # frontières et référentiel embarqués dans le bundle
  registration/                      # logique de l'enregistrement (sans interface) : useDirectBuildingForm, useChildBuildingForm, useCourtyardManager, floorDoors, levels
  map/                               # code de carte sans état : constantes, géométrie, grille 200 m, volumes 3D, couches Mapbox (`layers.ts`) ; `draw/` : tracé des contours façon OpenStreetMap
  hooks/useRegistry.ts               # le registre : chargement Supabase (sans données de démonstration), décisions de la Revue
  shell/                             # coque de l'Atelier (+ SettingsModal) : barre du haut, rail des modules, dock d'outils, contrôles de la carte, barre d'état
  components/
    AgentGate.tsx + auth/            # ouverture, connexion par code (téléphone / e-mail), compte non autorisé
    InteractiveBuildingForm.tsx      # enveloppe de l'assistant de création
    GridPanel · InteractiveTerritoryTree · Building3DDetailModal
  v2/                                # interface : assistant (5 étapes), atelier (panneau gauche, fiches flottantes, Ctrl K, activité), vues Revue / Registre / Territoire / Pilotage
  utils/ safeJson.ts                 # assainissement des géométries
scripts/                             # génération SQL/TS depuis OSM et GeoJSON ; tests d'étapes (.ts)
supabase_setup.sql                   # schéma + RLS (idempotent)
supabase_admin_boundaries.sql        # frontières administratives (≈ 2,3 Mo)
supabase_batiments_and_quartiers.sql # 394 quartiers + colonnes de stats  ⚠️ NON appliqué en production
sql_batches_batiments/batch_01..28.sql  # 273 937 bâtiments OSM → batiments_3d  ⚠️ NON appliqué
"fichier.txt données osm structurées/"   # 55 fichiers sources OSM
gin_admin*.geojson, quartiers_conakry_osm.txt  # sources frontières
```

---

## 4. Les 5 modules ✅
1. **Atelier** (`carte`) : carte Mapbox (Plan / Satellite / Rues), grille 200 m, dock d'outils (sélection, bâtiment, concession, tracé libre, carreau), fiches flottantes, assistant de création, recherche Ctrl K.
2. **Revue** (`validations`) : bâtiments `en_attente` / `conteste`, décisions, demandes de visite.
3. **Registre** (`batiments`) : tableau, arbre mère-enfant, carte ; exports CSV / GeoJSON / attestation ; maintenance (recalage des adresses).
4. **Territoire** (`zones`) : carreaux 200 m et frontières.
5. **Pilotage** (`dashboard`) : avancement par statut et quartier.

---

## 5. Flux d'enregistrement (cœur métier) ✅

```
Clic carreau / bâtiment OSM (tuiles Mapbox) / dessin libre
        │  (le bâtiment OSM cliqué devient un Building temporaire, status 'non_reclame', id = identifiant Mapbox)
        ▼
Assistant (v2/assistant) ── choix : [Cour / Concession]  ou  [Bâtiment direct]
        │
 Parcours A (useCourtyardManager)                       Parcours B (useDirectBuildingForm)
  1. nombre de bâtiments à tracer                        Phase 1 : nature (R/C/M/A/H/P/T), étages, sous-sol/mezzanine,
  2. tracé de chaque enfant (clic intelligent = polygone  unités par niveau, repères, portail, couleur, interphone
     OSM détecté, ou dessin libre)                       Phase 2 (optionnelle) : étage + porte visés
  3. tableau Master-Detail → useChildBuildingForm
     (mêmes champs + portail de la cour)
        │
        ▼ handleCreateBuilding (App.tsx)
  computeDualAddressing → commune/quartier/région… → (zone absente ? création) → upsert Supabase → extrusion 3D
```

- Détection spatiale automatique des bâtiments OSM **dans l'enceinte** de la cour ; une fois la concession enregistrée, tous les bâtiments OSM qu'elle recouvre sont **masqués automatiquement** (zone déduite du registre, voir « Deux parcours… »). Le masquage manuel d'un bâtiment isolé reste dans `localStorage` (clé `hailandmap_hidden_buildings_list`).
- **Portail** : point d'entrée GPS choisi sur le mur de la cour avec **aimantation** (`turf.nearestPointOnLine`).
- Écriture en **deux temps** (`saveCourtyardWithBuildings`) : cour mère puis enfants ; si le parent manque, il est pré-créé.
- Statut d'entrée : **`actif`**, `is_validated = true`, `validated_by` et `submitted_by` = **identifiant de l'agent connecté** (depuis le 2026-10-04 ; avant : `admin-auto` / `admin`). L'agent certifie en saisissant.

### Règles de génération des codes ✅
| Cas | Code métrique |
|---|---|
| Cour mère | `GN-{zone}-CR{nnn}` — `nnn` = plus grand `CR` connu **dans le carreau** + 1 (calculé sur la liste chargée) |
| Enfant | `GN-{zone}-CR{nnn}-{type}{lettre}` (lettre = index A, B, C…), variantes `RL1`, `RA`, `C1`… |
| Direct | `GN-{zone}-{type}{séq}` — `séq` = (nombre de bâtiments du carreau) + 1 |
| Porte | suffixe `-E{n}-{porte}` ; portes numérotées **de droite à gauche** (règle d'or) |
| Validation en masse | séquence **aléatoire** (`Math.random`) |

**Zone (carreau)** : origine (-13,75 ; 9,45), pas 0,001825° × 0,0018° ; identifiant `Z` + (`colonne × 115 + ligne + 1`) ; `Z014` et `Z015` codés en dur pour deux carreaux de Kipé ; collisions possibles.
**Code administratif** (non stocké) : `GN.{CKY|région}.{commune}.{quartier}-C{lot}[-{bâtiment}]` ; trigramme quartier = consonnes du nom nettoyé (3 premiers), sinon 3 premières lettres.

### Rattachement des personnes aux bâtiments ✅ (codé le 2026-10-05 — §16 de `ECOSYSTEME_HAILAND.md`)
- **Trois objets** : le **bâtiment** (`buildings`, avec ou sans personnes), ses **unités** (`building_units` : portes, logements, commerces ; *maison familiale ou local unique* = une seule unité `UNIQUE`), et le **rattachement** (`declarations.certified_building_id` + `unit_id`, plusieurs personnes par bâtiment et par unité).
- **Niveaux** (règle du fondateur) : le niveau est celui du **bâtiment trouvé**. Niveau 3 = bâtiment certifié (`actif` + `is_validated`) → rattachement **officiel**, le résident choisit son unité. Niveau 2 (polygone OSM) / 1 (point GPS) → simple **indice**, non compté.
- **Code public** = `buildings.admin_code` (`GN-CKY-PP-CC-QQQ-NNNN`), attribué **par le serveur** à la certification (déclencheur `buildings_admin_before`) ; les bâtiments d'une concession partagent celui de la cour (leurs unités sont préfixées de la désignation : `RL3-E1-101`). Le code de grille `hailand_code` (`GN-Z…`) reste **interne**. Un bâtiment certifié reprend le n° d'ordre des déclarations qu'il contient : les codes des résidents ne changent pas.
- **« Sur écoute »** : une déclaration dont le point tombe dans un bâtiment certifié y est rattachée **automatiquement** (`gps_auto`) ; un bâtiment certifié après coup rattache les déclarations déjà faites dedans (`retroactif`, déclencheur `buildings_relink_after`) ; un agent peut rattacher/détacher à la main (`fn_agent_link_declaration`, `agent`) ; le résident peut seulement choisir son unité ou passer de la cour à un bâtiment de cette cour (`resident`).
- **Dans l'application** : onglet **Revue → Demandes** (indices à traiter, vérification demandée en tête, bâtiments certifiés à moins de 300 m avec « Rattacher », « Voir sur la carte » ; onglet « Rattachés » avec « Détacher ») ; les unités sont générées à l'enregistrement (`registration/units.ts`) et enregistrées après la fiche (`lib/attachment.ts → saveUnits`) ; la fiche flottante affiche le code public, le code interne et le **nombre de personnes rattachées** (`v_building_occupancy`).
- Migration : `migrations/2026-10-05_rattachement.sql` (appliquée). ⚠️ Sur ce projet, une requête SQL contenant `DELETE`/`DROP` attend une confirmation manuelle et expire.

### Deux parcours, bâtiments reconnus, masquage OSM, modifications contrôlées ✅ (2026-10-06, demande du fondateur)
- **Deux démarches distinctes** : (1) *enregistrement direct* depuis HailandMap — nouveau tracé sur terrain vide ou bâtiment OSM repris ; (2) *certification demandée* par un résident de NavigationX — Revue → Demandes → **« Certifier ce bâtiment (niveau 3) »** ouvre l'atelier sur la position déclarée, avec un **bandeau « Certification demandée par un résident »** (demande, ce que le résident a indiqué à vérifier, conséquence : niveau 3, même code, rattachement officiel), le titre « Certification du bâtiment » et le formulaire **pré-rempli** (type, niveaux, repère) ; à l'enregistrement, le rattachement est **garanti** (`fn_agent_link_declaration` sur le bâtiment qui contient le point). « Revenir à la demande » ramène à la Revue. Un enregistrement direct affiche « Nouvel enregistrement · à partir d'un bâtiment OSM / nouveau tracé ». L'origine est enregistrée (`buildings.registration_origin` = `nouveau` / `osm` / `certification`, `registration_ref`).
- **Bâtiments enregistrés reconnus sur la carte** : le clic cherche d'abord un bâtiment ENREGISTRÉ qui contient le point (`map/registered.ts → findRegisteredAt`, bâtiment de cour avant la cour, puis le plus petit) ou qui recouvre le bâtiment OSM cliqué ; il affiche alors **« Voir la fiche »**, jamais « Créer la fiche ». Cause de l'ancien défaut : le gestionnaire de clic lisait une liste de bâtiments figée au démarrage (corrigé : `buildingsRef`).
- **Plus de fausse fiche** : un bâtiment OSM non enregistré n'ouvre que le panneau « Créer la fiche » (avant : une fiche fictive « Édifice 3D #…, R+1, 1 unité, Centre, Bamako » apparaissait en fermant ce panneau).
- **Masquage OSM automatique** sous tout bâtiment ou concession enregistré : zone déduite du registre (`registeredMaskZone`, contours rétrécis de 1,2 m pour épargner les voisins) appliquée comme filtre spatial ; valable sur tous les appareils, sans liste locale. ⚠️ Le style de carte importe le fond « Standard » de Mapbox, dont les bâtiments 3D ne se filtrent pas : ils sont éteints (`show3dBuildings: false`) et remplacés par la couche `3d-buildings` (tuiles `mapbox-streets-v8`, même couleur), que le masque filtre. L'ancien masquage par identifiants (bouton « Masquer », liste locale) reste disponible ; les filtres d'origine sont mémorisés (ils ne s'empilent plus) et les filtres à l'ancienne syntaxe ne sont plus combinés par erreur.
- **Fiche du bâtiment** (`v2/atelier/BuildingSheet`) : identité, code public et code interne, n° de révision, origine, occupation, **historique** des révisions, et **modification contrôlée** : justification obligatoire (10 caractères), aperçu « avant → après » ; un **administrateur** applique (révision +1), un **agent** propose ; Revue → **Modifications** liste les propositions, l'administrateur applique ou refuse (motif obligatoire), et la base refuse d'appliquer une proposition devenue obsolète (« conflit »). Le contour ne se modifie pas par ce formulaire. « Ouvrir au registre » ouvre le registre directement sur ce bâtiment.
- **Base** (migration `migrations/2026-10-06_revisions.sql`, appliquée) : table `building_revisions` (lecture agents, aucune écriture directe), `fn_building_propose_change`, `fn_building_decide_revision`, garde `buildings_guard_before` (**un bâtiment certifié ne se modifie plus que par révision** : erreur `MODIFICATION_PAR_REVISION`), révision de création automatique (avec l'origine), révision n° 1 pour les 38 bâtiments existants. Vérifié par un test SQL annulé (8 scénarios).
- Une concession enregistrée en deux temps n'est plus réécrite par l'application (la garde la refuserait).
- **Contour, unités et refus de demande** (migration `migrations/2026-10-06_unites_contour_refus.sql`, appliquée) :
  - **Contour** : fiche → Modifier → « Retracer le contour… » (la fiche se masque, un bandeau guide le tracé : un clic par angle, double-clic pour terminer) ; l'aperçu compare les surfaces ; la base n'accepte qu'un polygone valide de 5 m² à 20 ha qui **recouvre l'ancien** à plus de moitié (correction, pas déplacement). Le masque OSM et les rattachements suivent le nouveau contour.
  - **Unités** : éditeur dans la fiche (ajouter, renommer, nature, retirer, « Générer n par niveau », « Unité unique »). Un bâtiment équipé ne se modifie que par révision (`fn_sync_building_units` refuse sinon ; les écritures directes sur `building_units` sont fermées). Une unité retirée est **désactivée** (`active = false`), jamais supprimée : l'historique reste, et les résidents qui l'avaient choisie sont remis sans unité.
  - **Refus d'une demande de certification** : Revue → Demandes → « Refuser la demande… » avec un motif (10 caractères) ; onglet « Refusées » ; le résident lit le motif dans NavigationX et peut redemander (`certification_status` `demandee` / `refusee`, `certification_note`, `certification_decided_at`).
  - Vérifié : test SQL annulé (9 scénarios : unités par révision, doublons, déplacement refusé, correction acceptée, demande, tentative de refus par le résident, refus sans motif, refus, redemande), 54 tests unitaires, 41 contrôles de bout en bout.

---

## 6. Données et persistance ✅

**Chargement** : `loadRealBuildings/Zones/Validations/Profiles` lisent la base et **échouent franchement** (plus aucune donnée de démonstration) ; une table vide donne une liste vide. **Plus aucune écriture automatique au démarrage** : le recalage des communes par `spatialReassignment` n'est lancé que par l'action « Maintenance » du Registre. **Tables écrites** : `buildings` (upsert), `zones` (upsert à la volée), `validations` (approbation/rejet), `deliveries` / `facades` (fonctions présentes, peu utilisées). **Chargement** : `loadRealBuildings/Zones/Validations/Profiles` ; en cas d'erreur ou table vide → **mocks** (`MOCK_BUILDINGS`…).

**Enrichissement à la volée** (`computeDualAddressing`) : commune, quartier, région, préfecture, `admin_address_code`, `formatted_address` sont **calculés** à chaque chargement à partir des frontières **embarquées** (7,8 Mo) — pas lus en base — et **non enregistrés** (colonnes absentes de la table réelle).

**Volumes 3D** : régénérés depuis `buildings` (`generate3DEntitiesFromBuildingList`) : `(floor_count + 1) × 3,2 m`, mur de cour 20 cm / 2,2 m. **État local au navigateur** (`localStorage`) : tracés 3D manuels (`hailandmap_custom_3d_buildings`), modèles `.glb` (`hailandmap_placed_3d_models`), bâtiments masqués, jeton Mapbox.

**Sécurité réelle de la base** ✅ (relue le 2026-10-02) : toutes les politiques RLS sont ouvertes au rôle `public`, **y compris `DELETE` sur `buildings`** ; aucun code n'est généré côté base (pas de séquence/fonction) ; une table `concessions` vide existe, non utilisée par HailandMap. Détail : `ECOSYSTEME_HAILAND.md` §4.3–4.4.

**Affichage de seuil** : cours, volumes 3D et portails n'apparaissent qu'à partir du zoom 15 (≈ 200 m).

---

## 6 bis. Chantiers connus (contenu utile des anciens plans, supprimés — voir l'historique git)

**« Carte Interactive »** ✅ réalisée dans le code : navigation Région → Préfecture → Commune → Quartier (tiroirs mère-enfant + recherche) avec zoom `fitBounds`, surbrillance par niveau et affichage 3D selon le niveau. Fichiers : `interactiveMapService.ts` (lecture Supabase + cache + repli hors-ligne), `InteractiveTerritoryTree.tsx`, `interactiveMapEngine.ts`, tests d'étapes dans `scripts/test_step1..4_*.ts`.

**Double adressage + Registre cadastral** ✅ réalisé : règles dans `ECOSYSTEME_HAILAND.md` §3.2 ; `administrativeAddressingService.ts` ; `BuildingsView` (tableur, arbre mère-enfant, fiche 360°, exports CSV/JSON/GeoJSON, « Sync Adressage État » = `backfillAdministrativeAddresses`) ; attestation provisoire JSON dans `ValidationsView` / `BuildingPanel`.

**Migration des bâtiments OSM** ⚠️ **non appliquée en production** (état au 2026-10-02) :
- Objectif : conserver les quartiers et rattacher **273 937 bâtiments OSM** (55 fichiers `batiments_conakry_part_*.txt`, champs `osm_id | code | fclass | name | type | quartier | commune | region | prefecture`) ; 129 toponymes « parents » à rapprocher des quartiers fins.
- Stratégie de rattachement prévue : 1) nom exact ; 2) quartier père ↔ secteurs (ex. « Coleah » → « Coleah Centre ») ; 3) réconciliation spatiale (polygone / centroïde le plus proche).
- Outils : `scripts/consolidate_and_update_all_quartiers.py`, `scripts/generate_osm_buildings_sql.py` → `sql_batches_batiments/batch_01..28.sql`, `supabase_batiments_and_quartiers.sql`.
- ⚠️ Les lots SQL n'insèrent **ni géométrie ni centroïde** (colonnes `id, quartier_id, osm_id, code, fclass, nom, usage` seulement) : même appliqués, `batiments_3d` ne contiendrait pas de polygones exploitables pour une détection point-dans-polygone.
- **Décision ouverte** (`ECOSYSTEME_HAILAND.md` §9) : garder les bâtiments OSM dans les tuiles Mapbox (fonctionnement actuel) ou les importer en base avec leurs géométries.

---

## 7. Problèmes spécifiques à HailandMap (voir `ECOSYSTEME_HAILAND.md` §7)
- 🔴 Séquences de codes calculées côté navigateur (doublons possibles). ✅ La validation en masse aléatoire (« Tout valider » du panneau d'un carreau) est supprimée (2026-10-05).
- 🔴 Unicité du code administratif non garantie (lot par carreau ≠ unique par quartier ; collisions de trigrammes).
- ✅ Politiques RLS ouvertes en écriture au rôle public (constaté le 2026-10-02) : **corrigé le 2026-10-05** (`migrations/2026-10-05_partie2_securite.sql`). Restent des écarts mineurs acceptés (PostGIS dans `public`, `spatial_ref_sys` sans RLS) et les fiches existantes signées `admin`.
- 🟠 `App.tsx` encore volumineux (≈ 2 930 lignes, contre 8 570 au départ ; gestionnaires de la carte et couches déjà extraits). ✅ `main.tsx` ne surcharge plus `JSON.stringify` ni la console (retiré le 2026-10-05).
- 🟠 Bâtiment OSM non enregistré créé avec `commune: 'Bamako'`, `quartier: 'Centre'` (reste d'un autre projet).
- 🟠 Détection de commune par bandes de longitude ; frontières embarquées au lieu d'être lues en base ; `zones.commune` faux.
- 🟠 État critique dans `localStorage` : masquage OSM (clé `hailandmap_hidden_buildings_list`). ✅ Les tracés 3D manuels ne sont plus lus ni écrits.
- 🟠 `buildings.quartier_id` / `commune_id` non enregistrés ; `osm_id` toujours vide ; `id` parfois = identifiant Mapbox.
- ✅ Plus de fausses données : les repli sur des données de démonstration, les fausses statistiques et `ZonesView` ont été retirés (2026-10-05) ; si la base est injoignable, un bandeau « Impossible de charger le registre » avec « Réessayer » s'affiche. ✅ Le guidage GPS simulé, l'itinéraire de démonstration et le journal d'appels ont aussi été retirés (2026-10-05).
- 🟡 Migration OSM (273 937 bâtiments, 394 quartiers) **jamais appliquée** ; plans et suivis la donnent pour faite.

---

## 8. Parties non explorées en détail (au 2026-10-02) ⚠️
`BuildingsView`, `InteractiveTerritoryTree`, `interactiveMapEngine`, `Edit3DMenu`, modales 3D, `Dashboard`, `GridPanel`, `ValidationsView` (hors en-tête), scripts de génération SQL, fichiers de données. Lire le code concerné avant de le modifier et compléter cette fiche.

---

## 9. Règles de travail pour ce dépôt
- Lire `ECOSYSTEME_HAILAND.md` puis ce fichier avant toute tâche.
- **Pas d'écriture dans la base de production** sans accord explicite du fondateur ; ne jamais afficher ni committer une clé.
- Tout changement de comportement, de flux, de table ou de règle de code met à jour ce fichier (et `ECOSYSTEME_HAILAND.md` s'il touche aux règles partagées) **dans le même commit**, puis recopier `ECOSYSTEME_HAILAND.md` dans le dépôt Lynx.
- Vérifier avec `npm run lint` et `npm run check:docs -- --staged` avant de pousser (voir `CLAUDE.md`).
- ✅ `npm run lint` propre. **Tests automatiques depuis le 2026-10-05** : 35 tests unitaires et 21 contrôles de bout en bout (connexion, aucune écriture au chargement, enregistrement d'un bâtiment avec envoi intercepté, base injoignable). Lancer `npm test` avant de pousser.
- 🔴 **Défaut connu, couvert par un test qui échoue volontairement** (`it.fails`) : un point hors de Guinée (ex. en mer) reçoit l'adresse du quartier le plus proche au lieu d'être refusé (`resolveAdministrativeHierarchy`). À corriger côté base avec `fn_resolve_admin_address` ; le test passera en rouge le jour où c'est corrigé, il faudra alors retirer `.fails`.

---

## 9 bis. Authentification des agents ✅ (codée le 2026-10-04)
- **Connexion** (`AgentGate`) : l'application n'apparaît qu'après connexion par **code** (e-mail aujourd'hui ; SMS dès que Supabase l'active). Le nom de l'agent s'affiche dans l'en-tête ; un petit bouton permet de se déconnecter.
- **Auteur réel** : `submitted_by`, `validated_by`, `validator_id`, `reviewed_by` reçoivent l'identifiant d'authentification (`src/lib/actor.ts`) au lieu de `admin-1` / `Admin` / `admin-auto`. Le profil de l'agent est ajouté **en mémoire** à la liste des profils (aucune écriture en base) pour que l'historique affiche son nom. Les anciennes lignes gardent leurs anciennes valeurs.
- **Autorisation** : table `agents` (id d'authentification, nom, rôle `agent`/`admin`, actif) — **créée le 2026-10-04** (`migrations/2026-10-04_agents.sql`, appliquée après sauvegarde, avec les fonctions `is_agent()` / `is_admin()` ; **2 comptes admin déclarés le 2026-10-04** : le compte e-mail et le compte téléphone du fondateur). Elle existe donc : **plus de mode transition** — tout compte absent de la table ou inactif voit l'écran « Accès non autorisé » avec son identifiant à transmettre au fondateur, qui l'ajoute (`insert into public.agents (id, full_name, role) values (…)`).
- **Fermeture de l'écriture publique** : ✅ **appliquée le 2026-10-05** (`migrations/2026-10-05_partie2_securite.sql`) — l'application doit être utilisée **connectée en tant qu'agent** ; un client non connecté (ancien onglet, ancienne version) ne peut plus rien écrire.
- **Vérifié à l'écran** (headless, requêtes d'authentification simulées) : connexion, mode transition, accès refusé, accès admin. **Non testé en réel** : l'envoi d'un code (dépend de l'activation des méthodes) et l'application des règles en base.

**Fondateurs (2026-12-03, HailandX §94, décision du fondateur)** ✅ : après le numéro, `fondateurDuNumero` (fonction partagée `fn_connexion_fondateur`) reconnaît un fondateur → écran « Bon retour, <prénom> », pastille « Fondateur · Hailand », **code d'accès personnel** (`signInFounder` : le code fixe associé au numéro dans Supabase — « numéros d'essai », aucun SMS — ou, à défaut, le mot de passe du compte), **aucun SMS**. Les autres agents gardent le code SMS. En cas d'erreur réseau sur la reconnaissance, le code SMS habituel s'applique.

**Nouvelle connexion (2026-12-03, HailandX §94)** ✅ : après l'accès accordé, `signalerConnexion` envoie une fois par session l'identifiant de téléphone (tiré au hasard, `hx.appareil`) à `fn_connexion_appareil` (application `hailandmap`) : chaque connexion est inscrite au Journal, et un téléphone nouveau (pas le tout premier) envoie le SMS « Nouvelle connexion » à l'agent.

## 9 ter. Refonte « Atelier v2 » 📄 validée par le fondateur (2026-10-04) — maquettes seulement, **rien codé**

- **Maquettes validées** (lien privé du fondateur) : https://claude.ai/artifact/SVGJ7XBtzwQQFiVsjsuzNN — 8 artboards : architecture et flux, Atelier, assistant de création (Structure, Vérification), Revue, Registre, Pilotage, Terrain (téléphone).
- **Décisions de design** : thème **gris façon Blender** (du plus foncé au plus clair), **bleu sobre** comme couleur d'action (pas d'orange), statuts vert/ambre/rouge, « non réclamé » et déclarations en violet ; police IBM Plex Sans (interface) et Plex Mono (codes) ; **aucun message flottant** (barre d'état + boîte Activité) ; recherche universelle Ctrl K ; raccourcis (V, B, C, P, G, M ; A/R en revue).
- **Architecture** : 5 modules au lieu de 5 onglets — **Atelier** (carte 2D/3D, outils, couches, création, portails), **Revue** (ex-Modération), **Registre**, **Territoire** (région → quartier, carreaux 200 m ; pas encore d'écran dédié dans les maquettes), **Pilotage** (ex-Tour de contrôle + historique agents).
- **Un seul assistant de création en 5 étapes** (Emprise → Structure → Attributs → Accès → Vérification) pour bâtiment OSM, concession ou dessin libre, dans l'inspecteur à droite (la carte reste interactive) ; mêmes champs et mêmes règles de codes qu'aujourd'hui.
- **Plan de reconstruction proposé** 💡 (par phases, ancien et nouveau coexistent derrière un interrupteur tant que la parité n'est pas atteinte ; le formulaire d'enregistrement actuel n'est remplacé qu'après comparaison champ par champ) :
  0. Socle : jetons de design, coque (rail, barre du haut, barre d'état, boîte Activité, routage des modules), découpage de `App.tsx` sans changer le comportement.
  1. Atelier : carte, barre d'outils, inspecteur, panneau territoire/couches.
  2. Assistant de création en 5 étapes (réutilise `computeDualAddressing`, `saveCourtyardWithBuildings` et les règles de codes) avec tests de non-régression.
  3. Revue. 4. Registre. 5. Pilotage et Territoire. 6. Terrain mobile, Ctrl K, raccourcis.
  7. **Seulement avec l'accord explicite du fondateur** : codes attribués par la base à l'enregistrement (fin des doublons, `ECOSYSTEME_HAILAND.md` §6.2), fermeture de l'écriture publique (`close_public_writes`).

### Phase 0 codée (2026-10-04) ✅ — socle de la refonte (coque et thème, derrière un interrupteur)
- (Interrupteur v1/v2 supprimé le 2026-10-05, la v2 est la seule interface.) `src/shell/` : `uiVersion.ts` (interrupteur `?ui=v2` / `?ui=v1`, mémorisé dans `localStorage hm.ui` ; **la v2 est l'interface par défaut depuis le 2026-10-04, `?ui=v1` ramène l'ancienne**), `modules.ts` (5 modules ↔ vues actuelles : Atelier = carte, Revue = modération, Registre = bâtiments, Territoire = zones, Pilotage = dashboard), `AtelierShell.tsx` (barre du haut avec fil d'Ariane et recherche (Ctrl K à venir), rail des modules avec pastille de revue, barre d'état).
- `src/index.css` : avec `<html data-ui="v2">`, les échelles Tailwind `slate`, `indigo` et `orange` sont redéfinies (gris façon Blender, bleu d'action) et la police devient IBM Plex : tout l'écran actuel prend le nouveau thème sans changer son code.
- `App.tsx` : seuls changements = en v2, la barre du haut, le rail et la barre d'état remplacent l'en-tête à onglets et le pied de page ; le contenu des vues est **inchangé** (formulaire d'enregistrement, logique de codes, écritures en base : aucune modification). Capturé : la v1 est identique à l'ancienne interface.
- Restent à faire (phases 1 à 7) : Atelier (barre d'outils, inspecteur), assistant de création en 5 étapes, Revue, Registre, Pilotage/Territoire, Terrain, Ctrl K, boîte Activité (remplace les messages flottants) ; découpage de `App.tsx` (≈ 8 460 lignes) encore à faire.

### Phase 1 codée (2026-10-04) ✅ — Atelier : barre d'outils et raccourcis (v2)
- **Barre d'outils** flottante en haut de la carte (`AtelierToolbar`, v2 seulement) : Carreau 200 m (**V**), Bâtiment (**B**), Concession (**C**), Tracé libre (**P**), bascule 2D/3D. Chaque outil **ne fait que régler les états existants** (`isSelectionMode`, `clickSelectionTarget`, `selectionTargetNature`, `isDrawMode`) : l'outil actif en est déduit, aucun nouvel état, aucune logique d'enregistrement modifiée.
- Pendant le tracé libre (**remplacé le 2026-10-24** par le tracé façon OpenStreetMap, voir plus bas) : barre contextuelle (sommets, surface, Valider le tracé, Annuler le dernier, Quitter ; **Échap** quitte) reprenant `handleFinalizeCustomDraw` et le retrait du dernier sommet.
- Le bloc « Mode sélection de zone » du panneau gauche est masqué en v2 (remplacé par la barre) ; recherche et Carte interactive restent. La barre d'état affiche le zoom et le conseil de l'outil actif.
- Les panneaux de droite (fiche bâtiment, carreau) restent ceux de la v1, au nouveau thème : l'inspecteur et l'assistant en 5 étapes arrivent en phase 2. Vérifié en capture et par raccourcis clavier ; la v1 reste inchangée par défaut.

### Phase 2a codée (2026-10-04) ✅ — assistant de création dans l'inspecteur (v2)
- En v2, le formulaire d'enregistrement actuel (`InteractiveBuildingForm` → `RegistrationEngineV3`, parcours bâtiment direct / concession) **n'est pas réécrit** : il est **projeté par un portail React** (`RegistrationSlot`) dans l'inspecteur de droite (400 px, la carte reste visible et interactive) au lieu du panneau gauche. Même arbre React, mêmes états, mêmes appels : `handleCreateBuilding`, génération des codes, double adressage et écritures en base inchangés ; en v1 le formulaire reste dans le panneau gauche.
- Barre des **5 étapes** (Emprise, Structure, Attributs, Accès, Vérification, `AssistantAside`) alimentée par un simple signal `onStageChange` ajouté (optionnel) à `RegistrationEngineV3`, `DirectBuildingForm` et `CourtyardManager` : choix de structure ou nombre/tracé des bâtiments = Structure ; fiche (étapes 1-3) et tableau des bâtiments = Attributs ; repères, étage et porte = Accès ; adresse finale = Vérification.
- Vérifié par capture et par clics (bâtiment : Attributs → Accès ; concession : Structure) **sans enregistrer** (aucune écriture en base).
- Reste pour la phase 2b : refondre le contenu des formulaires sur les maquettes (écran Structure avec liste A/B/C, écran Vérification avec contrôles automatiques et aperçu 3D), bouton Quitter de l'assistant (le « Annuler » des formulaires reste le moyen de sortir), et à terme codes attribués par la base (accord requis).

### Phase 2 corrigée (2026-10-04) ✅ — assistant de création v2 conforme aux maquettes
- **Correction de méthode** : la phase 2a n'habillait que l'ancien formulaire. L'interface de l'assistant est maintenant **reconstruite à l'identique des maquettes validées** (`src/v2/assistant/`), seule la logique interne est conservée : les trois formulaires (`DirectBuildingForm`, `ChildBuildingForm`, `CourtyardManager`) exposent désormais leur logique sans interface (`useDirectBuildingForm`, `useChildBuildingForm`, `useCourtyardManager` : états, formules de codes, adresse administrative, tracé, enregistrement) ; la v1 les utilise comme avant (même rendu), la v2 en refait entièrement l'écran.
- Assistant v2 (inspecteur de droite, 400 px) : barre des 5 étapes cliquable vers l'arrière, carte « Code en préparation », actions Précédent / Suivant, Ctrl Entrée pour enregistrer. **Structure** (type d'emprise bâtiment direct / concession, nom usuel, liste A, B, C avec Retracer / Retirer, ajout par clic intelligent ou tracé libre) ; **Attributs** (nature, niveaux R+N, sous-sol, mezzanine, unités par niveau ; pour une concession fiche par bâtiment) ; **Accès** (entrée ou portail posé sur la carte, position de la porte, repère, couleur, interphone, itinéraire, consignes, porte précise) ; **Vérification** (aperçu 3D isométrique des volumes, codes, contrôles automatiques, statut) puis « Enregistrer et certifier » (mêmes fonctions d'enregistrement : `handleFinalSubmit` / `handleFinalSubmitAll` puis `handleCreateBuilding`).
- Écrans Attributs et Accès non dessinés en grand écran dans les maquettes (seul l'écran téléphone « Terrain » montrait les attributs) : composés avec les mêmes éléments ; à valider.
- Vérifié par capture et clics, **sans enregistrer** (aucune écriture en base).

### Atelier v2 conforme aux maquettes (2026-10-04) ✅ — écran Atelier
- Panneau gauche **Territoire / Couches** (arbre commune → quartier → fiches colorées par statut, filtre, affichage : grille 200 m, carte interactive, perspective, fond de carte), inspecteur de droite (**Bâtiment OSM sans fiche** avec surface, périmètre, sommets, voisins relevés et actions *Créer la fiche / C'est une concession / Corriger le contour* ; fiche d'un bâtiment du registre ; état vide avec les outils), légende de la carte, barre d'outils V / B / C / P / G, **recherche universelle Ctrl K** (fiches par code, quartier, repère ; commandes), **boîte Activité** (cloche) et message dans la barre d'état à la place des fenêtres flottantes. En v2 sont masqués : ancien panneau gauche, bandeau « Conseil d'utilisation », encart flottant de carreau, notifications flottantes.
- Fonctions de la v1 **non reprises à l'écran en v2 pour l'instant** : itinéraire/GPS de démonstration d'un bâtiment sélectionné, journal API, volet satellite hors style satellite ; le menu d'édition 3D (« ÉDIT ») est conservé. À traiter selon décision du fondateur.

### Modules v2 conformes aux maquettes (2026-10-04) ✅ — Revue, Registre, Pilotage, Territoire
- **Revue** : file (À traiter / Contestés / Traités), plan schématique SVG du bâtiment et de ses voisins, fiche, liste de contrôle, note interne, **Certifier / Demander une visite / Rejeter avec motif** (raccourcis J/K, A, R). Branché sur les fonctions existantes `handleApproveBuilding` / `handleRejectBuilding` (et `handleRequestVisit` : note dans `modification_request`). ⚠️ Les déclarations de résidents NavigationX (table `declarations`) ne sont **pas encore affichées** dans la file : la Revue ne liste que les fiches `buildings` en attente ou contestées. Certifier écrit en base (action volontaire de l'agent).
- **Registre** : tableau dense, arbre concession → bâtiments, filtres (recherche, commune, statut), fiche 360° avec plan, exports CSV / GeoJSON, attestation JSON, menu **Maintenance** (Synchroniser l'adressage État, Audit spatial des communes : fonctions de l'ancien Registre conservées ; elles écrivent en base).
- **Pilotage** : fiches, certifiées, à revoir, carreaux couverts, fiches par commune, équipe terrain, journal. Les chiffres viennent des données chargées (aucun chiffre inventé) ; la part couverte par commune est impossible sans total attendu.
- **Territoire** : carreaux de 200 m avec fiches, certifiées et à revoir. La création manuelle de carreau de l'ancien écran (polygone fixe factice) n'est pas reprise : les carreaux se créent à l'enregistrement.

### Atelier v2 sur téléphone (« Terrain ») (2026-10-04) ✅
- Sous 768 px : barre du haut compacte (recherche en icône), rail des modules en **barre d'onglets en bas**, panneau gauche masqué, assistant de création et inspecteurs en **feuille du bas** (58 % de la hauteur), Revue en pile (liste puis décision, sans plan), fiche du Registre en feuille du bas, Pilotage en 2 colonnes, barre d'état masquée. Capturé à 390 × 844 ; non testé au doigt sur appareil réel.
- Reste à valider sur un vrai téléphone : tracé au doigt (clic intelligent, tracé libre), pose du portail, saisie dans l'assistant.

### Finitions de fidélité aux maquettes (2026-10-04) ✅
- Pendant une création, le panneau gauche disparaît (carte + assistant, comme la maquette « Création ») et la carte se redimensionne ; coordonnées du curseur dans la barre d'état ; mode « Carte » au Registre.
- (Supprimé le 2026-10-05) **Interrupteur d'interface** dans les Réglages (engrenage) : « Nouvelle (Atelier v2) » / « Ancienne », en plus de `?ui=v2` / `?ui=v1`.
- Déclarations des résidents NavigationX dans la Revue : **impossible sans nouvelle règle d'accès en base** (la table `declarations` n'est lisible que par son auteur) → à décider avec le fondateur (création d'une politique de lecture pour les agents, accord explicite requis).

### Version 3 de l'interface (2026-10-05) ✅ — validée par le fondateur sur artefact (« HailandMap v3 — Atelier repensé »)
- **Entrée** : écran d'ouverture (`components/auth/Splash.tsx`, 1,4 s minimum), connexion à deux colonnes (`AuthLayout`), téléphone par défaut (+224 fixe) avec e-mail en second choix, saisie du code en 6 cases (`OtpInput`, collage et envoi automatique à 6 chiffres), écran « Compte non autorisé » avec identifiant à copier. Plus de menu flottant de compte : le compte est dans la pastille d'initiales de la barre du haut (menu « Se déconnecter »). La logique d'authentification (`lib/agentAuth.ts`) est inchangée.
- **Atelier sans panneau de droite** : `v2/atelier/Inspector.tsx` supprimé. Un clic sur un bâtiment ouvre une **fiche flottante** ancrée à lui (`v2/atelier/FloatingCards.tsx` : `CandidateCard` pour un bâtiment non relevé, `BuildingCard` pour une fiche du registre) ; sur téléphone elle devient une feuille au-dessus de la barre des modules. Le tiroir de droite n'existe que pendant l'assistant de création (inchangé).
- **Contrôles de la carte retapés** (`shell/MapControls.tsx`, `shell/AtelierShell.tsx`) : dock d'outils en bas (Sélection, Bâtiment, Concession, Tracé libre, Carreau, Vue 2D/3D) ; fond de carte « Plan · Satellite · Rues » en haut à droite avec bouton Couches ; zoom, boussole, position regroupés en bas à droite ; réglages du satellite (super-netteté, grille 200 m) en carte sous le sélecteur. Disparus en v2 : pastille « ÉDIT », bouton « Option IA & Grille », légende flottante (déplacée dans la barre d'état) ; la pastille de progression essayée en haut à gauche a été retirée (2026-10-05) car elle répétait les chiffres du registre. Le menu d'édition 3D (« Édit » / « Volumes 3D ») a été supprimé le 2026-10-05 : la création de volumes 3D à la main n'est plus proposée ; les volumes déjà enregistrés restent affichés sur la carte.
- **Panneau de gauche** repliable (bouton dans l'en-tête ; « Territoire » le rouvre) ; l'onglet Couches est piloté par le bouton Couches de la carte. La carte se redimensionne à chaque changement.
- **Vérifié à l'écran** (carte réelle avec le jeton Mapbox, 1440×900 et 390×844, requêtes d'authentification simulées) : ouverture, connexion, code, compte refusé, sélection d'une fiche et d'un bâtiment OSM, assistant, satellite, panneau replié, menu 3D. **Non testé** : connexion réelle par SMS, enregistrement réel en base depuis la v3.
- **Non repris** : le brouillon de création (« Reprendre ») figuré sur la maquette n'existe pas encore en code (aucun brouillon n'est sauvegardé aujourd'hui) ; les écrans Revue, Registre, Pilotage, Territoire gardent leur mise en page v2 validée.

### Masquage sans trace, mobile et fiche d'enregistrement (2026-10-06) ✅ — retours du fondateur sur téléphone
- **Masquage OSM sans trace au sol.** Le fond « Standard » dessine sous chaque bâtiment OSM une **empreinte à plat** (et un liseré) qu'aucun filtre ne retire : quand le bâtiment OSM était masqué sous un bâtiment enregistré, il en restait la trace au sol (constat sur les captures du fondateur ; reproduit en navigateur). Correction (`map/layers.ts`, `computeRegisteredClip`) : la couche « clip » existante (source `hidden-polygons-mask`) reçoit désormais l'**empreinte exacte de chaque bâtiment OSM qui touche la zone enregistrée**, **tous ses morceaux** (les tuiles peuvent le couper) ; recalculée quand les tuiles se chargent ou que la vue change. Le liseré, que `clip` ne retire pas, est recouvert par une fine ligne de la **couleur du sol** (`colorLand` du fond, qui suit l'éclairage jour/nuit — vérifié de jour et de nuit). Essais écartés : `show3dObjects` et l'état `hide` du jeu d'objets `buildings` de Standard n'ont aucun effet sur ces empreintes.
- **Mobile — commandes de la carte.** Les boutons + / − / position recouvraient le panneau « Super-netteté / Grille 200 m » en satellite. Sur téléphone, ce panneau devient **une seule ligne de deux interrupteurs** (« Netteté », « Grille 200 m ») et le groupe zoom/position se place **juste dessous**.
- **Mobile — pied de la fiche d'enregistrement masqué.** Deux causes : (1) l'assistant (bandeau d'origine + formulaire) dépassait de la hauteur du panneau — le formulaire prenait 100 % de la hauteur *en plus* du bandeau, d'où « Annuler / Suivant » sous la barre des modules ; (2) la hauteur de l'application était `100vh`, plus grande que l'écran réellement visible quand la barre du navigateur est affichée. Corrigé : colonne flexible (le formulaire prend le reste) et unités `dvh` (avec `vh` en repli) pour l'application, l'assistant, la fiche du registre et les réglages.
- Test : `window.__hxMap` (développement seulement) permet aux tests de bout en bout de piloter la caméra. Vérifié : 60 tests unitaires, `lint`, tests de bout en bout sur téléphone (commandes sans chevauchement, couche de découpe remplie, pied de la fiche au-dessus de la barre des modules). ⚠️ À confirmer sur un vrai téléphone.

### Un agent = son propre atelier (2026-10-12) ✅
- `AgentGate` reconstruit l'atelier à chaque changement de compte (clé = compte) et la liste de masquage OSM est rangée par agent (`hailandmap.u.<compte>.hidden_buildings`, l'ancienne liste globale est effacée) : plusieurs agents sur le même appareil ne se voient plus.
- L'accès dépend de la table `agents` : les 3 administrateurs du fondateur n'y étaient pas (voir `ECOSYSTEME_HAILAND.md` §4.9) ; leur ajout attend la confirmation de leurs identifiants.

### Enregistrement complet sur téléphone (2026-10-12) ✅ — jeu complet d'un bâtiment et d'une concession à 390 × 844
Constat (parcours joué sur un écran de téléphone, captures à chaque étape) : le panneau de l'assistant prenait 58 % de l'écran, dont ~270 px d'en-tête (bandeau d'origine, titre, 5 étapes nommées, boîte du code) ; la zone de saisie ne faisait que **128 px** ; la carte n'était visible que sur ~250 px, recouverte par la colonne d'outils, et **toucher la carte pour poser l'entrée, le portail ou un bâtiment était presque impossible**. Corrections :
- **Panneau à trois hauteurs** (`AssistantAside`, poignée à toucher ou à glisser) : *mi-hauteur* à l'étape Structure (le bâtiment reste visible au-dessus, la carte est recentrée au-dessus du panneau), *plein panneau* pour les formulaires (Attributs, Accès, Vérification), *réduit* à volonté.
- **Tâche sur la carte** (`mapTask` de `AssistantFrame`) : poser l'entrée du bâtiment, le portail de la cour, retenir ou tracer un bâtiment de la concession → le panneau se réduit à **une barre** (consigne + actions : Annuler, Tracé libre / Clic auto, Défaire, Retenir / Valider) et toute la carte est libre ; au geste suivant il rouvre le formulaire. Les repères posés sur la carte et le bouton flottant « Masquer » ne captent plus les touches pendant la tâche.
- **En-tête compact** sur téléphone : titre, « Étape n sur 5 · nom », code en puce, croix pour quitter, progression fine ; bandeau d'origine sur une ligne (la demande d'un résident se déplie par « Détails de la demande »). La barre des modules et la colonne d'outils sont retirées pendant l'assistant (le pied du panneau, avec « Précédent » / « Suivant » / « Enregistrer et certifier », est toujours entièrement visible).
- **Confort tactile** : boutons et champs de 44–48 px, texte de saisie à 16 px (pas de zoom automatique sur iPhone), indication « Ctrl Entrée » masquée, `viewport-fit=cover` et `interactive-widget=resizes-content` (le clavier ne recouvre plus le pied du panneau).
- **Bug corrigé (aussi sur ordinateur)** : poser l'entrée ou le portail était **annulé au moindre déplacement de la carte** (l'effet de nettoyage des formulaires dépendait de fonctions recréées à chaque affichage et vidait le mode de pose) ; il ne s'exécute plus qu'à la fermeture (`useDirectBuildingForm`, `useCourtyardManager`).
- Tests : `tests/e2e/run.mjs` §6 joue un bâtiment direct puis une concession complets sur téléphone (tâches sur la carte, tracé au doigt, « Défaire », pied visible, envoi vérifié).

### Interface masquée par la barre du navigateur sur téléphone (2026-10-12) ✅ — capture Samsung Internet du fondateur
Constat (capture du 12/10 sur Samsung Internet, barre d'adresse en haut et barre d'outils en bas) : l'en-tête de HailandMap et le haut de la colonne d'outils étaient **coupés sous la barre d'adresse**. Cause : l'application avait la hauteur `h-screen h-dvh` ; sur ce navigateur `100vh` / `100dvh` dépassent la zone réellement visible, la page devenait plus haute que l'écran et le navigateur la décalait vers le haut. Correction : l'application est **ancrée à la zone visible** (`fixed inset-0`), le panneau de l'assistant se dimensionne en pourcentage de cette zone (et non en `dvh`), et le défilement/rebond du document est neutralisé (`overscroll-behavior: none`). Test de bout en bout : l'en-tête est entièrement visible et la page ne peut pas défiler sous la barre du navigateur. ⚠️ À confirmer sur le vrai téléphone après déploiement.

### Bouton GPS sur iPhone (2026-10-12) ✅
Le bouton « Recentrer sur ma position » essayait une seule fois en haute précision (10 s) et affichait un message générique. Il reprend maintenant le repli de NavigationX : haute précision (15 s), puis précision réduite (réseau, Wi-Fi), et en cas d'échec des consignes précises (réglages iPhone, navigateur intégré à WhatsApp/Facebook : `src/lib/geoDiagnostic.ts`, copie de celle de NavigationX). ⚠️ Non essayé sur un vrai iPhone. **Cause confirmée sur NavigationX : lien ouvert depuis WhatsApp** ; HailandMap affiche donc aussi un avertissement dès l'ouverture dans un navigateur intégré (`InAppBrowserNotice` : ouvrir dans Safari, copier le lien) — les administrateurs reçoivent les liens par WhatsApp.

### Tracé des contours façon OpenStreetMap (2026-10-24) ✅ — demande du fondateur : « pareil que sur OSM… fluide, esthétique, avec les aides et automatismes »
Étude du dépôt public de l'éditeur **iD** d'OpenStreetMap (`openstreetmap/iD`, licence ISC : copie et modification permises en gardant la mention de copyright, reprise en tête de `src/map/draw/shape.ts`) : `behavior/draw.js`, `behavior/draw_way.js`, `actions/orthogonalize.ts`, `actions/circularize.ts`, `geo/ortho.ts`, `svg/vertices.js`, feuilles `20_map.css`, `25_areas.css`, `70_fills.css`.
- **Code** : `src/map/draw/shape.ts` (géométrie pure, en pixels d'écran comme iD : équerrage adapté d'iD — seuil 13°, points presque alignés retirés, triangle rectangle —, cercle, aire, croisement, aide angle droit, longueurs ; 8 tests), `src/map/draw/editor.ts` (contrôleur : il écoute la carte quand le mode tracé est actif ; l'état reste `drawPoints` dans `App.tsx`), `src/map/draw/layers.ts` (couches `draw-*`). Les anciens gestionnaires de tracé de `handleMapClick` / `handleMapMouseMove` / double-clic d'`App.tsx` sont retirés.
- **Aspect (repris d'iD)** : surface translucide qui suit le curseur, **bande intérieure** de la couleur du bâtiment le long des murs (« remplissage partiel »), contour rouge brique `#e06e5f` (bâtiment) ou ocre (enceinte de concession) sur un liseré sombre, **sommets** blancs à liseré gris, **milieux des murs** (petits ronds gris), **halo orange** `#f6634f` au survol, sur la cible d'aimantation et sur le premier point quand on peut fermer, **longueur** du segment en cours puis de chaque mur.
- **Tracer** : un clic par angle ; **aimantation** sur les sommets puis les murs des bâtiments affichés (OSM, enregistrés, cours) et du contour lui-même (10 px / 8 px, **Alt** la coupe) ; **Maj** = angle droit ou parallèle au mur précédent ; **Retour arrière** retire le dernier point ; **Espace** pose un point sous le curseur ; fermer : clic sur le premier ou le dernier point, double-clic, **Entrée** ou **Échap**.
- **Ajuster** (contour fermé, avant validation) : glisser un sommet (avec aimantation), glisser un milieu de mur pour **ajouter un angle**, **clic droit** (ou Suppr au survol) pour retirer un sommet, glisser la surface pour **tout déplacer**, **Q = Équerrer** (proposé automatiquement si des coins sont à moins de 13° de l'angle droit, avec l'écart affiché), **O = Arrondir** (20 sommets : château d'eau, case ronde), **Ctrl+Z / Ctrl+Maj+Z**, **Entrée = Valider**. Un contour qui **se croise lui-même** est refusé (message). La barre affiche sommets, surface et tour.
- Même outil partout : tracé libre, enceinte de concession, bâtiments d'une cour (assistant) et « Retracer le contour » d'une fiche.
- **Vérifié** : `tests/e2e/draw.mjs` + `tests/e2e/draw.html` (banc sans base ni jeton : tracer, fermer, équerrer, ajouter un angle, annuler, aimanter sur un bâtiment voisin, retirer, arrondir, valider — 11 vérifications ✅). ⚠️ Sans jeton Mapbox dans la session, Mapbox GL ne dessine pas : l'aspect a été contrôlé sur le même banc avec MapLibre (copie locale non commitée). À essayer par le fondateur sur la vraie carte satellite.

### HailandX et la Flotte : ce qui concernera HailandMap (2026-10-12) 💡
- Les **vendeurs** HailandX devront être au **niveau 3** pour vendre : leur inscription enverra une **demande de certification « vendeur », prioritaire**, dans Revue → Demandes. À prévoir : un marqueur de priorité et un filtre.
- La certification des lieux reste **ici** ; la validation des livreurs, les litiges et la modération des produits iront dans une console d'administration de HailandX (proposition).
- Détail : `ECOSYSTEME_HAILAND.md` §18 et `HAILANDX.md` (dépôt `Hailand07/HailandX_Scorpion`).

## 11. Chantier « relevé sur le terrain » (demande du fondateur, 2026-11-22)

Liste tenue à jour : le fondateur peut en ajouter. ✅ fait · ⏳ à faire · 🗄️ demande une migration (accord du fondateur).

**A. Barre d'outils de l'Atelier** — ✅ (2026-11-22)
- Gardés : **Sélection** (toucher un bâtiment : sa fiche s'il est relevé ; sinon « Créer la fiche », « Dans une concession », « Corriger le contour ») et **Tracer** (contour là où la carte n'en a pas), plus la vue 2D / 3D.
- Retirés : **Bâtiment** et **Concession** (doublons des boutons de la fiche « Bâtiment sans fiche »), **Carreau 200 m** et l'interrupteur **Grille 200 m** du satellite (la grille ne sert plus qu'au code interne ; adresse publique = administrative). La grille reste affichable dans Couches, masquée par défaut.
- Barre du tracé gardée telle quelle (Fermer, Équerrer, Arrondir, Terminer, Annuler / Rétablir, Quitter).

**B. Bouton GPS** — ✅ (2026-11-22, corrigé le 2026-11-23), ⚠️ à essayer sur téléphone
- Avant : une seule lecture, aucune vérification de précision (une position réseau à plusieurs centaines de mètres s'affichait « Position actualisée »), halo décoratif, carte tournée selon le cap.
- Maintenant (`lib/geoTrack.ts`) : **suivi continu** (`watchPosition`, haute précision, après une première position rapide) ; **cercle de précision réelle** recalculé au zoom ; message « Position trouvée · ± 12 m » ou **« Position approximative · ± 250 m »** (au-delà de 30 m) puis « Position précisée » quand elle s'améliore ; la carte **suit l'agent** jusqu'à ce qu'il la déplace ; bouton : 1er appui = chercher et suivre, carte déplacée = recentrer, carte qui suit = arrêter ; carte toujours orientée au nord ; point bleu conservé au changement de fond.
- **Correction du 2026-11-23** (retour du fondateur à Nongo : point affiché ailleurs, « Position approximative », point qui saute). Cause ✅ : la version du 22 affichait d'abord une **position rapide par le réseau** (parfois à plusieurs kilomètres) en zoom 18, et laissait les lectures réseau et GPS **alterner**. Maintenant : **GPS seul** (haute précision) ; on garde la **meilleure lecture récente** (une lecture nettement moins précise est ignorée pendant 20 s : `acceptFix`) ; une position au-delà de 150 m est montrée avec son cercle entier, **sans suivre**, et la carte se recentre dès que le GPS est précis ; si la position reste imprécise après 20 s, l'appli explique le réglage à changer (iPhone : « Position exacte » ; Android : « Précision de la localisation Google » et « position exacte » dans Chrome ; ordinateur : pas de GPS) — `describeImprecise`.
- **Sur ordinateur** (capture du fondateur sur Windows, 2026-11-22 : point bleu dans la mer au large de Coléah alors qu'il était à Nongo) : un ordinateur n'a pas de GPS ; Windows / Chrome estiment la position par les réseaux Wi-Fi voisins, souvent à des kilomètres à Conakry, **même quand la précision annoncée est bonne**. Désormais, sur ordinateur (`isDesktopDevice`), la position est toujours présentée comme « Position estimée par l’ordinateur », jamais suivie, avec le conseil d'utiliser un téléphone sur le terrain ou la recherche au bureau.

**C. Recherche** — ✅ (2026-11-22), ⚠️ à essayer
- Avant : seulement les bâtiments déjà relevés (59).
- Maintenant (`CommandPalette`, `lib/placeSearch.ts`) : **coordonnées collées** (« 9.6412, -13.6203 », dans les deux ordres) ; **fiches relevées** (code public ou interne, repère, quartier) ; **quartiers et communes** (403 quartiers en base : la carte cadre le quartier et **teinte toute sa surface** en jaune translucide — plus léger de près pour voir les toits — avec la frontière en trait plein ; une pastille en haut donne le nom et la superficie, « ✕ » efface ; la surface reste au changement de fond, 2026-11-23). **Tous les niveaux** (2026-11-23) : pays (Guinée, frontière simplifiée `public/geo/guinee.geojson`, 31 Ko, chargée à la demande), région, préfecture / ville, commune, quartier — chacun son style (`map/areaStyles.ts`) : pays rouge, région violet, préfecture bleu, commune turquoise, quartier jaune ; plus le niveau est grand, plus la teinte est légère et le trait épais ; pastille « Commune de Ratoma · 34 km² » ; **lieux et rues** (Mapbox Search Box, Guinée, les plus proches d'abord — la couverture des lieux guinéens par Mapbox est inégale ⚠️) ; puis les commandes.
- La commune et le quartier affichés pour un bâtiment pas encore relevé viennent des **vraies limites** (point dans le polygone), et non plus de tranches de longitude.
- Chargement des bâtiments **par pages de 1 000** (au-delà, la réponse était tronquée sans message).

**D. Modifier un bâtiment ou une concession** — ⏳
1. ✅ (2026-11-23, ⚠️ à essayer) « **Ajuster…** » dans Fiche → Modifier → Contour : le contour actuel s'ouvre sur la carte, fermé, angles prêts à glisser (tirer le milieu d'un mur ajoute un angle, clic droit retire un angle, glisser la surface déplace un peu le tout), « Terminer » puis justification ; « Retracer… » reste pour tout redessiner.
2. 🗄️ **Point d'entrée** déplaçable sur la carte : la base n'accepte pas `entry_point_geom` dans une révision (`fn_revision_fields`) ; seule la note texte se modifie aujourd'hui.
3. 🗄️ « **Déplacer** » un contour mal placé (aujourd'hui refusé : le nouveau contour doit recouvrir la moitié de l'ancien), administrateur, avec justification ; quartier et commune recalculés.
4. 🗄️ **Quartier et commune corrigeables** (aujourd'hui bloqués par la base même s'ils sont faux).
5. 🗄️ **Concession** : ajouter ou retirer un bâtiment dans une concession déjà enregistrée ; unités modifiables depuis la fiche.

**E. Autres points relevés** — ⏳
- Le repli « commune inconnue → Ratoma » du calcul administratif (`resolveAdministrativeHierarchy`) peut annoncer Ratoma hors de Conakry : à remplacer par « hors des limites connues ».


## 12. Relevés Flotte (HailandX §84, 2026-12-01) — ✅ code ; ✅ migration `2026-12-10_releve_decision.sql` (dépôt HailandX) appliquée en production le 2026-12-01

Depuis HailandX §82, le client n'indique plus chez lui : le livreur l'appelle pour les indications, puis à la porte relève la position, la photo de la façade et le nom de l'adresse (§83, table partagée `field_surveys`).
- **Revue → « Relevés Flotte »** (onglet ouvert par défaut ; `src/v2/views/RelevesPanel.tsx`, `src/lib/releves.ts`) : « À vérifier · n », « Approuvés », « Refusés » ; photo de la façade (stockage privé `hx-preuves`, lien temporaire), nom, repère, livreur, quartier, « Voir la porte sur la carte ».
- « **Approuver le relevé** » (`fn_releve_accepter`) : l'adresse du client est créée à la porte ; niveau 3 aussitôt si la porte est dans un bâtiment certifié, sinon « **Certifier ce bâtiment (niveau 3)** » ouvre le parcours de certification habituel sur cette adresse. « Refuser… » (`fn_releve_refuser`) demande un motif de 10 caractères.
- Onglet « Demandes » : les points « à guider par appel » de HailandX n'y figurent plus (`loadDeclarations` les écarte).

## 13. Dernier kilomètre : vérification des chemins (HailandX §104, lots DK2 et DK3) — ✅ code (2026-12-08) ; ✅ migration `2027-01-02_chemins_decision.sql` (dépôt HailandX) appliquée en production

Flotte enregistrera le chemin du livreur entre la fin de la route (Mapbox) et la porte du client (lots T1, DK1). HailandMap aura un écran pour **afficher, superposer, affiner et certifier** ces chemins, rattachés à l'adresse ou au bâtiment, avec un niveau de confiance qui monte à chaque passage. Comme pour les relevés Flotte (§12) : Flotte collecte, **seul HailandMap certifie**. Les chemins certifiés complètent l'itinéraire de la livraison suivante jusqu'à la porte (lot DK3). Données gardées pour toujours. Voir `ECOSYSTEME_HAILAND.md` §23 et `ECONOMIE_HAILAND.md`.

- **Revue → « Chemins »** (`src/v2/views/CheminsPanel.tsx`, `src/lib/chemins.ts` testé) : « À vérifier · n », « Bord de route », « Certifiés », « Rejetés » (fonction `fn_chemins`, agents seulement). Plan schématique sans jeton : bâtiments du registre autour, chemin brut (points imprécis en rouge), **autres passages vers la même adresse** (violet), fin de la route (carré), porte (rond rouge), chemin affiné (vert).
- **Affiner** : retirer les points moins précis que N m (25 par défaut), lisser le tracé (tolérance en mètres, Douglas–Peucker), finir exactement à la porte. Le chemin brut reste intact (`points`) ; le tracé certifié va dans `points_certifies`.
- **Décider** (`fn_chemin_decider`) : « Certifier ce chemin » (refusé s'il ne finit pas à moins de 40 m de la porte ou s'il est plus de 1,5 fois plus long que le chemin parcouru), « Porte au bord de la route », « Rejeter… » (motif de 10 caractères). « Voir la porte sur la carte » ouvre l'atelier sur la porte.
- **Ensuite** (DK3, côté HailandX) : à la livraison suivante à cette adresse, Flotte et le suivi du client dessinent ce chemin en pointillé blanc après l'itinéraire, jusqu'à la porte.
- Banc e2e : parcours « Revue → Chemins » ajouté ; corrigé au passage : la Revue s'ouvre sur « Relevés Flotte » (le banc clique maintenant « Demandes »), les lectures par `rpc` ne comptent plus comme des écritures, le journal de connexion (§94) est la seule écriture attendue à l'ouverture — **31/31 contrôles**.

## 14. Fiche du lieu dans les Relevés Flotte (HailandX §108, 2026-12-09) — ✅ code ; ✅ migration `2027-01-10_lieu_releve.sql` (dépôt HailandX) appliquée en production le 2026-12-09
- **Modèle commun** `src/lib/lieu.ts` (copie identique de `packages/kit/src/lieu.ts` de HailandX_Scorpion, + `lieu.test.ts`) : type de lieu, cour, portail, couleur, bâtiments numérotés (usage, occupation, étages, appartements par étage, étage et porte du client).
- **Revue → Relevés Flotte** (`v2/views/RelevesPanel.tsx`) : quand le livreur a relevé le lieu après la remise, la fiche s'affiche avec un **plan schématique à l'échelle** (cour en pointillé orange, bâtiments numérotés, portail) et une ligne par bâtiment (« contour repris de la carte » ou « à tracer », le client).
- **Certifier ce bâtiment** est pré-rempli depuis la fiche (`prefillDepuisReleve`, `App.tsx → handleCertify`) : type (habitation → R, commerce → C, mixte → M, bureau → A), étages, repère et contour du bâtiment du client.
- L'approbation (`fn_releve_accepter`) reporte l'étage et la porte du client sur son adresse.
- **Suite (étape 4 du plan)** : nouveau formulaire d'enregistrement sur le même parcours (toucher les bâtiments au lieu de les compter, fiches adaptatives, « Comme le n° 1 », options rares dans « Plus », contrôle final) et pré-remplissage complet d'une concession.


## 15. Revue → Façades (HailandX §123, 2026-12-19, maquette validée par le fondateur) — ✅ code ; ✅ migration `2027-01-15_revue_facades.sql` (dépôt HailandX) appliquée en production le 2026-12-19
- **Onglet « Façades »** (`src/v2/views/FacadesPanel.tsx`, `src/lib/facades.ts` + `facades.test.ts`) après « Chemins » : filtres « À vérifier », « Signalées », « Acceptées », « Rejetées » (fonction `fn_facades_revue`, agents seulement). Pour chaque photo : la photo (stockage privé `hx-preuves`, adresse signée), la **vue du ciel** (image Mapbox statique), la façade déjà connue ou la photo contestée ; auteur (client, vendeur, livreur ; téléphone masqué), quartier, commune, Hailand Code, niveau de l'adresse.
- **Décider** : « Accepter la photo » / « Rejeter… » (motif d'au moins 5 caractères, envoyé à l'auteur) par `fn_facade_client_decider` ; pour un signalement, « Le client a raison : retirer la photo » / « La photo est juste : la remettre » par `fn_facade_signalement_decider`. « Voir l'adresse sur la carte », « Agrandir la photo », raccourcis a, r, ↑, ↓.
- Banc e2e : parcours « Revue → Façades » ajouté (35/35 contrôles).

## 10. Journal des mises à jour

| Date | Changement |
|---|---|
| 2026-10-02 | Création de la fiche : rôle, structure, flux d'enregistrement, règles de génération des codes, persistance, problèmes constatés. |
| 2026-10-02 | Hook de démarrage de session (`.claude/hooks/session-start.sh` : dépendances + rappel du contexte), contrôle des liens `.md`, §14 de l'écosystème — aucun changement fonctionnel de l'application. |
| 2026-10-02 | Ajout du contrôle automatique de documentation (`scripts/check-docs.mjs`, script `check:docs`, hook `.githooks/pre-commit`, workflow GitHub) — aucun changement fonctionnel de l'application. |
| 2026-10-02 | Base relue (connecteur Supabase) : politiques ouvertes confirmées, `buildings` sans trigger de rattachement quartier, `fn_get_building_navigation_entry` disponible ; voir `ECOSYSTEME_HAILAND.md` §4.4–4.5. |
| 2026-10-02 | Réconciliation avec `main` (PR #1 et #2 déjà fusionnées) ; copie de `ECOSYSTEME_HAILAND.md` révision 8 ; correction de la mention obsolète sur le README — aucun changement fonctionnel de l'appli. |
| 2026-10-02 | `check-docs` : règle 5 (synchronisation d'`ECOSYSTEME_HAILAND.md` avec Lynx) ; écosystème révision 9 — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 10 : niveaux de précision 1/2/3 définis par le fondateur (§3.4) ; HailandMap reste l'acteur du niveau 3 (vérification, enregistrement, certification) — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 11 : NavigationX utilise l'adressage administratif (grille conservée par HailandMap), code provisoire aléatoire côté NavigationX — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 12 : test de la déduction du quartier par polygone (chevauchements de quartiers à arbitrer) — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 13 : règles de déduction du quartier validées (fonction SQL proposée dans le dépôt Lynx, non appliquée) — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 14 : fonction `fn_resolve_admin_address` créée en base (utilisable aussi par HailandMap pour le quartier/commune) — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 15 : table `declarations` proposée (HailandMap la lira pour vérifier et relier au cadastre, niveau 3) — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 16 : un compte peut avoir plusieurs domiciles (table `declarations`) — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 17 : clé Supabase de repli de NavigationX rejetée ; refonte NavigationX phases 1-2 — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 18 : refonte NavigationX phases 1 à 3 codées ; les déclarations des résidents (niveaux 1 et 2) resteront à lire et vérifier par HailandMap quand la table `declarations` existera — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 19 : réglages d'authentification Supabase relevés (§4.7) et refonte NavigationX phase 4 — aucun changement fonctionnel de l'appli. |
| 2026-10-03 | Écosystème révision 20 : refonte NavigationX terminée ; NavigationX n'écrit plus jamais dans `buildings` (HailandMap reste seul à certifier) — aucun changement fonctionnel de l'appli. |
| 2026-10-04 | Authentification des agents : écran de connexion par code, auteur réel des écritures (fin de `admin-1` / `admin-auto`), contrôle d'accès par table `agents` (proposée) avec mode transition ; règles de fermeture de l'écriture publique proposées (non appliquées). |
| 2026-10-04 | Table `agents` et fonctions `is_agent()` / `is_admin()` **appliquées en base** (accord explicite du fondateur, après sauvegarde) : aucune règle existante modifiée ; le mode transition disparaît (0 agent déclaré : les comptes doivent être ajoutés). |
| 2026-10-04 | Synchronisation de `ECOSYSTEME_HAILAND.md` (révision 26) : vision « Guinée numérique » de NavigationX (§15) — l'équipe Hailand vérifiera les institutions (hôpitaux, pompiers, gendarmerie, écoles) ; outils de vérification/badge côté HailandMap à concevoir plus tard — documentation seule, rien codé. |
| 2026-10-04 | Refonte « Atelier v2 » : maquettes (thème gris, bleu d'action, 5 modules, assistant de création en 5 étapes) **validées par le fondateur** ; plan de reconstruction en 8 phases consigné (§9 ter) — documentation seule, rien codé. |
| 2026-10-04 | Refonte phase 0 : coque Atelier v2 (barre du haut, rail des modules, barre d'état) et thème gris/bleu derrière l'interrupteur `?ui=v2` ; v1 inchangée par défaut, aucune modification du formulaire d'enregistrement ni des écritures en base. |
| 2026-10-04 | Refonte phase 1 : barre d'outils de l'Atelier (V/B/C/P, 2D/3D, tracé libre contextuel) et état dans la barre d'état, v2 seulement ; réglages de carte existants réutilisés, formulaire d'enregistrement et écritures en base inchangés. |
| 2026-10-04 | Refonte phase 2a : assistant de création projeté dans l'inspecteur de droite avec barre des 5 étapes (v2 seulement) ; formulaires, codes et écritures inchangés, simple signal `onStageChange` ajouté ; rien enregistré pendant les tests. |
| 2026-10-04 | Correction de la phase 2 : assistant de création reconstruit selon les maquettes validées (Structure, Attributs, Accès, Vérification, aperçu 3D, contrôles), logique des formulaires extraite en hooks sans changement de comportement ; rien enregistré pendant les tests. |
| 2026-10-04 | Atelier v2 : écran Atelier reconstruit selon les maquettes (panneau Territoire/Couches, inspecteur de sélection, légende, Ctrl K, boîte Activité) ; interface seulement, logique inchangée. |
| 2026-10-04 | Modules Revue, Registre, Pilotage et Territoire v2 reconstruits selon les maquettes ; décisions de revue branchées sur les fonctions existantes ; exports et maintenance du registre conservés. |
| 2026-10-04 | Atelier v2 adapté au téléphone (barre d'onglets, feuille du bas, Revue en pile) ; v1 inchangée par défaut. |
| 2026-10-04 | Finitions v2 : panneau gauche masqué pendant la création, redimensionnement de la carte, coordonnées du curseur, mode Carte du Registre, interrupteur d'interface dans les Réglages. |
| 2026-10-04 | Premier compte déclaré dans `agents` (rôle `admin`, compte du fondateur) avec son accord explicite ; aucune autre donnée ni règle modifiée. |
| 2026-10-04 | Deuxième compte `admin` déclaré dans `agents` (connexion par téléphone du fondateur, numéro de test Supabase), accord explicite ; l'e-mail étant limité en envois, le téléphone sert de secours. Aucune autre donnée modifiée. |
| 2026-10-04 | L'Atelier v2 devient l'interface par défaut (`?ui=v1` ou Réglages pour revenir à l'ancienne) ; changement de valeur par défaut dans `uiVersion.ts` ; jeton Mapbox ajouté aux variables du projet Vercel (`VITE_MAPBOX_ACCESS_TOKEN`) : la carte était vide faute de jeton. |
| 2026-10-05 | Version 3 de l'interface (validée sur artefact) : écran d'ouverture et connexion refaits (téléphone d'abord, code en 6 cases), Atelier sans panneau de droite (fiche flottante près du bâtiment), dock d'outils, fond de carte Plan/Satellite/Rues, zoom regroupé, pastille de progression, panneau gauche repliable. Logique métier et base inchangées. |
| 2026-10-05 | Retrait de l'import d'objets 3D (GLTF, `house.glb`) qui n'était qu'un essai : bouton « Importer Objet 3D », liste des objets placés, mode de placement, couche Mapbox `model`, type `Placed3DModel` et fichier `utils/houseModelData.ts` supprimés ; le tracé de volumes 3D reste. Retrait de la pastille de progression en haut à gauche de l'Atelier v3. Aucune base touchée. |
| 2026-10-05 | Suppression du menu d'édition 3D (`components/Edit3DMenu.tsx`, bouton « Édit » en v1, outil « Volumes 3D » du dock en v2) à la demande du fondateur. Les volumes 3D existants restent affichés ; une fonction équivalente sera intégrée plus tard. Aucune base touchée. |
| 2026-10-05 | Nettoyage sans changement de comportement : ancienne interface (v1) retirée (interrupteur `?ui=v1` et Réglages supprimés), code mort supprimé (Sidebar, Dashboard, ValidationsView, BuildingsView, ZonesView, BuildingPanel, AgentHistoryModal, agentHelper, anciens formulaires et leur moteur, HUD et modale de tracé 3D) ; la logique d'enregistrement est conservée dans `src/registration/` ; fichiers de référence de l'éditeur OSM iD retirés ; exports et types inutilisés supprimés. `App.tsx` passe de 8 570 à 7 500 lignes, 12 000 lignes retirées au total. Aucune base touchée. |
| 2026-10-05 | Nettoyage (suite) : **fin d'une écriture automatique en production** — à chaque ouverture, l'application recalait la commune des fiches et les mettait à jour en base ; ce recalage n'est plus lancé que depuis « Maintenance » du Registre. Données de démonstration supprimées (plus de repli silencieux), bandeau d'erreur de chargement avec « Réessayer », protections globales de `main.tsx` retirées, tracés 3D manuels du navigateur effacés. Vérifié : aucune écriture au chargement, enregistrement d'un bâtiment (envoi intercepté, base non touchée), base injoignable. |
| 2026-10-05 | Découpage d'`App.tsx` (8 570 → 4 400 lignes depuis le début du nettoyage) : modules `src/map/` (constantes, géométrie, grille 200 m, volumes 3D, couches Mapbox), hook `useRegistry`, fenêtre des réglages à part ; ancienne barre latérale cachée (780 lignes) supprimée. **Retraits** : guidage GPS simulé et itinéraire de démonstration, journal d'appels (42 appels), bouton « Tout valider » du panneau d'un carreau (attribuait des codes **aléatoires** et activait les fiches en base). Les erreurs des décisions de la Revue sont maintenant affichées au lieu d'être ignorées. Vérifié : aucune erreur de page, aucune écriture au chargement, enregistrement (envoi intercepté), bandeau d'erreur si la base est injoignable, fenêtre des réglages. Aucune base touchée. |
| 2026-10-05 | **Tests automatiques** : Vitest (35 tests : géométrie, grille 200 m, volumes 3D, codes Hailand, adressage, exports) et test de bout en bout (21 contrôles, base simulée), workflow GitHub `tests.yml`. **Défaut corrigé grâce au test** : les fiches créées par l'assistant étaient signées `admin` (codé en dur dans `useDirectBuildingForm`, `useCourtyardManager` et le repli de `supabase.ts`) au lieu de l'agent connecté ; elles portent maintenant l'identifiant de l'agent. Les fiches déjà enregistrées gardent `admin`. Aucune base touchée. |
| 2026-10-05 | Découpage d'`App.tsx` (4 400 → 2 950 lignes) : les gestionnaires `load`, `click` et `mousemove` de la carte sont déplacés dans `src/map/handlers/` sans changement de comportement (le `ctx` fourni est un instantané pris à l'initialisation, comme les fermetures d'avant). Vérifié : lint, 35 tests unitaires, 21 contrôles de bout en bout (dont création d'un bâtiment sur la vraie carte). |
| 2026-10-05 | Fin de la partie 1 du nettoyage : indicateurs et gestionnaires du tracé 3D manuel (toujours inactifs) retirés d'`App.tsx` et des gestionnaires de carte, type `RouteInfo` supprimé, trois fonctions utilitaires de `map/layers.ts` rendues privées. Le masquage OSM reste dans `localStorage` (déplacement en base = partie 3). Vérifié : lint, 35 tests, 21 contrôles de bout en bout. |
| 2026-10-05 | **Plan de la partie 2 (sécurité de la base) préparé, rien appliqué** : export de sécurité en lecture seule (11 tables, effectifs recomptés), script `migrations/proposed/2026-10-05_partie2_securite.sql` (étapes A–C, remplace la proposition du 04/10 en corrigeant les règles `zones`/`validations` pour l'upsert) et `migrations/proposed/PLAN_PARTIE2.md` ; relevé : écriture publique ouverte sur 8 tables métier et 4 référentiels, téléphones de `profiles` lisibles par tous. |
| 2026-10-05 | **Partie 2 appliquée en base** (accord explicite du fondateur, données de développement) : écriture publique fermée (agents pour le cadastre, admins pour suppressions/référentiels/profils), lecture de `declarations` ouverte aux agents, téléphones de `profiles` restreints, alertes Supabase traitées ; script réel `migrations/2026-10-05_partie2_securite.sql` (le plan `migrations/proposed/` est supprimé). Vérifié en SQL sous les rôles anon/authenticated/agent. Aucun changement de code. |
| 2026-10-05 | Écosystème révision 37 : plan de rattachement des personnes aux bâtiments (§16) — constat : HailandMap ne lit pas `declarations` (les demandes de certification n'arrivent pas), l'assistant pense « un bâtiment = un demandeur », `claimed_by`/`non_reclame` obsolètes ; prochaine étape proposée : file « Demandes », table des unités, rattachement manuel et automatique. Rien codé. |
| 2026-10-05 | Écosystème révision 38 : décisions du fondateur — code public = code administratif (code de grille interne) ; niveau = celui du bâtiment ; rattachement officiel seulement dans un bâtiment certifié (niveau 3) avec choix de l'emplacement, indices de niveau 2 non comptés ; à la certification, le bâtiment reprend le code des déclarations de niveau 2 du polygone. Rien codé. |
| 2026-10-05 | **Rattachement des personnes aux bâtiments (étape 1 du §16.5)** : en base, table `building_units`, colonnes `buildings.geom_pg/admin_code/admin_seq` et `declarations.unit_id/link_method/linked_at/anchor_point`, déclencheurs de code public et de rattachement automatique/rétroactif, fonctions `fn_agent_link_declaration` et `fn_sync_building_units`, vue `v_building_occupancy` ; 36 bâtiments certifiés ont reçu leur code public. Test SQL joué puis annulé (6 scénarios : rattachement GPS, choix d'unité, unité étrangère refusée, changement de bâtiment refusé, cour → bâtiment, rattachement rétroactif avec le même code, refus pour un visiteur). Dans l'appli : Revue → Demandes, unités générées et enregistrées, « maison familiale ou local unique » / « plusieurs logements ou locaux », code public et personnes rattachées sur la fiche. Vérifié : lint, 41 tests unitaires, 27 contrôles de bout en bout. |
| 2026-10-05 | Écosystème révision 40 : étape 2 du §16.5 codée dans NavigationX (lecture du rattachement, choix de l'emplacement) ; aucun changement de code ni de base côté HailandMap. |
| 2026-10-05 | Écosystème révision 41 : NavigationX affiche l'avis de certification et un style propre au niveau 3 ; aucun changement de code ni de base côté HailandMap. |
| 2026-10-06 | **Deux parcours distincts** (enregistrement direct / certification demandée, bandeau, pré-remplissage, rattachement garanti), **bâtiments enregistrés reconnus** sur la carte (« Voir la fiche »), plus de fausse fiche pour les bâtiments OSM, **masquage OSM automatique** sous tout bâtiment ou concession enregistré (remplacement des bâtiments du fond Standard), **fiche du bâtiment** avec historique et **modifications contrôlées** (justification, proposition d'agent, décision d'administrateur, conflit), migration `2026-10-06_revisions.sql` appliquée. Vérifié : lint, 54 tests unitaires, 37 contrôles de bout en bout (vraie carte), test SQL annulé (8 scénarios). |
| 2026-10-06 | Fin de la liste « reste à faire » : correction du **contour** et édition des **unités** par révision justifiée, **refus motivé** des demandes de certification (migration `2026-10-06_unites_contour_refus.sql`). Vérifié : test SQL annulé (9 scénarios), 54 tests unitaires, 41 contrôles de bout en bout. |
| 2026-10-06 | Écosystème révision 44 : rattachement à un bâtiment certifié sur **confirmation visuelle** du résident dans NavigationX (appliqué en base, `link_method = 'resident'`) ; la Revue affiche ce rattachement comme « choisi ou confirmé par le résident ». |
| 2026-10-06 | Écosystème révision 45 (§14 : enregistrement guidé de NavigationX terminé) — documentation seule, rien ne change dans HailandMap. |
| 2026-10-06 | Masquage OSM sans trace (découpe des empreintes exactes + recouvrement du liseré), mobile : réglages du satellite sur une ligne et zoom en dessous, pied de la fiche d'enregistrement visible (colonne flexible, unités `dvh`). |
| 2026-10-06 | Masquage : la découpe est réappliquée après un changement de fond de carte (Plan → Satellite → Plan recréait la source vide) ; test de bout en bout correspondant. |
| 2026-10-12 | Un agent = son propre atelier (atelier reconstruit par compte, liste de masquage par agent). |
| 2026-10-12 | 3 administrateurs officiels ajoutés dans `agents` (5 admins) : ils accèdent à HailandMap. |
| 2026-10-12 | Enregistrement complet sur téléphone : panneau à trois hauteurs, tâches sur la carte (entrée, portail, tracé) avec barre réduite, en-tête compact, cibles tactiles, correction de l'annulation de la pose au déplacement de la carte ; test de bout en bout bâtiment + concession à 390 × 844. |
| 2026-10-12 | Téléphone (Samsung Internet) : l'application est ancrée à la zone visible (fixed inset-0), l'en-tête n'est plus coupé sous la barre d'adresse ; panneau de l'assistant en pourcentage de la zone visible. |
| 2026-10-12 | Bouton GPS : repli en précision réduite et consignes iPhone (copie de `geoDiagnostic`). |
| 2026-10-12 | Avertissement dès l'ouverture dans un navigateur intégré (WhatsApp) : ouvrir dans Safari, copier le lien. |
| 2026-10-12 | Documentation : HailandX, Flotte et Scorpion cadrés (§18 de l'écosystème) ; demandes de certification « vendeur » prioritaires à prévoir dans Revue → Demandes. |
| 2026-10-13 | Revue → Demandes : les demandes de certification **prioritaires** (vendeurs HailandX, table `certification_priorities`) passent en tête avec le badge « PRIORITAIRE · boutique … » ; lecture sans effet si la table est illisible. |
| 2026-10-16 | Nouveau fichier `BASE_DE_DONNEES.md` (explication de chaque table de la base partagée, tables inutilisées, recettes SQL) copié ici ; règle 6 ajoutée à `check:docs` (une table créée dans un `.sql` doit y être décrite) ; écosystème révision 86 — aucun changement de code applicatif dans HailandMap. |
| 2026-10-20 | Écosystème révision 87 : plan « Flotte Nuit, écrans d'ouverture, logos » (dépôt HailandX_Scorpion) — aucun changement de code dans HailandMap. |
| 2026-10-20 | Écosystème révision 88 : logos, icônes et écrans d'ouverture des applications du dépôt HailandX_Scorpion — aucun changement de code dans HailandMap. |
| 2026-10-20 | Écosystème révision 89 : Flotte (carte Hailand Nuit, parcours refait, navigation avancée) dans le dépôt HailandX_Scorpion — aucun changement de code dans HailandMap. |
| 2026-10-21 | Écosystème révision 90 et BASE_DE_DONNEES révision 2 : missions Flotte au bâtiment certifié exact (plus d'arrondi du dépôt), bâtiments surlignés, plafond d'espèces réglable (dépôt HailandX_Scorpion) — aucun changement de code dans HailandMap. |
| 2026-10-21 | Écosystème révision 91 : migration Flotte « bâtiments exacts » appliquée en production — aucun changement de code dans HailandMap. |
| 2026-10-23 | Chargement « HX » commun à l'écosystème : `src/components/Chargement.tsx` (copie conforme de `packages/ui/src/Chargement.tsx` de HailandX_Scorpion), styles `hx-chargement*` dans `index.css` ; utilisé dans le panneau Modifications et l'arborescence territoriale. Écosystème révision 104 (concurrence par les prix dans HailandX). |
| 2026-10-23 | Écosystème révision 105 : simulation complète acheteur ↔ vendeur dans HailandX — aucun changement de code dans HailandMap. Constat : les 4 comptes d'essai sont administrateurs (`agents`). |
| 2026-10-24 | Écosystème révision 106 et BASE_DE_DONNEES révision 11 : corrections de la simulation HailandX (litiges, grand livre, notifications) — aucun changement de code dans HailandMap. |
| 2026-10-24 | Écosystème révision 107, BASE_DE_DONNEES révision 12 : migration des corrections HailandX appliquée en production. |
| 2026-10-24 | Écosystème révision 108 : plan HailandPay et Syli (argent de test) dans HailandX — aucun changement de code dans HailandMap. |
| 2026-10-24 | Écosystème révision 109, BASE_DE_DONNEES révision 13 : base HailandPay (portefeuilles en Syli) dans HailandX — aucun changement de code dans HailandMap. |
| 2026-10-24 | Écosystème révision 110 : écrans HailandPay (HailandX, Vendeur, Flotte, Console) — aucun changement de code dans HailandMap. |
| 2026-10-24 | Écosystème révision 111 : essai complet HailandPay en Syli (HailandX) — aucun changement de code dans HailandMap. |
| 2026-10-24 | Écosystème révision 112 : corrections HailandPay H1 à H5 (HailandX) — aucun changement de code dans HailandMap. |
| 2026-10-24 | Tracé des contours façon OpenStreetMap (éditeur iD, licence ISC) : surface élastique, bande intérieure, sommets et milieux de murs, halo, aimantation sur les bâtiments voisins, angle droit (Maj), phase « ajuster » (glisser, ajouter, retirer, déplacer), équerrer (Q, adapté d'iD), arrondir (O), annuler / rétablir, longueurs, contour croisé refusé ; `src/map/draw/` (8 tests) et banc `tests/e2e/draw.mjs` (11 vérifications). Écosystème révision 113. |
| 2026-10-25 | Écosystème révision 114, BASE_DE_DONNEES révision 14 : paiement en ligne Chap Chap Pay dans HailandX — aucun changement de code dans HailandMap. |
| 2026-10-25 | Écosystème révision 115, BASE_DE_DONNEES révision 15 : annulation automatique des commandes en ligne impayées (HailandX) — aucun changement de code dans HailandMap. |
| 2026-11-13 | Écosystème révision 131, BASE_DE_DONNEES révision 22 : refonte de lancement de HailandX (§51) — localisation renforcée (tentatives cumulées, bâtiment hors du cercle, adresse désignée sans GPS, photo du portail), HailandX Vendeur simplifié, SMS au vendeur ; colonnes `declarations.located_by` et `gate_photo_path` ⏳ à appliquer sur la base partagée (ajout seulement, aucun effet sur ce dépôt tant que la valeur reste `gps`). Aucun changement de code ici. |
| 2026-11-13 | Écosystème révision 132, BASE_DE_DONNEES révision 23 : migration `2026-11-09_adresse_designee.sql` appliquée sur la base partagée (colonnes `declarations.located_by` et `gate_photo_path` ; déclencheurs de `declarations` remplacés, comportement inchangé pour `located_by = gps`) ; frais de livraison HailandX remis. Aucun changement de code ici. |
| 2026-11-13 | Écosystème révision 133, BASE_DE_DONNEES révision 24 : HailandX — lien de localisation envoyé au destinataire (table `address_requests`, adresse écrite dans `declarations` au compte du demandeur) et correction du point de remise par le livreur (migration ⏳ à appliquer) ; rappel : `declarations.declared_label` n'admet que Domicile, Travail, Autre. Aucun changement de code ici. |
| 2026-11-13 | Écosystème révision 134, BASE_DE_DONNEES révision 25 : migration `2026-11-10_lien_adresse_correction.sql` appliquée sur la base partagée (table `address_requests`, colonnes `parcels.dropoff_fix_*`). Aucun changement de code ici. |
| 2026-11-13 | Écosystème révision 135 : NavigationX reprend la désignation sans GPS de HailandX (« hors du cercle », « pas sur place ») et écrit `declarations.located_by` ; ces adresses ne sont jamais rattachées d'office à un bâtiment certifié. Aucun changement de code ici. |
| 2026-11-14 | Écosystème révision 136, BASE_DE_DONNEES révision 26 : nouvelle colonne de la table partagée `declarations.temporary_until` (adresse temporaire d'un client de HailandX livré hors de son domicile ; migration ⏳ à appliquer). Vide pour toutes les adresses existantes. |
| 2026-11-14 | Écosystème révision 137, BASE_DE_DONNEES révision 27 : `declarations.temporary_until` appliquée en production ; règle « adresse toujours repérée sur place » commune à HailandX et NavigationX. Aucun changement de code ici. |
| 2026-11-14 | BASE_DE_DONNEES révision 28 : 21 catégories ajoutées et `shops.category_ids` (plusieurs catégories par boutique HailandX ; migration à appliquer). Tables propres à HailandX : aucun effet ici. |
| 2026-11-15 | BASE_DE_DONNEES révision 29 : catégories multiples des boutiques HailandX appliquées en production (31 catégories). Aucun effet ici. |
| 2026-11-17 | ÉCOSYSTÈME révision 138 : connexion numéro + mot de passe dans HailandX en attendant la vérification par WhatsApp (`HAILANDX.md` §59). Aucun effet ici (HailandMap : code par e-mail ou SMS des agents). |
| 2026-11-18 | ÉCOSYSTÈME révision 139 : passage au mobile décidé (`HAILANDX.md` §60). HailandMap : rien pour l'instant (décision du fondateur) ; plus tard, installable sur ordinateur puis logiciel (Tauri) si besoin. |
| 2026-11-18 | ÉCOSYSTÈME révision 140 : installation sur l'écran d'accueil réservée aux vendeurs (HailandX et Console retirés). Aucun effet ici. |
| 2026-11-18 | ÉCOSYSTÈME révision 141, BASE_DE_DONNEES révision 30 : table `payout_requests` (demandes de retrait des vendeurs HailandX, `HAILANDX.md` §62 ; migration à appliquer). Aucun effet ici. |
| 2026-11-20 | ÉCOSYSTÈME révision 142, BASE_DE_DONNEES révision 31 : migration des retraits des vendeurs HailandX appliquée en production (`payout_requests`). Aucun effet ici. |
| 2026-11-20 | ÉCOSYSTÈME révision 143 : HailandPay retiré des applications HailandX (base inchangée), partage iPhone corrigé, « Retirer » pour les livreurs, « Mes informations » (`HAILANDX.md` §63) — aucun changement pour ce dépôt. |
| 2026-11-22 | ÉCOSYSTÈME révision 144, BASE_DE_DONNEES révision 32 : créneau et zone de livraison de la Flotte HailandX (`orders.delivery_date`, réglages `livraison_*`, `HAILANDX.md` §64) — aucun changement pour ce dépôt. |
| 2026-11-22 | §11 (nouveau) : chantier « relevé sur le terrain ». **Outils** : Sélection et Tracer seulement (Bâtiment, Concession, Carreau 200 m retirés ; grille masquée). **GPS** : suivi continu, cercle de précision réelle, avertissement au-delà de 30 m, carte qui suit l'agent. **Recherche** : coordonnées, quartiers et communes (limite surlignée), lieux Mapbox ; commune et quartier par les vraies limites ; bâtiments chargés par pages. Reste : ajuster le contour, point d'entrée, et 3 changements de base. |
| 2026-11-23 | §11 : **GPS corrigé** (retour du fondateur à Nongo : position fausse et qui saute — plus de position réseau, meilleure lecture gardée, conseils de réglage si imprécis) ; **« Ajuster… » le contour** d'un bâtiment enregistré (angles déplaçables). Le point d'entrée passe dans les changements de base (🗄️). Sur ordinateur, la position est présentée comme une estimation (pas de GPS). |
| 2026-11-23 | §11 C : quartier ou commune trouvé par la recherche — **toute la surface teintée** (et non plus seulement la frontière), pastille « nom · superficie · ✕ », conservée au changement de fond de carte. |
| 2026-11-23 | §11 C : recherche de **tous les niveaux administratifs** (pays, région, préfecture / ville, commune, quartier), chacun avec **son style** de surface et de frontière ; frontière simplifiée de la Guinée ajoutée (`public/geo/guinee.geojson`). |
| 2026-11-23 | ÉCOSYSTÈME révision 146 : §20 — vision Flotte Hailand (colis, repas, transport de personnes, scooters électriques ; une application client, une par métier) — aucun changement pour ce dépôt. |
| 2026-11-23 | ÉCOSYSTÈME révision 147 : §20.4 — règle de l'escalier (première marche : l'e-commerce) — aucun changement pour ce dépôt. |
| 2026-11-26 | ÉCOSYSTÈME révision 148 : §21 — services d'intelligence artificielle pour les vendeurs HailandX (piste future) — aucun changement pour ce dépôt. |
| 2026-11-26 | ÉCOSYSTÈME révision 149 : §14 — plan d'affaires et prévisionnel de Hailand référencé — aucun changement pour ce dépôt. |
| 2026-11-26 | ÉCOSYSTÈME révision 150 : livreur partenaire à la place de l'ami du fondateur (§14, §20.1) — aucun changement pour ce dépôt. |
| 2026-11-26 | ÉCOSYSTÈME révision 151, BASE_DE_DONNEES révision 33 : créneau et zone de livraison HailandX appliqués en production — aucun changement pour ce dépôt. |
| 2026-11-29 | ÉCOSYSTÈME révision 152 : flux client HailandX cible validé et lot A fait (HailandX §68) — aucun changement de code ni de comportement dans HailandMap. |
| 2026-11-29 | ÉCOSYSTÈME révision 153 : migration HailandX du jour de livraison des missions appliquée en production — aucun changement dans HailandMap. |
| 2026-11-30 | ÉCOSYSTÈME révision 154, BASE_DE_DONNEES révision 34 : lot B HailandX (étape adresse) ; nouvelle colonne `declarations.contact_phone` (migration à appliquer) — HailandMap ne la lit pas, rien à changer. |
| 2026-12-01 | ÉCOSYSTÈME révision 155, BASE_DE_DONNEES révision 35 : lot C HailandX (appel de confirmation, colonnes sur `orders`, réglage `confirmation_appel`) — rien à changer dans HailandMap. |
| 2026-12-01 | ÉCOSYSTÈME révision 156, BASE_DE_DONNEES révision 36 : migration HailandX de l'appel de confirmation appliquée en production — rien à changer dans HailandMap. |
| 2026-12-02 | ÉCOSYSTÈME révision 157, BASE_DE_DONNEES révision 37 : lots D et E HailandX (reçu, SMS de livraison, table `sms_outbox`) — rien à changer dans HailandMap. |
| 2026-12-02 | ÉCOSYSTÈME révision 158, BASE_DE_DONNEES révision 38 : migration HailandX des SMS de livraison (`sms_outbox`) appliquée en production — rien à changer dans HailandMap. |
| 2026-12-03 | ÉCOSYSTÈME révision 159, BASE_DE_DONNEES révision 39 : lot F HailandX (incidents à la porte : colonnes `parcels.incident_*`, `absent_started_at`, SMS `attente`) — rien à changer dans HailandMap. |
| 2026-12-03 | ÉCOSYSTÈME révision 160, BASE_DE_DONNEES révision 40 : migration HailandX des incidents à la porte appliquée en production ; lot G (fiches produit par catégorie, sans changement de base) — rien à changer dans HailandMap. |
| 2026-12-04 | ÉCOSYSTÈME révision 161, BASE_DE_DONNEES révision 41 : SMS HailandX par passerelle Android (statut `remis` sur `sms_outbox`) — rien à changer dans HailandMap. |
| 2026-12-04 | ÉCOSYSTÈME révision 162, BASE_DE_DONNEES révision 42 : migration HailandX des confirmations de remise SMS appliquée en production — rien à changer dans HailandMap. |
| 2026-12-04 | ÉCOSYSTÈME révision 163 : passerelle SMS HailandX en service (aucun changement de base) — rien à changer dans HailandMap. |
| 2026-12-05 | ÉCOSYSTÈME révision 164, BASE_DE_DONNEES révision 43 : nouveaux SMS HailandX (`sms_outbox.kind` commande, annule) — rien à changer dans HailandMap. |
| 2026-12-06 | ÉCOSYSTÈME révision 165, BASE_DE_DONNEES révision 44 : alertes SMS de l'équipe HailandX (table `team_alert_phones`, extension `pg_net`) — rien à changer dans HailandMap. |
| 2026-12-06 | ÉCOSYSTÈME révision 166, BASE_DE_DONNEES révision 45 : migration HailandX des alertes SMS appliquée en production — rien à changer dans HailandMap. |
| 2026-12-07 | ÉCOSYSTÈME révision 167 : mise à jour de la section 14 (parcours client HailandX refait, nouvelle fonction en lecture `fn_shop_quartier` pas encore appliquée). Rien ne change dans ce dépôt. |
| 2026-12-07 | ÉCOSYSTÈME révision 168 : section 14, parcours client validé et `fn_shop_quartier` appliquée en production. Rien ne change dans ce dépôt. |
| 2026-12-08 | ÉCOSYSTÈME révision 169, BASE_DE_DONNEES révision 46 : HailandX n'a plus d'étape « adresse » (le livreur appelle pour les indications, §82) ; `declarations.located_by` accepte `appel` (migration à appliquer). Rien ne change dans le code de ce dépôt ; un point `appel` n'est pas une adresse relevée. |
| 2026-12-01 | ÉCOSYSTÈME révision 170, BASE_DE_DONNEES révision 47 : migration HailandX `2026-12-08_guidage_appel.sql` appliquée en production (`located_by = 'appel'`). Rien ne change dans ce dépôt. |
| 2026-12-01 | ÉCOSYSTÈME révision 171, BASE_DE_DONNEES révision 48 : nouvelle table partagée `field_surveys` (relevés d'emplacement des livreurs, HailandX §83), migration à appliquer. Ce dépôt recevra le lot 3 : l'onglet des relevés à approuver. |
| 2026-12-01 | ÉCOSYSTÈME révision 172, BASE_DE_DONNEES révision 49 : table `field_surveys` créée en production (relevés des livreurs, HailandX §83). Rien ne change dans le code de ce dépôt. |
| 2026-12-01 | §12 : onglet Revue « Relevés Flotte » (approuver = adresse du client à la porte, certifiable niveau 3 ; refuser avec motif) ; « Demandes » sans les points « appel ». ÉCOSYSTÈME révision 173, BASE_DE_DONNEES révision 50. |
| 2026-12-01 | ÉCOSYSTÈME révision 174, BASE_DE_DONNEES révision 51 : migration HailandX `2026-12-10_releve_decision.sql` (décision des relevés Flotte) appliquée en production. |
| 2026-12-01 | ÉCOSYSTÈME révision 175, BASE_DE_DONNEES révision 52 : fonction de lecture `fn_mes_adresses` (page « Mes adresses » de HailandX, §85). Rien ne change dans ce dépôt. |
| 2026-12-01 | ÉCOSYSTÈME révision 176, BASE_DE_DONNEES révision 53 : `fn_mes_adresses` (HailandX §85) appliquée en production. Rien ne change dans ce dépôt. |
| 2026-12-01 | Nouveau chargement commun (HailandX §87, choix du fondateur) : 7 losanges citron sans fond qui glissent l'un après l'autre dans la place vide, comme un taquin ; `src/components/Chargement.tsx` et classes `hx-glisse*` de `index.css` (copie conforme de HailandX). |
| 2026-12-03 | Connexion des fondateurs sans SMS (HailandX §94) : reconnus à leur numéro, accueil à leur prénom, code d'accès personnel (`AgentGate`, `fondateurDuNumero`, `signInFounder`). ÉCOSYSTÈME révision 186 : NavigationX mis à l'écart pour le moment. |
| 2026-12-03 | SMS « Nouvelle connexion » et Journal des connexions de l'équipe (HailandX §94) : `signalerConnexion` dans `AgentGate`. ÉCOSYSTÈME révision 187, BASE_DE_DONNEES révision 61 (`appareils_connus`). |
| 2026-12-03 | Correctif connexion des fondateurs : leur code d'accès est le code fixe associé à leur numéro dans Supabase (numéros d'essai), plus un mot de passe ; `signInFounder` essaie le mot de passe puis vérifie ce code (HailandX §94). |
| 2026-12-07 | §13 : dernier kilomètre (lot DK2 : vérifier et certifier les chemins collectés par Flotte), plan validé ; copie d'`ECOSYSTEME_HAILAND.md` révision 193 et nouveau `ECONOMIE_HAILAND.md` révision 1 — aucun changement fonctionnel de l'appli. |
| 2026-12-07 | Copie d'`ECOSYSTEME_HAILAND.md` révision 194 et de `BASE_DE_DONNEES.md` révision 66 (lot C2 de HailandX) — aucun changement fonctionnel de l'appli. |
| 2026-12-07 | Copie d'`ECOSYSTEME_HAILAND.md` révision 195 et de `BASE_DE_DONNEES.md` révision 67 : la table `chemins_dernier_km` existe (collecte DK1 de Flotte), lisible par les agents ; §13 mis à jour — aucun changement fonctionnel de l'appli. |
| 2026-12-07 | Copie d'`ECOSYSTEME_HAILAND.md` révision 196 et de `BASE_DE_DONNEES.md` révision 68 (comptabilité de HailandX, colonne `agents.finance` avec valeur par défaut) — aucun changement fonctionnel de l'appli. |
| 2026-12-07 | Copie d'`ECOSYSTEME_HAILAND.md` révision 197 et de `BASE_DE_DONNEES.md` révision 69 — aucun changement fonctionnel de l'appli. |
| 2026-12-07 | Copie d'`ECOSYSTEME_HAILAND.md` révision 198 et de `BASE_DE_DONNEES.md` révision 70 — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | CI « Tests » passée de Node 20 à **Node 22** : avec Node 20, la bibliothèque Supabase (WebSocket natif) et `navigator` manquaient, et 5 fichiers de test échouaient sur toutes les PR depuis plusieurs jours (local et Vercel déjà en Node 22). |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 210 et de `BASE_DE_DONNEES.md` révision 84 (suivi du livreur en temps réel, HailandX §106.2) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 209 (HailandX §106 : navigation et suivi synchronisés) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 208 et de `BASE_DE_DONNEES.md` révision 83 (Console HailandX, migration R6 appliquée) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 207 et de `BASE_DE_DONNEES.md` révision 82 (Console HailandX, lot R6) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 206 (Console HailandX : Pilotage) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 205 (Console HailandX : espace Argent) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 204 et de `BASE_DE_DONNEES.md` révision 81 (colis en direct de la Console HailandX) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 203 et de `BASE_DE_DONNEES.md` révision 80 (table `prises_en_charge` de la Console HailandX) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 202 (refonte de la Console HailandX) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 201 et de `BASE_DE_DONNEES.md` révision 79 — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 200 et de `BASE_DE_DONNEES.md` révision 78 (retraits approuvés par le rôle finance) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | Copie d'`ECOSYSTEME_HAILAND.md` révision 199 et de `BASE_DE_DONNEES.md` révision 77 (sécurité : plus personne ne peut vider une table par `TRUNCATE`) — aucun changement fonctionnel de l'appli. |
| 2026-12-08 | §13 : **Revue → Chemins** (lot DK2) — vérifier, affiner, certifier, rejeter ou classer « bord de route » les chemins du dernier kilomètre collectés par Flotte ; banc e2e corrigé (31/31). Copie de `BASE_DE_DONNEES.md` révision 76. |
| 2026-12-08 | Copie de `BASE_DE_DONNEES.md` révision 75 — aucun changement fonctionnel de l'appli. |
| 2026-12-07 | Copie de `BASE_DE_DONNEES.md` révision 74 — aucun changement fonctionnel de l'appli. |
| 2026-12-07 | Copie de `BASE_DE_DONNEES.md` révision 73 — aucun changement fonctionnel de l'appli. |
| 2026-12-07 | Copie de `BASE_DE_DONNEES.md` révision 72 — aucun changement fonctionnel de l'appli. |
| 2026-12-07 | Copie de `BASE_DE_DONNEES.md` révision 71 — aucun changement fonctionnel de l'appli. |
| 2026-12-09 | ECOSYSTEME_HAILAND révision 211 recopiée. HailandX §107 : les bâtiments certifiés sont dessinés en 3D dans Flotte, le suivi du client, la Console et la fiche d'adresse ; leur hauteur vient du **nombre d'étages saisi au relevé** (`buildings.floor_count`, 3,2 m par étage) — à renseigner avec soin. Aucun changement de code dans HailandMap. |
| 2026-12-09 | ECOSYSTEME_HAILAND révision 212 recopiée (migration `2027-01-09_batiments_3d.sql` appliquée : le contour des bâtiments certifiés porte le nombre d'étages). Aucun changement de code. |
| 2026-12-09 | §14 : fiche du lieu dans Revue → Relevés Flotte (plan du lieu, bâtiments numérotés, certification pré-remplie) ; modèle commun `src/lib/lieu.ts` ; ECOSYSTEME_HAILAND révision 213 et BASE_DE_DONNEES révision 85 recopiées. |
| 2026-12-09 | Migration `2027-01-10_lieu_releve.sql` appliquée : `fn_releves` renvoie la fiche du lieu. ECOSYSTEME_HAILAND révision 214 et BASE_DE_DONNEES révision 86 recopiées. |
| 2026-12-09 | ECOSYSTEME_HAILAND révision 215 recopiée : §14 — Flotte jour / nuit et vue 3D (`HAILANDX.md` §109), atelier des bâtiments en cours. |
| 2026-12-09 | ECOSYSTEME_HAILAND révision 216 recopiée : §14 — designs des bâtiments au choix dans Flotte, appartement du client, chantier de navigation (`HAILANDX.md` §110). |
| 2026-12-09 | Fiche du lieu (`src/lib/lieu.ts`, copie de HailandX §110.1) : rang facultatif de la porte du client (`client.appt`, Règle d’Or : de droite à gauche, porte 204), affiché « 2ᵉ étage · porte 204 » dans Relevés Flotte. ECOSYSTEME_HAILAND révision 217 et BASE_DE_DONNEES révision 87 recopiés ; migration `2027-01-11_appartement.sql` appliquée. |
| 2026-12-14 | ECOSYSTEME_HAILAND révision 218 recopiée : §14 — passage de session entre applications supprimé (sécurité, `HAILANDX.md` §118) ; HailandMap non concerné (agents par e-mail ou SMS). |
| 2026-12-14 | ECOSYSTEME_HAILAND révision 219 : passage coupé aussi côté serveur (§118). |
| 2026-12-15 | ECOSYSTEME_HAILAND révision 220 recopiée : paiement en ligne ouvert à tous (HailandX §119). |
| 2026-12-15 | ECOSYSTEME_HAILAND révision 221 recopiée : §14 — trois filets de sécurité à faire. |
| 2026-12-15 | ECOSYSTEME_HAILAND révision 222 recopiée (§14 : comptes de test, sauvegarde). |
| 2026-12-16 | ECOSYSTEME_HAILAND révision 223 et BASE_DE_DONNEES révision 88 recopiés : table `facades_client` (HailandX §120). Suite prévue : vérifier les photos des clients dans la Revue (`fn_facade_client_decider`). |
| 2026-12-16 | ECOSYSTEME_HAILAND révision 224 et BASE_DE_DONNEES révision 89 recopiés : migration `facades_client` appliquée (HailandX §120). |
| 2026-12-16 | ECOSYSTEME_HAILAND révision 225 recopiée : paiement en espèces jamais bloquant (HailandX §121). |
| 2026-12-16 | ECOSYSTEME_HAILAND révision 226 et BASE_DE_DONNEES révision 90 recopiés : façades des boutiques (HailandX §122) ; à vérifier aussi dans la Revue quand l'écran existera. |
| 2026-12-16 | ECOSYSTEME_HAILAND révision 227 et BASE_DE_DONNEES révision 91 recopiés : migration façades des boutiques appliquée (HailandX §122). |
| 2026-12-19 | §15 : **Revue → Façades** (HailandX §123, maquette validée) — vérifier les photos de façade (accepter, rejeter avec motif) et trancher les signalements ; banc e2e 35/35. ECOSYSTEME_HAILAND révision 228 et BASE_DE_DONNEES révision 92 recopiés. ⏳ Migration `2027-01-15_revue_facades.sql` à appliquer. |
| 2026-12-19 | §15 : migration `2027-01-15_revue_facades.sql` **appliquée en production** (accord du fondateur), vérifiée ; l'onglet Façades est opérationnel. ECOSYSTEME_HAILAND révision 229, BASE_DE_DONNEES révision 93. |
