# Refonte SncfTrainTimes + barre de menus — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** suivre des trains précis dans une barre de menus et refondre les écrans de l'extension Raycast, en s'appuyant sur un `sncf-api-wrapper` 0.1.0 enrichi.

**Architecture :** le wrapper expose des erreurs typées (`SncfApiError`) et un `SimplifiedJourney` enrichi (train, arrêts, temps réel, retards, CO₂). L'extension isole sa logique pure dans `src/lib/` (testée avec `node --test`), son accès aux données dans `src/lib/api.ts` et son stockage dans `src/lib/storage.ts`. Les écrans (`list`, `detail`, `add`, `followed-trains`) ne font qu'afficher.

**Tech Stack :** Raycast `@raycast/api` 2.x, `@raycast/utils` 2.x (`useCachedPromise`), React, TypeScript ; wrapper TypeScript, tsup, jest + ts-jest, node-fetch 2.

**Spec :** `docs/superpowers/specs/2026-12-03-ui-redesign-design.md` (à lire avec ce plan).

**Dépôts :**
- **W** = `/Users/pavasseur/Desktop/test/web/sncf-api-wrapper` (branche à créer : `feat/raycast-redesign`)
- **E** = `/Users/pavasseur/Desktop/test/web/raycast/SncfTrainTimes` (branche `feat/ui-redesign`, déjà créée)

## Global Constraints

- Interface en anglais américain. Libellés d'état exacts : `Cancelled`, `+N min`, `On time`, `Scheduled`.
- États : Cancelled (rouge) si supprimé ; `+N min` (orange) si `realtime` et `departureDelayMinutes > 0` ; `On time` (vert) si `realtime` et retard ≤ 0 ; `Scheduled` (gris) si pas de temps réel. Jamais « On time » sans temps réel.
- Heures `HH:mm` ; date seulement si ce n'est pas aujourd'hui ; durées `1h23` / `38 min` ; temps relatif `in 8 min`.
- Raccourcis : ⌘R rafraîchir, ⌘⇧R ajouter le trajet retour, ⌘F suivre, ⌘⇧F ne plus suivre, ⌘D afficher/masquer le détail, ⌘⌫ supprimer.
- LocalStorage : `journeys` garde son format exact (`{ departure: {name, code}, arrival: {name, code} }[]`). Nouvelle clé `followedTrains` : `(Journey & { departureTime: "HH:mm" })[]`.
- Noms de commandes `list` et `add` inchangés. Nouvelle commande `followed-trains` : `mode: "menu-bar"`, `interval: "5m"`. Aucune préférence maison pour l'activer.
- Dépendances E : `@raycast/api` ^2.15.0, `@raycast/utils` ^2.3.3, Node ≥ 22.22.2 ; `sncf-api-wrapper` en lien local pendant le développement, puis ^0.1.0 après publication.
- Fuseau : on suppose que le Mac est à l'heure de Paris, comme le fait déjà `isoDateTimeToDate` dans le wrapper. Les tests de E tournent avec `TZ=Europe/Paris`.
- Commits : en anglais, préfixe gitmoji comme l'historique (`✨`, `🐛`, `♻️`, `✅`, `🔧`, `📝`, `⬆️`), pas de numéro de ticket. **Ne jamais pousser.**

## Review Focus

1. **Heure déjà passée ou autour de minuit** : choisir « 07:00 » à 18h affiche les trains de demain 07:00, et un train suivi déjà parti bascule sur demain. Tests dans la tâche 7 (`requestDate`) et la tâche 9 (règle de bascule documentée).
2. **Train sans temps réel** : il apparaît en `Scheduled`, jamais en `On time`. Test dans la tâche 7.
3. **Trajet avec correspondance** : on prend l'heure et l'état de la 1ʳᵉ section ; la frise montre toutes les sections et marque la correspondance. Tests dans les tâches 4, 7 et 10.
4. **Noms de gares avec `&`, `<` ou `'`** : ils sont échappés dans le SVG pour que l'image reste valide. Test dans la tâche 10.
5. **Temps réel vide alors que l'horaire prévu a des trains** (grève, `no_solution`) : tous ces trains s'affichent `Cancelled`, l'écran n'est pas vide. Test dans la tâche 7.

---

## Partie 1 — Wrapper (dépôt W)

### Task 1 : Remettre W au niveau de la 0.0.11 publiée

**Files :**
- Create : `W/src/check.ts`
- Modify : `W/src/index.ts`, `W/package.json` (`version`)

**Interfaces :**
- Produces : `checkApiKey(api_key: string): Promise<boolean>`, exporté par le paquet (comme en 0.0.11).

- [ ] **Step 1 :** dans W, `git switch -c feat/raycast-redesign`, puis `npm install` et `npm test`. Attendu : tests verts (point de départ).
- [ ] **Step 2 :** créer `src/check.ts` avec le contenu **exact** donné dans la spec §5.1 point 0. Ajouter `export { checkApiKey } from "./check"` dans `src/index.ts`, après l'export de `places`. Passer `version` à `"0.0.11"`.
- [ ] **Step 3 :** `npm test && npm run build`. Attendu : vert, et `dist/index.d.ts` déclare `checkApiKey`.
- [ ] **Step 4 : Commit**
```bash
git add src/check.ts src/index.ts package.json
git commit -m "🔧 Restore checkApiKey published in 0.0.11"
```

### Task 2 : Capturer de vraies réponses de l'API (⚠ CHECKPOINT AUTEUR)

**Files :**
- Create : `W/scripts/capture-fixtures.sh`
- Create (produits par le script) : `W/data/journeys_direct.json`, `W/data/journeys_transfer.json`, `W/data/error_401.json`, `W/data/error_unknown_object.json`, `W/data/error_no_solution.json`

**Interfaces :**
- Produces : les fixtures. Les fichiers `journeys_*.json` contiennent le corps brut de `/journeys`. Les fichiers `error_*.json` ont la forme `{ "status": number, "body": object }`.

- [ ] **Step 1 :** écrire `scripts/capture-fixtures.sh`. La clé est lue sans écho et n'est jamais écrite dans un fichier :
```bash
#!/bin/bash
# Captures real SNCF API responses as test fixtures. The API key is read silently and never stored.
read -rsp "SNCF API key: " SNCF_KEY; echo
export SNCF_KEY
cd "$(dirname "$0")/.." && node --input-type=module - <<'EOF'
import { writeFileSync } from "node:fs";
const BASE = "https://api.sncf.com/v1/coverage/sncf/journeys?disable_geojson=true&";
const LYON = "stop_area:SNC:FR::LMU:6af3bc70-cb0a-11e8-8bfa-f784c1c7c611:";
const GRENOBLE = "stop_area:SNC:FR::LMO:6ce82120-5c1a-11ec-b0c0-b5d8f52b4a40:";
const PARIS = "stop_area:IDFM:73626";
const get = async (q, key = process.env.SNCF_KEY) => {
  const r = await fetch(BASE + q, { headers: { Authorization: key } });
  return { status: r.status, body: await r.json() };
};
const save = (file, data) => { writeFileSync(`data/${file}`, JSON.stringify(data, null, 2)); console.log(file, data.status ?? "ok"); };
save("journeys_direct.json", (await get(`from=${LYON}&to=${GRENOBLE}&count=3&data_freshness=realtime`)).body);
save("journeys_transfer.json", (await get(`from=${LYON}&to=${GRENOBLE}&count=2&min_nb_transfers=1&data_freshness=realtime`)).body);
save("error_401.json", await get(`from=${LYON}&to=${GRENOBLE}`, "invalid-key"));
save("error_unknown_object.json", await get(`from=stop_area:SNCF:87686006&to=${GRENOBLE}`));
save("error_no_solution.json", await get(`from=${PARIS}&to=${LYON}&max_duration=60`));
EOF
```
- [ ] **Step 2 (auteur) :** lancer `bash scripts/capture-fixtures.sh` depuis W dans un onglet terminal et saisir la clé. Attendu : 5 lignes affichées ; `error_401` → `401`, `error_unknown_object` → `404`, `error_no_solution` → le code réellement renvoyé (à noter pour la tâche 3).
- [ ] **Step 3 :** vérifier que `journeys_transfer.json` contient au moins un trajet avec 2 sections `public_transport`. Si l'API renvoie un trajet sans correspondance, relancer avec un autre couple de gares à correspondance obligatoire, par exemple Grenoble → Annecy.
- [ ] **Step 4 : Commit**
```bash
git add scripts/capture-fixtures.sh data/journeys_direct.json data/journeys_transfer.json data/error_*.json
git commit -m "✅ Add real API fixtures captured after the NeTEx switch"
```

### Task 3 : Erreurs explicites (`SncfApiError`)

**Files :**
- Create : `W/src/errors.ts`
- Modify : `W/src/journeys.ts` (`makeRequest`), `W/src/places.ts`, `W/src/index.ts`
- Test : `W/tests/unit/errors.test.ts`

**Interfaces :**
- Produces :
  - `class SncfApiError extends Error { readonly status: number; readonly id?: string }`, avec `name = "SncfApiError"`, exportée par le paquet ;
  - `readJson<T>(res: Response): Promise<T>` (interne).
- Comportement : `journeys`, `simplifiedJourneys` et `places` rejettent avec `SncfApiError` si `!res.ok` ou si le corps contient `error`. Le message vaut `body.error?.message ?? body.message ?? res.statusText`, et `id` vaut `body.error?.id`. Seule une panne de `fetch` (réseau) garde les `Error("Error while fetching …")` actuelles : sortir le parsing du `try`, sinon le `catch` avalerait `SncfApiError`.

- [ ] **Step 1 : tests qui échouent.** Mocker `node-fetch` comme dans `journeys.test.ts`, en répondant avec `{status, body}` lu dans les fixtures de la tâche 2 :
```ts
it("journeys rejects with status 401 on invalid key", async () => {
  await expect(journeys("k", params)).rejects.toMatchObject({ name: "SncfApiError", status: 401 })
})
it("simplifiedJourneys rejects with unknown_object on old station ids", async () => {
  await expect(simplifiedJourneys("k", params)).rejects.toMatchObject({ status: 404, id: "unknown_object" })
})
it("simplifiedJourneys rejects with no_solution", async () => {
  await expect(simplifiedJourneys("k", params)).rejects.toMatchObject({ id: "no_solution" }) // use the id actually captured
})
it("places rejects with status 401 on invalid key", async () => {
  await expect(places("k", { q: "Lyon" })).rejects.toBeInstanceOf(SncfApiError)
})
```
- [ ] **Step 2 :** `npx jest tests/unit/errors.test.ts`. Attendu : FAIL (`journeys` résout `undefined`, aucun rejet).
- [ ] **Step 3 :** implémenter `src/errors.ts` et l'utiliser dans `makeRequest` et `places`. Exporter `SncfApiError` depuis `src/index.ts`.
- [ ] **Step 4 :** `npm test`. Attendu : tous les tests verts, anciens compris.
- [ ] **Step 5 : Commit**
```bash
git add src/errors.ts src/journeys.ts src/places.ts src/index.ts tests/unit/errors.test.ts
git commit -m "✨ Throw SncfApiError with HTTP status and Navitia error id"
```

### Task 4 : `SimplifiedJourney` enrichi, sections filtrées par type

**Files :**
- Modify : `W/src/types/index.ts`, `W/src/journeys.ts`
- Test : `W/tests/unit/journeys.test.ts`

**Interfaces :**
- Produces (types exportés ; uniquement des ajouts, aucun champ existant ne change) :
```ts
export type SimplifiedTrain = {
  commercialMode: string; network: string; code: string; name: string;
  color: string; textColor: string; number: string; headsign: string; direction: string
}
export type SimplifiedStop = {
  name: string; departureTime: Date; baseDepartureTime: Date; arrivalTime: Date; baseArrivalTime: Date
}
// SimplifiedJourney gains: durationSeconds: number; co2Grams: number | null
// SimplifiedJourney['sections'][number] gains:
//   train: SimplifiedTrain | null; realtime: boolean;
//   departureDelayMinutes: number | null; arrivalDelayMinutes: number | null;
//   stops: SimplifiedStop[]; co2Grams: number | null
```
- Correspondance des champs : `train` vient de `display_informations` (`commercial_mode`, `network`, `code`, `name`, `color`, `text_color`, `trip_short_name` → `number`, `headsign`, `direction`) et vaut `null` sans `display_informations`. `realtime` = `data_freshness === "realtime"`. Les retards sont signés : `Math.round((réel - prévu) / 60000)`, et `null` sans heure prévue. `stops` vient de `stop_date_times`, `co2Grams` de `co2_emission?.value ?? null`.
- Garder les sections `type === "public_transport"` à la place de « retirer la première et la dernière ».

- [ ] **Step 1 : tests qui échouent.** Toutes les valeurs attendues sont lues dans la fixture, jamais écrites en dur :
```ts
it("exposes train, realtime, stops and co2 from the API", async () => {
  // fixture: data/journeys_direct.json; pt = first section of journeys[0] with type "public_transport"
  const s = res[0]!.sections[0]!
  expect(s.train?.number).toBe(pt.display_informations.trip_short_name)
  expect(s.train?.color).toBe(pt.display_informations.color)
  expect(s.realtime).toBe(pt.data_freshness === "realtime")
  expect(s.stops.length).toBe(pt.stop_date_times.length)
  expect(s.stops[0]!.name).toBe(pt.stop_date_times[0].stop_point.name)
  expect(s.co2Grams).toBe(pt.co2_emission.value)
  expect(res[0]!.durationSeconds).toBe(fixture.journeys[0].duration)
})
it("computes signed delays in minutes", () => { /* section with base 17:12 and real 17:20 → departureDelayMinutes 8; real earlier → negative */ })
it("keeps every public_transport section of a journey with a transfer", async () => {
  // fixture: data/journeys_transfer.json
  expect(res[0]!.sections.length).toBe(fixture.journeys[0].sections.filter(s => s.type === "public_transport").length)
})
```
Le test des retards s'appuie sur une copie de la fixture où l'on modifie `departure_date_time`. Dans le test existant « should return simplified journeys », remplacer `sections.length - 2` par le nombre de sections `public_transport`.
- [ ] **Step 2 :** `npx jest tests/unit/journeys.test.ts`. Attendu : FAIL sur les nouveaux champs.
- [ ] **Step 3 :** implémenter dans `simplifyJourneys` et les types.
- [ ] **Step 4 :** `npm test`. Attendu : vert.
- [ ] **Step 5 : Commit**
```bash
git add src/types/index.ts src/journeys.ts tests/unit/journeys.test.ts
git commit -m "✨ Add train, stops, realtime, delays and CO2 to simplified journeys"
```

### Task 5 : Préparer la publication et brancher W dans E

**Files :**
- Modify : `W/package.json` (`scripts.prepublishOnly`), `W/README.md`
- Modify : `E/package.json`, `E/package-lock.json` (dépendance en lien local)

- [ ] **Step 1 :** ajouter `"prepublishOnly": "npm test && npm run build"`. Dans le README, documenter `checkApiKey`, `SncfApiError` (`status`, `id`) et les nouveaux champs de `SimplifiedJourney`.
- [ ] **Step 2 :** `npm run build` dans W. Attendu : `dist/` régénéré, et `dist/index.d.ts` déclare `SncfApiError` et `SimplifiedTrain`.
- [ ] **Step 3 : Commit (W)**
```bash
git add package.json README.md
git commit -m "📝 Document new API and build before publishing"
```
- [ ] **Step 4 :** dans E : `npm install ../../sncf-api-wrapper`. Attendu : `package.json` contient `"sncf-api-wrapper": "file:../../sncf-api-wrapper"`. **Ne pas commiter E ici** : la tâche 6 commite ce changement avec la montée de version.

---

## Partie 2 — Extension (dépôt E)

### Task 6 : Passer à Raycast 2.x

**Files :**
- Modify : `E/package.json`, `E/package-lock.json`, configuration lint (`.eslintrc.json` ou `eslint.config.js` selon ce que produit la migration), fichiers touchés par la migration
- Modify : `E/tsconfig.json` (`"exclude": ["src/**/*.test.ts"]`)

- [ ] **Step 1 :** `npm install @raycast/api@^2.15.0 @raycast/utils@^2.3.3`, puis aligner les devDependencies (`@raycast/eslint-config`, `@types/react`, `@types/node`, `typescript`, `eslint`, `prettier`) sur ce que demande la 2.x. Lancer ensuite `npx ray migrate`.
- [ ] **Step 2 :** `npm run build && npm run lint`. Attendu : les deux passent. Les écrans existants compilent avec le wrapper lié ; `detail.tsx` peut encore utiliser `checkApiKey` à ce stade.
- [ ] **Step 3 : Commit**
```bash
git add -A
git commit -m "⬆️ Upgrade to Raycast API 2.x and link local sncf-api-wrapper"
```

### Task 7 : Logique pure (`src/lib/trains.ts`, `src/lib/errors.ts`)

**Files :**
- Create : `E/src/lib/trains.ts`, `E/src/lib/errors.ts`, `E/src/lib/trains.test.ts`
- Modify : `E/src/types/index.ts` (ajouter `FollowedTrain` et `STORAGE_FOLLOWED_KEY = "followedTrains"`), `E/package.json` (`"test": "TZ=Europe/Paris node --test src/lib/trains.test.ts"`)

Ces deux fichiers n'importent **que des types** (`import type`), pour être exécutables par `node --test`, qui retire les types tout seul (Node ≥ 22.18). Le test importe `./trains.ts` et `./errors.ts` avec l'extension.

**Interfaces :**
- Produces (`src/types/index.ts`) : `export type FollowedTrain = Journey & { departureTime: string }`
- Produces (`src/lib/trains.ts`) :
```ts
export type Section = SimplifiedJourney["sections"][number]
export type Train = { journey: SimplifiedJourney; cancelled: boolean }
export type TrainStatus = { kind: "cancelled" | "delayed" | "onTime" | "scheduled"; delayMinutes: number }
export const HOUR_OPTIONS: string[]                         // "05:00" … "23:00" (19 values)
export function firstSection(journey: SimplifiedJourney): Section | undefined
export function departureClock(journey: SimplifiedJourney): string  // HH:mm of first section baseDepartureTime ?? departureTime
export function realDeparture(journey: SimplifiedJourney): Date      // first section departureTime ?? journey.departureTime
export function trainStatus(train: Train): TrainStatus
export function statusLabel(status: TrainStatus): string     // "Cancelled" | "+8 min" | "On time" | "Scheduled"
export function formatClock(date: Date): string              // "17:12"
export function formatTime(date: Date, now: Date): string    // "17:12" same day, else "Thu, Dec 4 17:12"
export function formatRelative(date: Date, now: Date): string
export function formatDuration(seconds: number): string      // 4980 → "1h23", 3600 → "1h00", 2280 → "38 min"
export function apiDatetime(date: Date): string              // "20261203T171200"
export function dateAt(clock: string, day: Date): Date       // same calendar day as `day`, at HH:mm:00
export function requestDate(choice: string, now: Date): Date // "now" → now; "HH:mm" → dateAt(today), or tomorrow if already past
export function sameJourney(a: Journey, b: Journey): boolean // departure.code and arrival.code equal
export function mergeCancelled(realtime: SimplifiedJourney[], base: SimplifiedJourney[]): Train[]
```
- Produces (`src/lib/errors.ts`), lu via `{ status?, id? }` (le test se fait sur la forme, pas sur la classe) : `isInvalidKey(e: unknown): boolean` (status 401), `isOutdatedJourney(e: unknown): boolean` (404 + `unknown_object`), `isNoSolution(e: unknown): boolean` (`id === "no_solution"`).
- `formatTime` hors du jour : `date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) + " " + formatClock(date)`.
- `formatRelative` : `"departed"` si passé, `"now"` à moins d'une minute, `"in N min"` à moins de 60 min, `"in 1h05"` le même jour, `"tomorrow 07:42"` le lendemain, `formatTime` au-delà.
- `mergeCancelled`, algorithme imposé :
```ts
// key = `${firstSection.train?.number}@${departureClock}`
// cancelled = base journeys whose key is not in realtime, and either realtime is empty
//             or their base departure <= the latest base departure in realtime
// result = realtime (cancelled: false) + those cancelled (cancelled: true), sorted by base departure
```

- [ ] **Step 1 : tests qui échouent** (`src/lib/trains.test.ts`, `node:test` + `node:assert/strict`). Les journeys se construisent avec un petit helper `journey({ clock, realClock, realtime, number })` :
```ts
test("trainStatus: no realtime is Scheduled even without delay", () =>
  assert.equal(trainStatus({ journey: journey({ realtime: false }), cancelled: false }).kind, "scheduled"))
test("trainStatus: realtime +8", () =>
  assert.deepEqual(trainStatus(train({ clock: "17:12", realClock: "17:20" })), { kind: "delayed", delayMinutes: 8 }))
test("statusLabel", () => assert.deepEqual(
  [cancelled, delayed8, onTime, scheduled].map(statusLabel), ["Cancelled", "+8 min", "On time", "Scheduled"]))
test("formatDuration", () => assert.deepEqual([4980, 3600, 2280].map(formatDuration), ["1h23", "1h00", "38 min"]))
test("formatRelative", () => { /* now 17:04 → 17:12 "in 8 min"; 18:09 "in 1h05"; next day 07:42 "tomorrow 07:42"; 17:00 "departed" */ })
test("formatTime shows the date only when not today", () => { /* "17:12" vs "Thu, Dec 4 17:12" with now = 2026-12-03 */ })
test("requestDate: a past hour means tomorrow", () => {
  const now = new Date("2026-12-03T18:00:00")
  assert.equal(requestDate("07:00", now).toString(), new Date("2026-12-04T07:00:00").toString())
  assert.equal(requestDate("19:00", now).toString(), new Date("2026-12-03T19:00:00").toString())
})
test("apiDatetime", () => assert.equal(apiDatetime(new Date("2026-12-03T17:12:00")), "20261203T171200"))
test("HOUR_OPTIONS", () => { assert.equal(HOUR_OPTIONS.length, 19); assert.equal(HOUR_OPTIONS[0], "05:00"); assert.equal(HOUR_OPTIONS.at(-1), "23:00") })
test("departureClock uses the first section of a journey with a transfer", () => { /* 2 sections 17:12 and 17:55 → "17:12" */ })
test("mergeCancelled marks base-only trains inside the realtime window", () => { /* realtime 17:12, 18:12; base 17:12, 17:42, 18:12, 18:42 → 17:42 cancelled, 18:42 not listed */ })
test("mergeCancelled: empty realtime means every base train is cancelled", () => {
  assert.ok(mergeCancelled([], [j1, j2]).every((t) => t.cancelled))
})
test("error predicates", () => {
  assert.ok(isInvalidKey({ status: 401 })); assert.ok(isOutdatedJourney({ status: 404, id: "unknown_object" }))
  assert.ok(isNoSolution({ id: "no_solution" })); assert.ok(!isInvalidKey(new Error("x")))
})
```
- [ ] **Step 2 :** `npm test`. Attendu : FAIL (modules absents).
- [ ] **Step 3 :** implémenter `src/lib/trains.ts`, `src/lib/errors.ts` et les types. Mettre un commentaire `// ponytail: assumes the Mac runs on Paris time, like the wrapper's isoDateTimeToDate` au-dessus de `dateAt`.
- [ ] **Step 4 :** `npm test && npm run build`. Attendu : tous les tests passent, build vert.
- [ ] **Step 5 : Commit**
```bash
git add src/lib/trains.ts src/lib/errors.ts src/lib/trains.test.ts src/types/index.ts package.json
git commit -m "✨ Add pure train status, time formatting and cancellation logic"
```

### Task 8 : Stockage et retour après ajout

**Files :**
- Create : `E/src/lib/storage.ts`
- Modify : `E/src/add.tsx` (utiliser `addJourney`, puis ouvrir la liste), `E/src/list.tsx` (lecture et suppression via `storage.ts` ; le reste de l'écran change à la tâche 12)

**Interfaces :**
- Consumes : `sameJourney` (tâche 7).
- Produces :
```ts
export async function getJourneys(): Promise<Journey[]>
export async function addJourney(journey: Journey): Promise<void>        // no-op if sameJourney already stored
export async function deleteJourney(journey: Journey): Promise<void>     // also removes its followed trains
export async function getFollowedTrains(): Promise<FollowedTrain[]>
export async function followTrain(train: FollowedTrain): Promise<void>   // no-op if already followed
export async function unfollowTrain(train: FollowedTrain): Promise<void>
```
- Un JSON illisible **lève une erreur** et ne renvoie jamais `[]`, sinon la sauvegarde suivante écraserait les données.
- Après un ajout réussi, `add.tsx` affiche le toast existant « Added to journeys », puis `launchCommand({ name: "list", type: LaunchType.UserInitiated })`.

- [ ] **Step 1 :** implémenter `storage.ts` et brancher `add.tsx` et `list.tsx`.
- [ ] **Step 2 :** `npm run build && npm run lint && npm test`. Attendu : vert.
- [ ] **Step 3 : Commit**
```bash
git add src/lib/storage.ts src/add.tsx src/list.tsx
git commit -m "♻️ Centralize journey storage and return to the list after adding"
```

### Task 9 : Accès aux données et écrans d'erreur

**Files :**
- Create : `E/src/lib/api.ts`, `E/src/components/api-error.tsx`

**Interfaces :**
- Consumes : `simplifiedJourneys`, `SncfApiError` (W) ; `mergeCancelled`, `departureClock`, `realDeparture`, `apiDatetime`, `dateAt` (tâche 7) ; `isInvalidKey`, `isOutdatedJourney`, `isNoSolution` (tâche 7).
- Produces (`src/lib/api.ts`) :
```ts
export type FollowedOccurrence = { followed: FollowedTrain; day: Date; train?: Train } // train undefined = not running that day
export async function fetchTrains(apiKey: string, journey: Journey, from: Date, count?: number): Promise<Train[]> // default 10
export async function fetchNextDeparture(apiKey: string, journey: Journey, now: Date): Promise<Train | undefined>
export async function fetchFollowedOccurrences(apiKey: string, followed: FollowedTrain[], now: Date): Promise<FollowedOccurrence[]>
export function occurrenceDeparture(o: FollowedOccurrence): Date // train ? realDeparture(train.journey) : dateAt(departureTime, day)
```
- `fetchTrains` lance en parallèle `simplifiedJourneys` en `realtime` et en `base_schedule` (`datetime: apiDatetime(from)`, `datetime_represents: "departure"`, `count`). Pour chacun, `no_solution` donne `[]` ; puis `mergeCancelled`.
- `fetchNextDeparture` : un seul appel `realtime` avec `count: 1`, sans contrôle des suppressions. `no_solution` → `undefined`.
- `fetchFollowedOccurrences` : trié par `occurrenceDeparture`. Pour chaque train suivi, algorithme imposé :
```ts
for (const offset of [0, 1]) {
  const day = startOfDay(now) + offset days
  const at = dateAt(followed.departureTime, day)
  // ponytail: a followed train more than 2h past its time today is looked up tomorrow
  if (offset === 0 && at < now - 2h) continue
  const train = (await fetchTrains(apiKey, followed, at, 3)).find((t) => departureClock(t.journey) === followed.departureTime)
  if (train && (train.cancelled || realDeparture(train.journey) >= now)) return { followed, day, train }
  if (!train && at >= now) return { followed, day }                 // not running that day
}
return { followed, day: tomorrow }
```
- Produces (`src/components/api-error.tsx`) :
  - `ApiErrorView({ error }: { error: unknown }): React.JSX.Element | null`. Sur `isInvalidKey`, il rend le `PreferencesView` existant. Sur `isOutdatedJourney`, il rend une `List` avec `List.EmptyView` dont les textes sont **exactement** ceux de l'actuel `detail.tsx` (« Outdated journey » / « SNCF changed its station IDs on 24/11/2026. Delete this journey and add it again. »). Sinon, `null`.
  - `onApiError(error: Error): void`, à passer en `onError` de `useCachedPromise`. Il appelle `showFailureToast(error, { title: "Error while searching for journeys" })` sauf si `isInvalidKey` ou `isOutdatedJourney`.

- [ ] **Step 1 :** implémenter les deux fichiers.
- [ ] **Step 2 :** `npm run build && npm run lint && npm test`. Attendu : vert.
- [ ] **Step 3 : Commit**
```bash
git add src/lib/api.ts src/components/api-error.tsx
git commit -m "✨ Add data layer for trains, next departures and followed trains"
```

### Task 10 : Frise du parcours en SVG

**Files :**
- Create : `E/src/lib/route.ts`
- Test : `E/src/lib/trains.test.ts` (ajouter les tests, en important `./route.ts`)

**Interfaces :**
- Consumes : `Section`, `formatClock` (tâche 7).
- Produces :
```ts
export function routeSvg(sections: Section[], now: Date, appearance: "light" | "dark"): string
export function routeMarkdown(sections: Section[], now: Date, appearance: "light" | "dark"): string // `![Route](data:image/svg+xml;base64,…)`
```
- Rendu : une ligne par arrêt (`section.stops`), reliés par un trait de la couleur `#${section.train.color}` (`#8E8E93` par défaut). L'heure prévue est barrée par un trait SVG (`<line>`, pas de `text-decoration`), et l'heure réelle est en orange quand elles diffèrent. Le marqueur 🚆 se place sur le dernier arrêt dont l'heure de départ réelle est ≤ `now`, ou sur le premier arrêt sinon. Une correspondance se marque entre deux sections (texte `Change`). Couleur du texte selon `appearance`. Les noms passent par un échappement XML.

- [ ] **Step 1 : tests qui échouent**
```ts
test("routeSvg lists every stop of every section and marks the change", () => { /* 2 sections, stops A,B then B,C → names present, "Change" present */ })
test("routeSvg uses the line color", () => assert.match(routeSvg([sectionK6], now, "dark"), /#BF005F/))
test("routeSvg strikes the scheduled time when delayed", () => { /* base 17:12 real 17:20 → contains "17:12", "17:20" and a <line */ })
test("routeSvg escapes station names", () => assert.match(routeSvg([sectionWith("Gare A & B <Sud>")], now, "dark"), /Gare A &amp; B &lt;Sud&gt;/))
test("routeMarkdown wraps a base64 svg image", () => assert.match(routeMarkdown([s], now, "dark"), /^!\[Route\]\(data:image\/svg\+xml;base64,/))
```
- [ ] **Step 2 :** `npm test`. Attendu : FAIL.
- [ ] **Step 3 :** implémenter `src/lib/route.ts` (imports de types seulement).
- [ ] **Step 4 :** `npm test`. Attendu : vert.
- [ ] **Step 5 : Commit**
```bash
git add src/lib/route.ts src/lib/trains.test.ts
git commit -m "✨ Draw the route timeline as an SVG image"
```

### Task 11 : Écran Horaires (`detail.tsx`) (⚠ CHECKPOINT AUTEUR : rendu de la frise)

**Files :**
- Modify : `E/src/detail.tsx` (réécriture ; garde `export default function Detail({ journey }: { journey: Journey })`)
- Delete : `E/src/utils/datetime.ts` ; retirer `moment-timezone` de `package.json` s'il n'est plus importé

**Interfaces :**
- Consumes : `fetchTrains` (tâche 9), `getFollowedTrains`, `followTrain`, `unfollowTrain` (tâche 8), `routeMarkdown` (tâche 10), `trainStatus`, `statusLabel`, `formatTime`, `formatDuration`, `departureClock`, `HOUR_OPTIONS`, `requestDate` (tâche 7), `ApiErrorView`, `onApiError` (tâche 9).

Ce que l'écran doit faire :
- **Données :** `useCachedPromise(fetchTrains, [apiKey, journey, requestDate(choice, now)], { keepPreviousData: true, onError: onApiError })`. Si `error` donne un `ApiErrorView` non nul, on le rend.
- **Sélecteur d'heure :** `searchBarAccessory` = `List.Dropdown` (tooltip « Departure Time »), avec un élément `Now` (valeur `now`) puis `HOUR_OPTIONS`.
- **Lignes :**
  - icône `Icon.CircleFilled` teintée selon l'état (rouge / orange / vert / gris) ;
  - titre `formatTime(baseDeparture, now)`, sous-titre `→ ${formatTime(arrival, now)}` ;
  - accessoires : `Icon.Star` jaune si suivi, puis le texte de `statusLabel` pour delayed et cancelled.
- **Liste vide :** `List.EmptyView` titre « No train at this time ».
- **Détail :** affiché par défaut. `markdown = routeMarkdown(sections, now, environment.appearance)`. Les métadonnées, dans cet ordre :

  | Champ | Contenu |
  |---|---|
  | `Train` | TagList, texte `${code} ${number}`, couleur `#${color}` |
  | `Network` | réseau |
  | `Direction` | direction |
  | `Delay` | `+N min`, seulement si en retard |
  | `Cause` | messages des perturbations joints par `, ` |
  | `Real-time` | `Yes` / `No` |
  | `Duration` | `formatDuration` |
  | `CO₂` | `${(g / 1000).toFixed(1)} kg` |
  | `Changes` | seulement si plusieurs sections |

- **Actions :**
  - `Follow This Train` (⌘F) ou `Unfollow This Train` (⌘⇧F) selon l'état, avec `departureTime = departureClock(journey)` ;
  - `Hide Details` / `Show Details` (⌘D) ;
  - `Refresh` (⌘R) ;
  - `Open Extension Preferences`.
- La parade `checkApiKey` et le test du préfixe `stop_area:SNCF:` disparaissent : `ApiErrorView` les remplace.

- [ ] **Step 1 :** implémenter.
- [ ] **Step 2 :** `npm run build && npm run lint && npm test`. Attendu : vert.
- [ ] **Step 3 (auteur) :** `npm run dev`, ouvrir un trajet récent. Vérifier : la frise s'affiche à droite, en thème clair comme en sombre ; le sélecteur d'heure change la liste ; ⌘F ajoute l'étoile.
  - **Si l'image ne s'affiche pas**, appliquer les replis de la spec §6, dans l'ordre. D'abord, écrire le SVG dans `environment.supportPath` (`route-<hash>.svg`) et le référencer par son chemin absolu. Sinon, remplacer l'image par un tableau markdown des arrêts. Puis refaire cette vérification.
- [ ] **Step 4 : Commit**
```bash
git add -A src package.json package-lock.json
git commit -m "✨ Redesign the trains screen with route timeline and follow actions"
```

### Task 12 : Accueil (`list.tsx`)

**Files :**
- Modify : `E/src/list.tsx`

**Interfaces :**
- Consumes : `getJourneys`, `getFollowedTrains`, `addJourney`, `deleteJourney`, `unfollowTrain` (tâche 8) ; `fetchFollowedOccurrences`, `occurrenceDeparture`, `fetchNextDeparture` (tâche 9) ; `trainStatus`, `statusLabel`, `formatClock`, `formatRelative`, `formatTime` (tâche 7) ; `Detail` (tâche 11) ; `ApiErrorView`, `onApiError`.

Ce que l'écran doit faire :
- **Section `Followed Trains`** (masquée s'il n'y en a pas), une ligne par occurrence, triée :
  - icône `Icon.Star` jaune ;
  - titre `${formatClock(occurrenceDeparture)} ${departure.name} → ${arrival.name}` ;
  - sous-titre `${train.code} · ${train.number}` ;
  - accessoires : `formatRelative(occurrenceDeparture, now)` puis le tag d'état coloré. Sans train ce jour-là : tag gris `Not running`.
- **Section `Journeys`** :
  - icône `Icon.Train`, titre `${departure.name} → ${arrival.name}` ;
  - accessoire `next ${formatTime(…, now)}` avec le tag d'état ; rien tant que le chargement n'est pas fini.
- **Actions :**
  - ↵ `View Trains` (pousse `Detail` du trajet ; pour un train suivi, son trajet) ;
  - ⌘⇧F `Unfollow This Train` (trains suivis) ;
  - ⌘⇧R `Add Return Journey` (trajets ; ajoute départ et arrivée inversés via `addJourney`) ;
  - ⌘⌫ `Delete` (trajets, `deleteJourney`) ;
  - ⌘R `Refresh` ;
  - `Open Extension Preferences`.
- L'`EmptyView` existant reste tel quel quand il n'y a aucun trajet.
- **Erreurs :** une clé invalide rend `ApiErrorView`. Une erreur sur un seul trajet n'empêche pas d'afficher les autres : `fetchNextDeparture` est appelé trajet par trajet avec `Promise.allSettled`.

- [ ] **Step 1 :** implémenter.
- [ ] **Step 2 :** `npm run build && npm run lint && npm test`. Attendu : vert.
- [ ] **Step 3 : Commit**
```bash
git add src/list.tsx
git commit -m "✨ Show followed trains and next departures on the home screen"
```

### Task 13 : Commande barre de menus

**Files :**
- Create : `E/src/followed-trains.tsx`
- Modify : `E/package.json` (`commands`)

**Interfaces :**
- Consumes : `getFollowedTrains` (tâche 8), `fetchFollowedOccurrences`, `occurrenceDeparture` (tâche 9), `trainStatus`, `statusLabel`, `formatClock`, `formatRelative` (tâche 7), `isInvalidKey` (tâche 7).
- Produces : la commande `{ "name": "followed-trains", "title": "Followed Trains", "description": "Show your next followed train in the menu bar", "mode": "menu-bar", "interval": "5m" }`.

Ce que la commande doit faire :
- **Données :** `useCachedPromise` sur les trains suivis puis leurs occurrences. `isLoading` reste vrai jusqu'à la fin, sinon Raycast décharge la commande trop tôt.
- **Titre :** `formatClock(occurrenceDeparture(first))`, suivi de ` +N` si en retard ou ` ✕` si supprimé. Icône `Icon.Train`.
- **Menu :**
  - une section par train suivi : titre `${departure.name} → ${arrival.name}`, sous-titre `${formatRelative(…)} · ${statusLabel(…)}` ;
  - puis `Open Journeys` (`launchCommand({ name: "list", type: LaunchType.UserInitiated })`) et `Refresh`.
- **Aucun train suivi :** icône seule (pas de titre) et un élément `Follow a train from a journey's trains (⌘F)` qui ouvre `list`.
- **Clé invalide :** icône seule et un élément `Invalid API key` qui appelle `openExtensionPreferences`. Autre erreur : un élément avec le message, et aucun crash.

- [ ] **Step 1 :** implémenter et déclarer la commande.
- [ ] **Step 2 :** `npm run build && npm run lint && npm test`. Attendu : vert.
- [ ] **Step 3 : Commit**
```bash
git add src/followed-trains.tsx package.json
git commit -m "✨ Add followed trains menu bar command"
```

### Task 14 : Docs et vérification finale (⚠ CHECKPOINT AUTEUR)

**Files :**
- Modify : `E/README.md`, `E/CHANGELOG.md` (nouvelle entrée `## [Redesign and menu bar] - {PR_MERGE_DATE}`)

- [ ] **Step 1 :** README : fonctionnalités (trains suivis, barre de menus, frise) et clé API. CHANGELOG : nouveautés et changement des identifiants de gares (« re-add journeys saved before 24/11/2026 »).
- [ ] **Step 2 :** `npm run build && npm run lint && npm test`. Attendu : vert.
- [ ] **Step 3 (auteur), dans Raycast avec `npm run dev` :**
  - clé invalide → écran dédié dans les horaires et l'accueil, élément « Invalid API key » dans la barre de menus ;
  - trajet obsolète → « Outdated journey » ;
  - suivre puis ne plus suivre un train ;
  - train suivi déjà parti → affiché pour demain ;
  - barre de menus avec 0, 1 et 2 trains suivis ;
  - sélecteur d'heure, dont une heure passée → demain ;
  - frise en thème clair et sombre ;
  - trajet avec correspondance ;
  - ajout d'un trajet, puis retour à la liste.
- [ ] **Step 4 : Commit**
```bash
git add README.md CHANGELOG.md
git commit -m "📝 Document redesign, followed trains and menu bar"
```

---

## Partie 3 — Publication (par l'auteur)

- [ ] Dans W : fusionner `feat/raycast-redesign` dans `main`, puis suivre la spec §7 : `npm whoami || npm login`, `npm version minor` (→ 0.1.0, commit et tag), `npm publish`, `git push --follow-tags`.
- [ ] Dans E : `npm install sncf-api-wrapper@^0.1.0`, `npm run build`, puis commit `⬆️ Use published sncf-api-wrapper 0.1.0`.
- [ ] Refaire les captures du store (`metadata/`) avant de publier l'extension.
