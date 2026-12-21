# Date romaine — extension Raycast

Convertit une date moderne en date romaine (Kalendes, Nones, Ides, A.V.C.) et réciproquement.
Le calcul s’inspire du [calculateur de nunc.ch](https://nunc.ch/latin/numeri-tempus/calculateur-de-date-romaine/)
(v0.7.0). La suite locale vérifie la cohérence aller-retour sur onze années témoins.

## Language / Langue

English is the default. In Raycast Settings → Extensions → Roman Date / Date romaine → Language / Langue, choose **English** or **Français**. Numeric dates use DD/MM/YYYY in both languages.

L’anglais est la langue par défaut. Dans les réglages Raycast → Extensions → Roman Date / Date romaine → Language / Langue, sélectionne **Français** ou **English**. Les dates numériques conservent le format JJ/MM/AAAA. Les noms des commandes du lanceur et les préférences affichent les deux langues.

## Installation (mode développement)

```sh
cd raycast-date-romaine
npm install
npm run dev        # ouvre l'extension dans Raycast, avec rechargement à chaud
```

Le compte auteur Raycast configuré pour la publication est `davidyannick`.

## Ce qu'il y a dedans

| Type | Nom | Rôle |
| --- | --- | --- |
| Commande | Convertir en date romaine | Saisie libre : `aujourd'hui`, `demain`, `21/12/2026`, `2026-12-21`, `21 décembre 2026`, `21 avril 753 av. J.-C.`, `21 avril -753`, `21 avril 1 A.V.C.` |
| Commande | Convertir une date romaine | `a. d. XII Kal. Ian. MMDCCLXXIX A.V.C.`, `ante diem tertium Nonas Maias`, `pridie Idus Martias 44 av. J.-C.`, `Kalendis Ianuariis 2027`, le bloc copié depuis nunc.ch… |
| Commande | Calculateur de date romaine | Le formulaire du site : jour, mois, année, ère, options, bouton « Aujourd'hui » (⌘T) |
| Commande | Copier la date romaine du jour | Sans interface : copie `a. d. XII Kal. Ian. MMDCCLXXIX A.V.C.` |
| Commande | Date romaine dans la barre des menus | Rafraîchie toutes les 10 min ; format réglable |
| Widget | Date romaine du jour | Carte de Root Search (Manage Widgets), rafraîchie toutes les 10 minutes |
| Outils AI | `@date-romaine` | `convert-date-to-roman`, `convert-roman-to-date`, `get-today-roman-date` |

## Options (préférences de l'extension, ⌘, dans Raycast)

- **Compter les années** : fondation de Rome (A.V.C., défaut) ou notre ère (A.D. / A.C.N.).
- **Chiffres romains** : soustractifs (IV, IX, défaut) ou additifs (IIII, VIIII).
- **Décalage grégorien** : non (défaut, comme sur le site) = la date grégorienne est lue telle quelle
  dans le calendrier julien ; oui = elle est d'abord convertie en julien (13 jours d'écart aujourd'hui).
  Avant le 15 octobre 1582, la date saisie est toujours lue dans le calendrier julien.

## Conventions (celles de nunc.ch)

- Jour exact à l'ablatif (*Kalendis Ianuariis*), compte à rebours à l'accusatif (*ante diem … Kalendas Ianuarias*).
- Bissextile selon Celse : 24 février = a. d. VI, 25 février = a. d. **bis** VI Kal. Mart.
- *Quinctilis* avant 44 av. J.-C., *Sextilis* avant 8 av. J.-C.
- L'année affichée est celle du jour lui-même (le 31 décembre 2026 est *pridie Kalendas Ianuarias MMDCCLXXIX*).
- Pas d'an zéro ; plage : 753 av. J.-C. (an I A.V.C.) à 3000.
- Dans l'autre sens, une année en chiffres arabes sans marqueur est une année de notre ère ;
  en chiffres romains sans marqueur, elle suit l'option « Compter les années ». Sans année, l'année en cours.

## Widget et calendrier mensuel

Dans **Manage Widgets**, ajoute Date romaine du jour. Avec un autre widget sur la rangée, sélectionne la carte et utilise ⌘+ ou ⌘−, ou déplace la séparation. Raycast fixe la hauteur et répartit les tuiles selon la largeur. La première copie la forme abrégée avec année et la deuxième le texte latin complet. Le widget fonctionne hors ligne.

Dans **Calendrier romain mensuel**, saisis 03/-44 pour mars 44 avant notre ère. Utilise ⌘← et ⌘→ pour changer de mois, ⌘T pour revenir au mois courant. Entrée copie la date. Les macrons et notes de grammaire sont facultatifs dans les préférences.

Le calendrier antique donne une sélection de fêtes et de statuts. Les lettres A à H sont projetées sur une année commune à partir du 1er janvier. Les statuts manquants ne sont pas extrapolés.

Dans le menu ⌘K d’un jour, ouvre le missel de 1962 (à partir de 1962) ou le calendrier général actuel (à partir de 1970). Le calcul local fournit des repères temporels et les principales fêtes mobiles aux dates générales, sans arbitrer les transferts diocésains. Pour le détail du jour, seule l’ouverture de la fiche lance une consultation de Missale Meum (date, anglais) ou de Liturgical Calendar API (année, langue choisie et latin). Les lectures AELF suivent le calendrier français. Les réponses peuvent être mises en cache par Raycast.

La saisie civile française JJ/MM/AAAA suit le calendrier julien avant le 15 octobre 1582, sans année zéro. La copie ISO utilise le grégorien proleptique avec années astronomiques. Pour les dates anciennes positives, la saisie AAAA-MM-JJ reste civile et peut donc différer de l’export ISO. Les années ISO négatives à six chiffres et 0000 sont comprises comme astronomiques.

## Vérification

Avec Node 22.13 ou plus récent, lance npm test pour les tests locaux. Après npm ci, lance npm run build puis npm run dev pour vérifier le rendu dans Raycast.

## Fichiers

- `src/lib/roman-calendar.ts` : le moteur (sans dépendance à Raycast).
- `src/*.tsx` : les commandes ; `src/widgets/today.tsx` : le widget ; `src/tools/*.ts` : les outils AI.

### Sources des repères antiques
Tableaux mensuels des fastes, statuts relevés pour les jours identifiés sans ambiguïté.
- https://en.wikipedia.org/wiki/Ianuarius
- https://en.wikipedia.org/wiki/Februarius
- https://en.wikipedia.org/wiki/Martius_%28month%29
- https://en.wikipedia.org/wiki/Aprilis
- https://en.wikipedia.org/wiki/Maius
- https://en.wikipedia.org/wiki/Iunius_%28month%29
- https://en.wikipedia.org/wiki/Quintilis
- https://en.wikipedia.org/wiki/Sextilis
- https://en.wikipedia.org/wiki/September_%28Roman_month%29
- https://en.wikipedia.org/wiki/October_%28Roman_month%29
- https://en.wikipedia.org/wiki/November_%28Roman_month%29
- https://en.wikipedia.org/wiki/December_%28Roman_month%29
