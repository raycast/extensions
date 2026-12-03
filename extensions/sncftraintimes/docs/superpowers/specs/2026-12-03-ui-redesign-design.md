# Refonte de l'interface SncfTrainTimes + barre de menus — design

Date : 2026-12-03 · Dépôts touchés : `SncfTrainTimes` (extension Raycast) et `sncf-api-wrapper` (`/Users/pavasseur/Desktop/test/web/sncf-api-wrapper`)

## 1. Intention

L'extension marche, et son auteur s'y est habitué. Ce n'est pas une douleur précise qui motive la refonte : Raycast et l'API SNCF permettent aujourd'hui de faire nettement mieux, et l'API renvoie beaucoup d'informations que l'extension ignore. Le but est une extension plus claire, plus agréable et plus « train ».

L'usage réel : l'auteur prend presque toujours **le même train à une heure précise** (par exemple le 17h12 le soir, le 7h42 le matin). Savoir qu'un train part à 13h ne l'intéresse pas ; il veut voir d'un coup d'œil l'état de *son* train.

Réussite : en un regard (barre de menus ou accueil), on sait si son train est à l'heure, en retard de combien et pourquoi, sans ouvrir SNCF Connect.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- Suivre un ou plusieurs trains précis et voir leur état dans une commande de barre de menus et en tête de l'accueil.
- Écran Horaires lisible : heure, ligne colorée, numéro, état, et le parcours (arrêts, retard arrêt par arrêt) à côté.
- Exploiter les données de l'API non utilisées : ligne et couleur, numéro du train, arrêts intermédiaires, temps réel ou théorique, cause du retard, CO₂.
- Faire évoluer `sncf-api-wrapper` pour exposer ces données et des erreurs explicites, et republier une version.

**Non-objectifs** (pas dans cette refonte)
- Tableau des départs d'une gare.
- Notifications de retard.
- Choix des jours de circulation d'un train suivi.
- Voie / quai et prix (l'API ne les fournit pas : pas de voie, `fare.found: false`).
- Traduction de l'interface.
- Migration automatique des trajets enregistrés avec les anciens identifiants de gares.

**Anti-objectifs** (échec même si « ça marche »)
- Un coup d'œil plus lent qu'avant : l'état du train suivi doit être lisible sans ouvrir de panneau.
- Casser les trajets déjà enregistrés (format de stockage `journeys` inchangé).
- Afficher « On time » pour un train dont l'API n'a pas de temps réel.

## 3. Contraintes

- **Raycast** : uniquement les composants natifs (List, Detail, Form, MenuBarExtra, icônes, tags, couleurs) et des images dans le markdown. Interface en **anglais américain** (règle du store, pas de localisation).
- **Version** : passer à `@raycast/api` 2.x (dernière : 2.15.0, exige Node ≥ 22.22.2) et `@raycast/utils` 2.x (dernière : 2.3.3). Le store exige la dernière version de l'API.
- **API SNCF** (Navitia, `https://api.sncf.com/v1/coverage/sncf`) : depuis le 24/11/2026, identifiants NeTEx (`stop_area:SNC:FR::LMU:…`, `stop_area:IDFM:73626`). Les anciens `stop_area:SNCF:87…` renvoient `404 unknown_object`. Clé invalide : `401` avec `{"message": …}`. Quota gratuit limité : rester sobre en appels.
- **Données observées** (réponses réelles du 03/12/2026) : `display_informations.{commercial_mode, network, code, color, text_color, trip_short_name, headsign, direction}`, `stop_date_times[]` avec heures prévues et réelles, `data_freshness` (`realtime` / `base_schedule`), `co2_emission.value` en grammes, `disruptions[]` au niveau de la réponse, reliées aux sections par `display_informations.links[rel=disruptions]`. `physical_mode` est peu fiable (un TER y apparaît en « Train Transilien ») : utiliser `commercial_mode`.

## 4. Approches envisagées

| | Approche | Pour | Contre |
|---|---|---|---|
| A | Garder le wrapper tel quel, utiliser `journeys()` | Un seul dépôt | `journeys()` perd `disruptions[]` (donc la cause du retard) et masque les erreurs HTTP |
| **B** | **Faire évoluer le wrapper, le republier, puis l'extension** | Corrige la cause des erreurs opaques pour tous les usages ; extension plus mince | Deux dépôts, une publication npm |
| C | Appeler l'API directement depuis l'extension | Vrais codes d'erreur, une dépendance de moins | Réécrire types et recherche de gares ; le paquet de l'auteur ne sert plus |

**Choix de l'auteur : B.** Il a cloné le wrapper localement et republiera une version. (Une variante « A + appel direct pour les horaires » avait été proposée avant ce choix.)

## 5. Ce qui est décidé

### 5.1 `sncf-api-wrapper` → version 0.1.0

0. **Remettre le dépôt au niveau de la 0.0.11 publiée.** Le dépôt est resté en 0.0.9 : la 0.0.11 sur npm contient `src/check.ts` (`checkApiKey`) et son export dans `src/index.ts`, jamais commités. Ce sont les seules différences avec la 0.0.11 (vérifié avec la source map `dist/index.cjs.map` du paquet publié, qu'on peut retrouver avec `npm pack sncf-api-wrapper@0.0.11`). Contenu exact de `src/check.ts`, puis `export { checkApiKey } from "./check"` dans `src/index.ts` :
   ```ts
   export async function checkApiKey(api_key: string): Promise<boolean> {
     const url = `https://api.sncf.com/v1/coverage/sncf/`
     try {
       const res = await fetch(url, {
         headers: {
           Authorization: api_key
         }
       })
       const json = await res.json()
       return res.status === 200 || !!json.regions
     } catch (err) {
       return false
     }
   }
   ```
   Commit dédié, et `version` à `0.0.11` dans `package.json`.
1. **Erreurs explicites.** `journeys`, `simplifiedJourneys` et `places` lèvent une `SncfApiError` (exportée) quand `!res.ok` ou que le corps contient `error` :
   ```ts
   class SncfApiError extends Error { status: number; id?: string }
   // message = body.error?.message ?? body.message ; id = body.error?.id
   ```
   Exemples : `401` sans `id` (clé), `404` + `unknown_object` (gare inconnue), `no_solution` (aucun train). Une panne réseau garde l'`Error` actuelle. Changement de comportement : `journeys()` renvoyait `undefined` sur erreur, il lève désormais.
2. **`SimplifiedJourney` enrichi, sans rien retirer** (ajouts seulement, les champs existants gardent leur format) :
   - par section : `train` (`commercialMode`, `network`, `code`, `name`, `color`, `textColor`, `number` = `trip_short_name`, `headsign`, `direction`), `realtime` (`data_freshness === "realtime"`), `departureDelayMinutes` et `arrivalDelayMinutes` (signés, `null` sans heure prévue), `stops[]` (`name`, `departureTime`, `baseDepartureTime`, `arrivalTime`, `baseArrivalTime`), `co2Grams` ;
   - par trajet : `durationSeconds`, `co2Grams`.
3. **Sections retenues par type** : garder les sections `type === "public_transport"` au lieu de retirer la première et la dernière par position (aujourd'hui, un trajet sans marche d'approche perdrait un train).
4. **`prepublishOnly`** : `npm test && npm run build`, pour ne jamais publier un `dist` périmé.
5. **Tests** : nouvelle fixture capturée sur l'API actuelle (identifiants NeTEx), tests des nouveaux champs et des erreurs (401, 404 `unknown_object`). README mis à jour.

### 5.2 Extension

**Stockage (LocalStorage)**
- `journeys` : inchangé.
- `followedTrains` (nouveau) : `{ departure: StopPoint; arrival: StopPoint; departureTime: "HH:mm" }[]`. Un train suivi = un trajet + une heure de départ prévue. Supprimer un trajet supprime ses trains suivis.

**Retrouver un train suivi pour un jour donné**
- Appel `simplifiedJourneys` avec `datetime` = ce jour à `departureTime`, `datetime_represents: "departure"`, `data_freshness: "realtime"`, petit `count`. Le train est celui dont la première section a une heure de départ **prévue** égale à `departureTime`.
- Absent en temps réel mais présent en `base_schedule` → **Cancelled**. Absent des deux → **Not running** ce jour-là.
- **Prochaine occurrence** : aujourd'hui tant que le départ réel n'est pas passé, sinon demain.

**États d'un train** (un seul helper, utilisé partout)

| État | Condition | Couleur |
|---|---|---|
| Cancelled | règle ci-dessus | rouge |
| Delayed +n min | `realtime` et `departureDelayMinutes > 0` | orange |
| On time | `realtime` et retard ≤ 0 | vert |
| Scheduled | pas de temps réel | gris |

Le temps réel dépend du train, pas des perturbations. Le 03/12/2026, un TER Lyon → Grenoble sans retard était en `realtime`, donc vert « On time », alors qu'un TGV Paris → Lyon était en `base_schedule`, donc gris « Scheduled ». Ce gris est voulu : décidé avec l'auteur, il évite un faux « On time ». Pour un train sans temps réel, c'est son état normal.

**Trains supprimés dans l'écran Horaires** *(décision de l'assistant)* : ils restent visibles, en rouge et barrés, comme dans la maquette choisie. Le constructeur vérifie d'abord si la réponse en temps réel les contient déjà, avec une perturbation dont l'effet est `NO_SERVICE`. Sinon, il fait un second appel en `base_schedule` et fusionne les deux réponses. Cet écran ne se charge que sur action de l'utilisateur, donc l'appel en plus pèse peu sur le quota.

**Commande « List Train Journeys » (accueil, nom `list` inchangé)**
- Section **Followed Trains** : un élément par train suivi, avec la prochaine occurrence (« in 8 min », « tomorrow 07:42 »), ligne colorée, numéro et état.
- Section **Journeys** : chaque trajet avec son prochain départ et son état en accessoire (un appel `count: 1` par trajet).
- Données mises en cache (`useCachedPromise`) pour un affichage immédiat, puis rafraîchies.
- Actions : ↵ ouvrir les horaires du trajet, ⌘⇧F ne plus suivre, ⌘⇧R ajouter le trajet retour, ⌘⌫ supprimer, ⌘R rafraîchir, préférences.

**Écran Horaires d'un trajet (`detail.tsx`) — option B des maquettes**
- Liste courte : pastille de couleur d'état, « 17:12 », « → 18:35 », ★ si suivi, retard en accessoire. Panneau de détail affiché par défaut, ⌘D pour le masquer.
- **Sélecteur d'heure** (`searchBarAccessory`) : « Now » puis les heures pleines de 05:00 à 23:00. Une heure déjà passée aujourd'hui renvoie au lendemain. Environ 10 trains affichés.
- **Panneau de détail** : en haut, la **frise du parcours** en image générée (SVG) : arrêts en colonne reliés par un trait de la couleur de la ligne, heure prévue barrée et heure réelle en orange si elles diffèrent, 🚆 au départ, ou au dernier arrêt passé si le train roule. Avec correspondance : sections empilées, correspondance marquée. En dessous, des métadonnées : Train (tag à la couleur de la ligne + numéro), Network, Direction, Delay + cause (messages des perturbations), Real-time (Yes/No), CO₂ (kg, une décimale).
- Actions : ⌘F suivre ce train, ⌘⇧F ne plus suivre, ⌘D afficher/masquer le détail, ⌘R rafraîchir.
- Erreurs, via `SncfApiError` (remplace la parade actuelle `checkApiKey` et le test du préfixe `stop_area:SNCF:`) : `401` → écran « clé invalide » existant ; `404 unknown_object` → écran « Outdated journey » existant ; `no_solution` → liste vide « No train at this time » ; autre → toast avec le message de l'API.

**Commande de barre de menus (nouvelle)**
- `mode: "menu-bar"`, `interval: "5m"`. Activation et désactivation natives de Raycast (lancement, « Deactivate Command », réglages) : **pas de préférence maison**.
- Titre : icône train + prochaine occurrence du train suivi le plus proche, par exemple « 17:12 +8 ».
- Menu : tous les trains suivis triés par prochaine occurrence (trajet, heure, état), puis « Open Journeys » (lance `list`) et « Refresh ».
- Aucun train suivi : icône seule et un élément qui explique comment suivre un train. Clé invalide : icône et élément « Invalid API key » qui ouvre les préférences.

**Commande « Add Train Journey » (nom `add` inchangé)** : après l'ajout, l'utilisateur revient à sa liste de trajets au lieu de rester sur le formulaire. Rien d'autre ne change.

**Mise en forme** : heures `HH:mm` Europe/Paris ; date seulement si ce n'est pas aujourd'hui ; durées « 1h23 » ; temps relatif « in 8 min ».

**Dépendances** : `@raycast/api` ^2.15, `@raycast/utils` ^2.3, outils de lint et types React alignés, `sncf-api-wrapper` ^0.1.0.

## 6. Laissé au constructeur

**Accès à l'API** *(décision de l'assistant)* : la clé n'existe que dans les préférences Raycast. Le plan commence donc par une étape de capture. L'auteur lance un script qui lui demande sa clé sans l'afficher, comme le diagnostic du 03/12/2026. Le script enregistre dans `sncf-api-wrapper/data/` des réponses réelles, sans la clé :
- un trajet direct et un trajet avec correspondance ;
- une erreur `401` et une erreur `404 unknown_object` ;
- une réponse `no_solution` ;
- si possible, un train supprimé.

Ces fichiers servent de fixtures aux tests et tranchent les vérifications ci-dessous.

- **À vérifier en premier** : Raycast affiche-t-il une image `data:image/svg+xml` dans le markdown d'un `List.Item.Detail` ? Sinon, écrire le SVG dans `environment.supportPath` et le référencer par chemin. En dernier recours, un tableau markdown des arrêts.
- **À vérifier sur l'API** : la règle Cancelled / Not running (comportement réel de Navitia pour un train supprimé en temps réel), et la façon dont `no_solution` arrive (code HTTP).
- Retour à la liste après ajout quand « Add » est lancé seul (`pop` ou `launchCommand`).
- Remplacer `moment-timezone` par `Intl.DateTimeFormat` : autorisé, pas exigé.
- Découpage en fichiers, nommage, palette exacte, taille de la frise.
- Rafraîchir README, CHANGELOG et captures du store : les captures seront refaites par l'auteur.

## 7. Republier le wrapper (procédure pour l'auteur)

Depuis `/Users/pavasseur/Desktop/test/web/sncf-api-wrapper` :

```bash
npm install
npm test
npm run build
```

Tester dans l'extension **avant** de publier (lien local) :

```bash
cd /Users/pavasseur/Desktop/test/web/raycast/SncfTrainTimes && npm install ../../sncf-api-wrapper
```

Publier (`npm version` crée le commit et le tag `v0.1.0`) :

```bash
npm whoami || npm login
npm version minor
npm publish
git push --follow-tags
```

Repasser l'extension sur la version publiée :

```bash
cd /Users/pavasseur/Desktop/test/web/raycast/SncfTrainTimes && npm install sncf-api-wrapper@^0.1.0
```

## 8. Vérification

- Wrapper : `npm test` vert (nouveaux champs, erreurs 401/404, sections par type).
- Extension : `npm run build` et `npm run lint` verts ; un petit contrôle exécutable de la logique pure (état d'un train, prochaine occurrence, mise en forme des durées).
- Dans Raycast, par l'auteur : clé invalide ; trajet obsolète ; suivre / ne plus suivre ; barre de menus avec 0, 1 et 2 trains suivis ; sélecteur d'heure ; rendu de la frise ; trajet avec correspondance.
