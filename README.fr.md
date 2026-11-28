# Userscripts

Deux userscripts pour un web plus calme : des pages sombres le soir, et des vidéos qui ne se lancent que quand on le demande.

*[English version](README.md)*

## Thème sombre générique

Assombrit les pages claires quand l'appareil est en mode sombre, sur les sites qui n'ont pas leur propre thème sombre.

- Inverse les couleurs de la page, puis rétablit les photos et vidéos pour qu'elles gardent leurs vraies couleurs. Les logos et pictogrammes s'inversent avec leur fond, ce qui les garde lisibles.
- Les sites déjà sombres, ou qui déclarent un thème sombre actif, ne sont pas touchés. Un site au fond sombre avec des encarts clairs garde son fond sombre.
- Retient sa décision pour chaque site : à la visite suivante, la page est sombre dès le premier affichage, sans flash blanc.
- Le contenu ajouté après coup (défilement infini, applications JavaScript) est traité au fur et à mesure.

Réglages en tête de fichier : `EXCLUSIONS` (sites à ne jamais assombrir), `FOLLOW_SYSTEM` (n'agir que si l'appareil est en mode sombre), `LIGHT_THRESHOLD` (à partir de quand une page est jugée claire).

**[Installer](https://gitlab.com/nieven-oss/userscripts/-/raw/main/dark-theme.user.js)**

## Vidéos : pas d'autoplay, pas de lecteur flottant

- Une vidéo ne démarre que juste après un tap ou une touche. Les vidéos en lecture automatique sont bloquées et déchargées : rien ne se télécharge en arrière-plan.
- Les lecteurs intégrés connus (Dailymotion, Vimeo, JW Player, Brightcove, Twitch, vidéos YouTube intégrées…) sont remplacés par une façade « ▶ Lire la vidéo » de même taille. Le vrai lecteur se charge au tap.
- Les lecteurs qui vous suivent au défilement restent à leur place dans la page, ou sont masqués et mis en pause tant que le site les fait flotter.
- Fonctionne aussi avec les lecteurs en iframe et en shadow DOM.
- YouTube lui-même n'est pas touché : la vidéo y est le contenu de la page. Les vidéos YouTube intégrées dans d'autres sites restent gérées.

Réglage en tête de fichier : `DEBUG` (affiche un panneau de diagnostic en bas de l'écran).

**[Installer](https://gitlab.com/nieven-oss/userscripts/-/raw/main/video-no-autoplay.user.js)**

## Installation

- **iPhone / iPad (Safari) :** l'app Userscripts n'a pas de champ pour coller une URL : l'installation se fait depuis Safari.
  1. Installez l'app gratuite [Userscripts](https://apps.apple.com/app/userscripts/id1463298887), puis activez son extension dans *Réglages → Apps → Safari → Extensions*, en l'autorisant sur les autres sites web.
  2. Ouvrez un lien **Installer** ci-dessus dans Safari. Le code du script s'affiche en texte brut : c'est normal.
  3. Touchez l'icône **ᴬA** (ou la pièce de puzzle) dans la barre d'adresse, puis **Userscripts**. Si l'extension le demande, autorisez-la sur ce site.
  4. Touchez **Install**. L'extension vérifie ensuite elle-même les mises à jour.
- **Ordinateur (thème sombre) :** avec [Violentmonkey](https://violentmonkey.github.io/) ou [Tampermonkey](https://www.tampermonkey.net/), cliquez sur le lien **Installer** du thème sombre ci-dessus.

## Compatibilité

| Script | Testé sur |
|---|---|
| Thème sombre générique | iOS (Safari + Userscripts), Firefox sur ordinateur |
| Vidéos : pas d'autoplay, pas de lecteur flottant | iOS (Safari + Userscripts). Pensé pour le mobile : peu d'intérêt sur ordinateur. |

Les retours sont les bienvenus dans les [tickets](https://gitlab.com/nieven-oss/userscripts/-/issues).

## Soutenir le projet

Ces scripts sont gratuits. S'ils vous rendent service, vous pouvez soutenir leur développement sur [GitHub Sponsors](https://github.com/sponsors/nieven-dev).

## Licence

[AGPL-3.0-or-later](LICENSE).
