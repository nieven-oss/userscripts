// ==UserScript==
// @name             Generic dark theme
// @name:fr          Thème sombre générique
// @description      Applies a dark theme to light pages when the device is in dark mode. Sites that are already dark are left untouched.
// @description:fr   Applique un thème sombre aux pages claires quand l'appareil est en mode sombre. Les sites déjà sombres ne sont pas touchés.
// @namespace        https://gitlab.com/nieven-oss/userscripts
// @author           Nieven
// @version          14.0.4
// @license          AGPL-3.0-or-later
// @homepageURL      https://gitlab.com/nieven-oss/userscripts
// @supportURL       https://gitlab.com/nieven-oss/userscripts/-/issues
// @contributionURL  https://github.com/sponsors/nieven-dev
// @updateURL        https://gitlab.com/nieven-oss/userscripts/-/raw/main/dark-theme.user.js
// @downloadURL      https://gitlab.com/nieven-oss/userscripts/-/raw/main/dark-theme.user.js
// @match            *://*/*
// @run-at           document-start
// @noframes
// @grant            none
// ==/UserScript==

(function () {
  'use strict';

  if (window.top !== window.self) return;

  // --- Réglages --------------------------------------------------------------

  // Sites à ne jamais assombrir (le domaine et ses sous-domaines).
  const EXCLUSIONS = [
    // 'exemple.fr',
  ];

  // true : n'agit que si l'iPhone est en mode sombre.
  const FOLLOW_SYSTEM = true;

  // Au-dessus de ce seuil (0 = noir, 1 = blanc), une page est jugée claire.
  const LIGHT_THRESHOLD = 0.5;

  const CLASS = 'nc-dark';
  const CACHE_KEY = 'nc-dark-theme';

  // --- Exclusions ------------------------------------------------------------

  const host = location.hostname;
  if (EXCLUSIONS.some((d) => host === d || host.endsWith('.' + d))) return;

  const systemDark = matchMedia('(prefers-color-scheme: dark)');

  // --- Style -----------------------------------------------------------------
  // On inverse toute la page, puis on ré-inverse les photos pour qu'elles
  // gardent leurs vraies couleurs. Un média dans un média déjà ré-inversé
  // n'est pas touché une seconde fois.

  // <picture> n'en fait pas partie : c'est son <img> qui porte le filtre. Un
  // <picture> en display: contents (Humorix sur mobile) n'a pas de boîte, son
  // filtre était ignoré et la photo restait en négatif.
  const MEDIA = 'img, video, canvas, iframe, embed, object, svg image, [style*="background-image"], [data-nc-photo]';

  // Les logos et pictogrammes (SVG, logos monochromes) ne sont PAS rétablis :
  // ils s'inversent avec leur fond, ce qui garde le contraste. Un logo blanc
  // sur une tuile sombre devient noir sur clair, au lieu de rester blanc sur
  // une tuile devenue claire.
  const GRAPHIC = '[src*=".svg" i], [src^="data:image/svg" i], [data-nc-graphic]';

  // Exception : les logos en couleurs (data-nc-color), SVG compris, gardent
  // leurs vraies couleurs. Inversé, le rouge de Darty virait au saumon et le
  // bleu d'IKEA au bleu ciel.

  const CSS = `
    html.${CLASS} {
      filter: invert(1) hue-rotate(180deg) !important;
      background: #fff !important;
    }
    html.${CLASS} :is(${MEDIA}):not(${GRAPHIC}),
    html.${CLASS} [data-nc-color] {
      filter: invert(1) hue-rotate(180deg) !important;
    }
    html.${CLASS} :is(${MEDIA}) :is(${MEDIA}, [data-nc-color]) {
      filter: none !important;
    }`;

  function injectStyle() {
    if (document.getElementById('nc-dark-style')) return;
    const style = document.createElement('style');
    style.id = 'nc-dark-style';
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  // --- Photo ou logo ? -------------------------------------------------------

  // PNG et GIF illisibles : petits = logos ou pictogrammes, grands = photos.
  const GRAPHIC_MAX_AREA = 600 * 600;

  // Lecture des pixels, possible seulement pour les images du site lui-même
  // (ou servies avec CORS). Aucune requête supplémentaire : on lit l'image
  // déjà chargée, réduite à 16 × 16.
  // Une image d'un autre domaine bloquerait définitivement le canevas : on ne
  // la dessine pas, et chaque lecture prend un canevas neuf (16 × 16, minime).
  function readable(img) {
    if (img.crossOrigin) return true;
    try {
      const u = new URL(img.currentSrc || img.src, location.href);
      return u.protocol === 'data:' ? !/^data:image\/svg/i.test(u.href) : u.origin === location.origin;
    } catch (e) {
      return false;
    }
  }

  // Renvoie 'photo', 'graphic', ou null si les pixels sont illisibles.
  // vector : image SVG, jugée sur ses seules couleurs (un logo SVG sur fond
  // opaque n'est pas une photo pour autant).
  function inspectPixels(img, vector) {
    if (!readable(img)) return null;
    try {
      const probe = document.createElement('canvas');
      probe.width = probe.height = 16;
      const ctx = probe.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 16, 16);
      const d = ctx.getImageData(0, 0, 16, 16).data;
      let transparent = 0, opaque = 0, saturation = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 250) transparent++;
        if (d[i + 3] > 128) {
          opaque++;
          saturation += (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) / 255;
        }
      }
      const colorful = opaque && saturation / opaque > 0.15;
      if (vector) return colorful ? 'photo' : 'graphic';
      // Sans transparence : une photo, toujours.
      if (transparent === 0) return 'photo';
      // Transparente : logo monochrome (blanc, noir, gris), ou objet détouré
      // en couleurs (produit, illustration) qu'on garde au naturel.
      return colorful ? 'photo' : 'graphic';
    } catch (e) {
      return null; // image d'un autre domaine : pixels protégés
    }
  }

  const isSvg = (src) => /^data:image\/svg|\.svg([?#]|$)/i.test(src);

  function isGraphic(img) {
    const src = (img.currentSrc || img.src || '').toLowerCase();
    // SVG du site lui-même : logo en couleurs gardé tel quel, pictogramme
    // monochrome inversé. D'un autre domaine (pixels illisibles) : inversé.
    if (isSvg(src)) return inspectPixels(img, true) !== 'photo';
    // Le JPEG n'a pas de transparence : c'est une photo.
    // Un service d'images peut convertir à la volée : media.png?format=jpg
    // (Leroy Merlin) est un JPEG, pas un PNG.
    if (/\.jpe?g([?#]|$)|[?&](format|fm|f|output)=p?jpe?g(&|#|$)/.test(src)) return false;
    const verdict = inspectPixels(img);
    if (verdict) return verdict === 'graphic';
    // Pixels illisibles : on se fie au format, à la forme et à la taille.
    if (!/\.(png|gif)([?#]|$)/.test(src)) return false;
    // Taille de l'original si la balise la déclare : une vignette réduite
    // d'une grande capture (224 × 126 pour un original de 1884 × 1060)
    // reste une photo.
    const aw = parseInt(img.getAttribute('width'), 10) || 0;
    const ah = parseInt(img.getAttribute('height'), 10) || 0;
    const declared = aw * ah > img.naturalWidth * img.naturalHeight;
    const w = declared ? aw : img.naturalWidth, h = declared ? ah : img.naturalHeight;
    // Portrait : affiche, couverture, pochette. Un logo l'est rarement.
    if (h > w * 1.15) return false;
    // Paysage aux proportions d'une photo (de 4:3 à 2:1, dont le 16:9 des
    // vignettes) et assez haut : une vignette, pas un logo. Les logos sont
    // plutôt carrés, très allongés (3:1 et plus) ou petits.
    if (h >= 120 && w >= h * 1.3 && w <= h * 2) return false;
    // Piste si cette règle de forme ne suffit plus : lire l'en-tête du PNG.
    // Ses premiers octets disent s'il a une couche de transparence (IHDR :
    // type de couleur 4 ou 6, ou un bloc tRNS avant IDAT). Une requête
    // partielle (Range: bytes=0-63) via GM.xmlHttpRequest suffit, sur tout
    // site, mais il faut déclarer @grant GM.xmlHttpRequest et @connect *, et
    // le verdict arrive après l'affichage (bref passage en négatif).
    // Sans transparence : photo, comme pour les pixels lisibles.
    return w * h <= GRAPHIC_MAX_AREA;
  }

  function mark(el, on) {
    if (on) el.setAttribute('data-nc-graphic', '');
    else el.removeAttribute('data-nc-graphic');
  }

  // Verdict mémorisé par adresse d'image : une même image (logo répété,
  // vignette réutilisée) n'est examinée qu'une fois.
  const verdicts = new Map();
  // Dernière adresse classée pour chaque balise <img>.
  const classified = new WeakMap();

  // Reclassée quand son adresse change : une image paresseuse commence
  // souvent par un pixel transparent de remplissage, puis reçoit la vraie photo.
  function classify(img) {
    if (!img.naturalWidth) return;
    const src = img.currentSrc || img.src;
    if (classified.get(img) === src) return;
    classified.set(img, src);
    let graphic = verdicts.get(src);
    if (graphic === undefined) {
      graphic = isGraphic(img);
      if (verdicts.size < 2000) verdicts.set(src, graphic);
    }
    mark(img, graphic);
    // Un SVG est inversé par la feuille de style quoi qu'il arrive : il faut
    // le marquer pour lui rendre ses couleurs.
    if (!graphic && isSvg(src)) img.setAttribute('data-nc-color', '');
    else img.removeAttribute('data-nc-color');
  }

  // Photos posées en image de fond par la feuille de style du site
  // (bandeaux, vignettes) : sans ce repérage, elles restaient en négatif.
  // Les SVG, PNG et GIF de fond sont traités comme des pictogrammes, qu'ils
  // soient donnés par adresse ou intégrés en data: (touches d'un clavier
  // virtuel bancaire, par exemple).
  function isPhotoBackground(bg) {
    const urls = bg.match(/url\(([^)]*)\)/g);
    if (!urls) return false;
    return urls.some((u) => {
      const s = u.slice(4, -1).replace(/["']/g, '').toLowerCase();
      return !/^data:image\/(svg|png|gif)|\.(svg|png|gif)([?#]|$)/.test(s);
    });
  }

  // Un passage sur la page à chaque décision ou fin de chargement,
  // sans observer la page en continu. Deux façons de poser une photo en CSS :
  // en image de fond, ou en remplaçant le contenu de l'élément
  // (content: url(...)).
  // Balises jamais affichées ou déjà traitées comme médias : on les saute.
  const TEXT_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE',
    'IMG', 'SOURCE', 'PICTURE', 'VIDEO', 'IFRAME', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION',
    'svg', 'path', 'g', 'use', 'circle', 'rect', 'polygon', 'line']);

  // Logo SVG intégré à la page (Darty) : en couleurs s'il mêle plusieurs
  // teintes dont une vive. Un pictogramme d'une seule couleur, même vive,
  // reste inversé : sa teinte est conservée, sa clarté suit le thème.
  const SVG_SHAPES = 'path, rect, circle, ellipse, polygon, polyline, text';
  const SVG_HIDDEN = 'defs, clipPath, clippath, mask, symbol, pattern, marker';

  function markSvg(svg) {
    if (svg.ownerSVGElement || svg.hasAttribute('data-nc-color')) return;
    const colors = new Set();
    let vivid = false, n = 0;
    for (const shape of svg.querySelectorAll(SVG_SHAPES)) {
      if (shape.closest(SVG_HIDDEN)) continue;
      if (++n > 60) break;
      const cs = getComputedStyle(shape);
      for (const paint of [cs.fill, cs.stroke]) {
        const c = parseColor(paint); // « none » et dégradés ignorés
        if (!c) continue;
        colors.add((c.r >> 4) + ',' + (c.g >> 4) + ',' + (c.b >> 4));
        if (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) > 0.3 * 255) vivid = true;
      }
    }
    if (vivid && colors.size >= 2) svg.setAttribute('data-nc-color', '');
  }

  // Champ de saisie hébergé dans une iframe d'un autre domaine (numéro de
  // carte bancaire chez Worldline, Stripe, Adyen…). Ré-inversé comme un
  // média, son texte noir sur fond transparent restait noir sur la page
  // devenue sombre. On le laisse s'inverser avec la page : texte clair.
  const FIELD_FRAME = /card|carte|cvv|cvc|crypto|expir|payment|paiement|hosted|field/i;

  function markFrame(frame) {
    const h = frame.getBoundingClientRect().height;
    if (!h || h > 80) return;
    const label = [frame.id, frame.name, frame.title, frame.className, frame.src].join(' ');
    if (frame.closest('form') || FIELD_FRAME.test(label)) frame.setAttribute('data-nc-graphic', '');
  }

  function markPhoto(el) {
    if (el.tagName === 'svg') return markSvg(el);
    if (el.tagName === 'IFRAME') return markFrame(el);
    if (TEXT_TAGS.has(el.tagName) || el.hasAttribute('data-nc-photo')) return;
    const style = getComputedStyle(el);
    const bg = style.backgroundImage;
    const content = style.content;
    if ((bg !== 'none' && isPhotoBackground(bg)) ||
        (content && content.startsWith('url(') && isPhotoBackground(content))) {
      el.setAttribute('data-nc-photo', '');
    }
  }

  function markBackgroundPhotos() {
    if (!document.body) return;
    for (const el of document.body.getElementsByTagName('*')) markPhoto(el);
  }

  // Contenu ajouté après coup (applications JavaScript, chargement au
  // défilement) : seuls les nouveaux éléments sont examinés, et uniquement
  // tant que la page est assombrie. L'examen a lieu dans le rappel de
  // l'observateur, que le navigateur exécute avant d'afficher l'image
  // suivante : la photo n'apparaît jamais en négatif.
  let addObs = null;

  function watchAdditions(on) {
    if (on && !addObs && document.body) {
      addObs = new MutationObserver((muts) => {
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (n.nodeType !== 1 || !n.isConnected) continue;
            markPhoto(n);
            for (const el of n.getElementsByTagName('*')) markPhoto(el);
          }
        }
      });
      addObs.observe(document.body, { childList: true, subtree: true });
    } else if (!on && addObs) {
      addObs.disconnect();
      addObs = null;
    }
  }

  function classifyAll() {
    for (const img of document.images) classify(img);
    markBackgroundPhotos();
  }

  // Chaque image à la fin de son chargement (événement capturé au niveau du
  // document, sans observer la page).
  document.addEventListener('load', (e) => {
    if (!document.documentElement.classList.contains(CLASS)) return;
    if (e.target.tagName === 'IMG') classify(e.target);
    else if (e.target.tagName === 'IFRAME') markFrame(e.target);
  }, true);

  // --- Cadre sombre ----------------------------------------------------------
  // Un site au fond noir avec des encarts clairs est jugé clair et inversé :
  // le fond noir devenait blanc, la plus grande surface de l'écran éblouissait.
  // On garde le fond du <body> tel quel en lui donnant la couleur qui, une
  // fois inversée, redonne l'originale. Même chose pour le texte posé
  // directement dessus. L'image de fond (dégradé, motif) est retirée : elle
  // ne peut pas être ré-inversée sans ré-inverser tout le contenu.

  // Couleur à poser pour qu'invert(1) hue-rotate(180deg) affiche c.
  // hue-rotate(180deg) est sa propre inverse.
  function compensate({ r, g, b }) {
    const clamp = (v) => Math.round(Math.min(255, Math.max(0, v)));
    const hr = -0.574 * r + 1.430 * g + 0.144 * b;
    const hg = 0.426 * r + 0.430 * g + 0.144 * b;
    const hb = 0.426 * r + 1.430 * g - 0.856 * b;
    return `rgb(${clamp(255 - hr)}, ${clamp(255 - hg)}, ${clamp(255 - hb)})`;
  }

  const FRAME_DARK = 0.1; // fond du body en dessous : on le garde sombre

  // Couleurs d'origine du body (avant notre correction), pour la détection.
  let frame = null;

  function updateFrame() {
    let el = document.getElementById('nc-dark-frame');
    if (!el) {
      el = document.createElement('style');
      el.id = 'nc-dark-frame';
      (document.head || document.documentElement).appendChild(el);
    }
    // Mesure sans notre correction (désactiver une feuille ne touche pas
    // aux attributs : pas de réveil des observateurs).
    el.disabled = true;
    const cs = getComputedStyle(document.body);
    const bg = parseColor(cs.backgroundColor);
    const color = parseColor(cs.color);
    el.disabled = false;
    if (!bg || luminance(bg) >= FRAME_DARK) {
      frame = null;
      el.textContent = '';
      return;
    }
    const keepText = color && luminance(color) > LIGHT_THRESHOLD;
    frame = { bg, color: keepText ? color : null, shown: keepText ? compensate(color) : null };
    el.textContent = `
    html.${CLASS} body {
      background-color: ${compensate(bg)} !important;
      background-image: none !important;
      ${keepText ? `color: ${frame.shown} !important;` : ''}
    }`;
  }

  // Couleur de texte d'origine, malgré la correction posée sur le body.
  function textColorOf(el) {
    const str = getComputedStyle(el).color;
    if (frame && frame.shown && str.replace(/\s/g, '') === frame.shown.replace(/\s/g, '')) return frame.color;
    return parseColor(str);
  }

  function apply(on) {
    if (on) injectStyle();
    if (on && document.body) updateFrame();
    const root = document.documentElement;
    const was = root.classList.contains(CLASS);
    root.classList.toggle(CLASS, on);
    // Le grand passage n'a lieu qu'une fois par page assombrie, ou quand le
    // corps de page apparaît après une pose anticipée (décision mémorisée) ;
    // ensuite, chargements d'images et ajouts au document prennent le relais.
    if (on && document.body && (!was || !addObs)) classifyAll();
    watchAdditions(on);
  }

  // --- Mémoire par site ------------------------------------------------------
  // On retient la décision dans le stockage du site : à la visite suivante,
  // le thème est posé dès le début du chargement, sans flash blanc.

  function readCache() {
    try { return localStorage.getItem(CACHE_KEY); } catch (e) { return null; }
  }

  function writeCache(isLight) {
    try { localStorage.setItem(CACHE_KEY, isLight ? 'light' : 'dark'); } catch (e) { /* navigation privée */ }
  }

  // --- Détection -------------------------------------------------------------

  // Seuls les fonds quasi opaques comptent : un voile semi-transparent
  // (fond de bandeau cookies, ombre) ne dit rien de la couleur de la page.
  function parseColor(str) {
    const m = str && str.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return a < 0.9 ? null : { r, g, b };
  }

  function luminance({ r, g, b }) {
    const lin = (c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  // Premier fond opaque en remontant depuis un élément. Le fond blanc que le
  // thème pose sur <html> est ignoré : pas besoin de retirer le thème pour
  // mesurer, ce qui forcerait deux recalculs complets des styles de la page.
  function backgroundOf(el) {
    const root = document.documentElement;
    for (; el && el.nodeType === 1; el = el.parentElement) {
      if (el === root && root.classList.contains(CLASS)) break;
      if (el === document.body && frame && root.classList.contains(CLASS)) return frame.bg;
      const c = parseColor(getComputedStyle(el).backgroundColor);
      if (c) return c;
    }
    return null;
  }

  // Fond de la page sans aucun fond déclaré : blanc, sauf si le site
  // se déclare compatible sombre (le navigateur peint alors en noir).
  function canvasColor() {
    const meta = document.querySelector('meta[name="color-scheme"]');
    const scheme = (getComputedStyle(document.documentElement).colorScheme || '') + ' ' +
      (meta ? meta.content : '');
    return scheme.includes('dark') && systemDark.matches
      ? { r: 0, g: 0, b: 0 }
      : { r: 255, g: 255, b: 255 };
  }

  const SKIP_TAGS = /^(IMG|PICTURE|VIDEO|CANVAS|IFRAME|EMBED|OBJECT|SVG)$/i;

  // Élément de contenu sous un point : on écarte les médias et tout ce qui
  // est fixe ou collant (bandeaux cookies, barres, fenêtres surgissantes).
  function contentAt(x, y) {
    for (const el of document.elementsFromPoint(x, y)) {
      if (SKIP_TAGS.test(el.tagName)) continue;
      let floating = false;
      for (let p = el; p && p !== document.body; p = p.parentElement) {
        const pos = getComputedStyle(p).position;
        if (pos === 'fixed' || pos === 'sticky') { floating = true; break; }
      }
      if (!floating) return el;
    }
    return null;
  }

  // Points de mesure répartis sur l'écran (grille 3 × 3 sans les bords).
  const SAMPLES = [0.2, 0.5, 0.8].flatMap((fx) => [0.25, 0.5, 0.75].map((fy) => [fx, fy]));

  // Le site déclare-t-il lui-même un thème sombre actif ?
  // (classe « dark », data-theme="dark", color-scheme: dark…)
  const DARK_CLASSES = /^(dark|dark-mode|darkmode|dark-theme|theme-dark|is-dark|night|night-mode)$/i;
  const THEME_ATTRS = ['data-theme', 'data-mode', 'data-color-mode', 'data-color-scheme', 'data-bs-theme', 'theme'];

  function declaresDark(el) {
    if (!el) return false;
    if ([...el.classList].some((c) => c !== CLASS && DARK_CLASSES.test(c))) return true;
    if (THEME_ATTRS.some((a) => /dark|night/i.test(el.getAttribute(a) || ''))) return true;
    return getComputedStyle(el).colorScheme.trim() === 'dark';
  }

  // Couleur du texte sur toute la page, pondérée par sa longueur : un site
  // clair écrit surtout en foncé, un site sombre surtout en clair. Contrairement
  // à la mesure à l'écran, un grand bandeau sombre en haut de page (fiche de
  // série, d'article) ne pèse pas plus que la quantité de texte qu'il contient.
  // Renvoie true (clair), false (sombre) ou null (pas assez net).
  const TEXT_LIGHT = 0.3; // #999 et au-dessus : texte clair
  function textVote() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let dark = 0, light = 0, seen = 0;
    for (let t; (t = walker.nextNode()) && seen < 400;) {
      const len = t.data.trim().length;
      if (len < 20) continue;
      const el = t.parentElement;
      if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA)$/.test(el.tagName)) continue;
      if (el.checkVisibility && !el.checkVisibility()) continue;
      const c = textColorOf(el);
      if (!c) continue;
      seen++;
      if (luminance(c) > TEXT_LIGHT) light += len; else dark += len;
    }
    const total = dark + light;
    if (total < 500) return null;
    if (dark / total >= 0.7) return true;
    if (light / total >= 0.7) return false;
    return null;
  }

  // Fond de page réellement visible sous un point : premier fond opaque, en
  // remontant, porté par une surface de page, c'est-à-dire un élément qui
  // couvre toute la largeur et au moins la hauteur de l'écran (ou le body).
  // Les cartes et encarts ne comptent pas, même pleine largeur sur mobile.
  // Darty : body noir visible autour des blocs blancs. SensCritique : body
  // noir aussi, mais recouvert d'un conteneur clair qui fait toute la page.
  const FULL_WIDTH = 0.95;
  const EDGE_SAMPLES = [0.02, 0.5, 0.98].flatMap((fx) => [0.3, 0.6, 0.9].map((fy) => [fx, fy]));

  function pageBackgroundAt(x, y) {
    const root = document.documentElement;
    for (let el = contentAt(x, y) || document.body; el && el.nodeType === 1; el = el.parentElement) {
      if (el === root && root.classList.contains(CLASS)) break;
      const c = el === document.body && frame && root.classList.contains(CLASS)
        ? frame.bg : parseColor(getComputedStyle(el).backgroundColor);
      if (!c) continue;
      if (el === document.body) return c;
      const r = el.getBoundingClientRect();
      if (r.width >= innerWidth * FULL_WIDTH && r.height >= innerHeight) return c;
    }
    return null;
  }

  // Le site a choisi un fond de page très sombre, même s'il pose dessus des
  // blocs blancs pleins de texte : c'est un site sombre, on n'y touche pas.
  function darkPageBackground() {
    let dark = 0;
    for (const [fx, fy] of EDGE_SAMPLES) {
      const c = pageBackgroundAt(innerWidth * fx, innerHeight * fy);
      if (c && luminance(c) < FRAME_DARK) dark++;
    }
    return dark > EDGE_SAMPLES.length / 2;
  }

  function pageIsLight() {
    if (!document.body) return null;
    if (declaresDark(document.documentElement) || declaresDark(document.body)) return false;
    if (darkPageBackground()) return false;
    const byText = textVote();
    if (byText !== null) return byText;

    // Texte trop rare ou mélangé : vote à la majorité sur l'écran. Une carte
    // blanche sur un site sombre (photo produit, encart) ne fait pas basculer
    // toute la page.
    // Un texte clair vaut vote sombre, quel que soit le fond mesuré :
    // personne n'écrit en blanc sur blanc, et le fond peut être mal lu
    // (porté par un conteneur, une image, ou non déclaré).
    const fallback = backgroundOf(document.body) || canvasColor();
    let light = 0;
    for (const [fx, fy] of SAMPLES) {
      const el = contentAt(innerWidth * fx, innerHeight * fy) || document.body;
      const text = textColorOf(el);
      if (text && luminance(text) > LIGHT_THRESHOLD) continue;
      const color = backgroundOf(el) || fallback;
      if (luminance(color) > LIGHT_THRESHOLD) light++;
    }

    return light > SAMPLES.length / 2;
  }

  // --- Décision --------------------------------------------------------------

  function wanted() {
    return !FOLLOW_SYSTEM || systemDark.matches;
  }

  // Feuilles de style du site encore en route : la page s'affiche avec les
  // couleurs par défaut (blanc), la mesurer maintenant provoquerait une
  // inversion suivie d'une correction, c'est-à-dire un flash.
  function stylesReady() {
    for (const link of document.querySelectorAll('link[rel~="stylesheet"]')) {
      if (link.disabled || link.sheet) continue;
      if (link.media && !matchMedia(link.media).matches) continue;
      return false;
    }
    return true;
  }

  function evaluate() {
    if (!wanted()) {
      apply(false);
      return;
    }
    // On reviendra à l'événement load, qui attend toutes les feuilles.
    if (document.readyState !== 'complete' && !stylesReady()) return;
    const isLight = pageIsLight();
    if (isLight === null) return;
    writeCache(isLight);
    apply(isLight);
  }

  // 1. Tout début du chargement : décision mémorisée, sans attendre.
  //    <html> peut ne pas exister encore : on guette son apparition, une fois.
  if (wanted() && readCache() === 'light') {
    if (document.documentElement) {
      apply(true);
    } else {
      const obs = new MutationObserver(() => {
        if (!document.documentElement) return;
        obs.disconnect();
        if (!document.documentElement.classList.contains(CLASS)) apply(true);
      });
      obs.observe(document, { childList: true });
    }
  }

  // Regroupe les demandes rapprochées en un seul calcul.
  let pending = 0;
  function schedule(delay = 150) {
    clearTimeout(pending);
    pending = setTimeout(evaluate, delay);
  }

  // 2. Vérification quand la page est construite, puis complètement chargée
  //    (certaines feuilles de style arrivent tard). Un seul calcul à chaque fois.
  document.addEventListener('DOMContentLoaded', () => {
    evaluate();
    watchThemeSwitch();
  }, { once: true });
  addEventListener('load', evaluate, { once: true });
  addEventListener('pageshow', (e) => { if (e.persisted) evaluate(); });

  // 3. Bascule du mode sombre de l'iPhone pendant la lecture.
  systemDark.addEventListener('change', evaluate);

  // 4. Le site applique son propre thème après coup (certains posent une classe
  //    sur <html> ou <body>) : on ne surveille que leurs attributs class,
  //    style et data-*, pas le reste de la page.
  function themeSignature() {
    const strip = (el) => el ? [...el.attributes]
      .filter((a) => a.name === 'style' || a.name === 'class' || a.name.startsWith('data-'))
      .map((a) => a.name + '=' + (a.name === 'class' ? a.value.replace(CLASS, '').trim() : a.value))
      .join(';') : '';
    return strip(document.documentElement) + '|' + strip(document.body);
  }

  function watchThemeSwitch() {
    let last = themeSignature();
    const obs = new MutationObserver(() => {
      const now = themeSignature();
      if (now === last) return; // seulement notre propre classe
      last = now;
      schedule();
    });
    obs.observe(document.documentElement, { attributes: true });
    if (document.body) obs.observe(document.body, { attributes: true });
  }

  // 5. Navigation sans rechargement (sites en une seule page) : le titre
  //    change à chaque page. Le script tourne isolé de la page, il ne peut
  //    pas intercepter history.pushState, mais il voit le DOM.
  addEventListener('popstate', () => schedule(400));
  addEventListener('DOMContentLoaded', () => {
    const title = document.querySelector('title');
    if (title) new MutationObserver(() => schedule(400))
      .observe(title, { childList: true, characterData: true, subtree: true });
  }, { once: true });
})();
