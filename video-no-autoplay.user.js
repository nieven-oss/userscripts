// ==UserScript==
// @name             Videos: no autoplay, no floating player
// @name:fr          Vidéos : pas d'autoplay, pas de lecteur flottant
// @description      Blocks video autoplay (including players in iframes and shadow DOM), stops videos from downloading until you start them, and keeps players from floating over the page while scrolling.
// @description:fr   Bloque la lecture automatique des vidéos (y compris lecteurs en iframe et en shadow DOM), coupe leur téléchargement tant qu'elles ne sont pas lancées, et empêche les lecteurs de rester en superposition au scroll.
// @namespace        https://gitlab.com/nieven-oss/userscripts
// @author           Nieven
// @version          6
// @license          AGPL-3.0-or-later
// @homepageURL      https://gitlab.com/nieven-oss/userscripts
// @supportURL       https://gitlab.com/nieven-oss/userscripts/-/issues
// @contributionURL  https://github.com/sponsors/nieven-dev
// @updateURL        https://gitlab.com/nieven-oss/userscripts/-/raw/main/video-no-autoplay.user.js
// @downloadURL      https://gitlab.com/nieven-oss/userscripts/-/raw/main/video-no-autoplay.user.js
// @match            *://*/*
// @exclude-match    *://*.youtube.com/*
// @exclude-match    *://*.youtube-nocookie.com/*
// @run-at           document-start
// @grant            none
// ==/UserScript==

(function () {
  'use strict';

  // true : affiche un panneau de diagnostic en bas de l'écran (ce que le script voit et fait)
  const DEBUG = false;

  // YouTube est volontairement laissé de côté : la vidéo y est le contenu même
  // de la page. Les pages YouTube sont exclues dans l'en-tête (le script n'y est
  // pas chargé) ; ici on s'arrête aussi dans les iframes YouTube et dans celles
  // ouvertes depuis une page YouTube. Une vidéo YouTube intégrée dans un autre
  // site reste gérée : elle reçoit la façade « ▶ Lire la vidéo » (section 2).
  const ancestors = location.ancestorOrigins ? Array.from(location.ancestorOrigins) : [];
  const onYouTube = [location.origin, ...ancestors]
    .some((o) => /^https?:\/\/([^/]+\.)?youtube(-nocookie)?\.com$/.test(o));
  if (onYouTube) return;

  const isTop = window === window.top;

  const PLAYER_IFRAME = new RegExp([
    'dailymotion\\.com', 'dai\\.ly', 'vimeo\\.com', 'jwplayer', 'jwplatform',
    'brightcove', 'youtube(-nocookie)?\\.com/embed', 'player\\.twitch\\.tv',
    'wistia', 'ultimedia', 'digiteka',
  ].join('|'), 'i');

  // Iframe d'un lecteur connu : elle n'est chargée qu'après ton tap sur la façade
  // (section 2), il n'y a donc rien à y bloquer. On s'arrête avant de poser le
  // moindre écouteur dans ces pages, souvent lourdes.
  if (!isTop && PLAYER_IFRAME.test(location.href)) return;

  // ===========================================================================
  // 0. Diagnostic (DEBUG) — les iframes remontent leurs messages à la page principale
  //    Les appels coûteux sont écrits « if (DEBUG) log(...) » : sans cela, le
  //    texte du message serait construit même diagnostic désactivé.
  // ===========================================================================

  const logLines = [];
  let panel = null;

  function renderLog(line) {
    logLines.push(line);
    if (logLines.length > 18) logLines.shift();
    if (!document.body) return;
    if (!panel) {
      panel = document.createElement('div');
      panel.setAttribute('data-userscript', ''); // ignoré par le script de nettoyage
      panel.style.cssText = 'position:fixed;left:4px;bottom:4px;max-width:92vw;z-index:2147483647;' +
        'background:rgba(0,0,0,.85);color:#7f7;font:11px/1.35 ui-monospace,monospace;padding:6px;' +
        'border-radius:6px;pointer-events:none;white-space:pre-wrap;word-break:break-all';
      document.body.appendChild(panel);
    }
    panel.textContent = logLines.join('\n');
  }

  function log(msg) {
    if (!DEBUG) return;
    const line = (performance.now() / 1000).toFixed(2) + 's ' +
      (isTop ? '' : '[' + location.hostname.split('.')[0] + '] ') + msg;
    if (isTop) renderLog(line);
    else try { window.top.postMessage({ ncLog: line }, '*'); } catch (_) { /* ignoré */ }
  }

  if (DEBUG && isTop) {
    addEventListener('message', (e) => {
      if (e.data && typeof e.data.ncLog === 'string') renderLog(e.data.ncLog);
    });
  }

  function describe(media) {
    const src = media.currentSrc || media.getAttribute('src') ||
      (media.querySelector('source[src]') || {}).src || '';
    const kind = src.startsWith('blob:') ? 'blob (MSE)' : src ? '…' + src.split('?')[0].slice(-40) : 'sans src';
    const shadow = media.getRootNode() instanceof ShadowRoot ? ' [shadow]' : '';
    return media.tagName.toLowerCase() + shadow + ' ' + kind;
  }

  // ===========================================================================
  // 1. Autoplay
  //    - lecture autorisée seulement juste après un tap / une touche
  //    - attribut autoplay retiré dès l'insertion : rien n'est téléchargé
  //    - vidéo bloquée = déchargée : plus aucun téléchargement en arrière-plan
  //    - preload="none" dès qu'une vidéo est repérée
  //    Les lecteurs connus en iframe sont remplacés par une façade (section 2).
  // ===========================================================================

  const GESTURE_WINDOW_MS = 3000; // délai toléré entre le tap et le démarrage (pub, chargement…)
  // Tap sur l'aperçu d'un lecteur pas encore chargé : l'intention de lecture reste
  // valable plus longtemps, le temps que le lecteur arrive (parfois plusieurs secondes en 4G)
  const INTENT_WINDOW_MS = 10000;
  // iframes susceptibles de contenir un lecteur (les iframes de pub ne reçoivent pas les taps)
  const PLAYER_HINT = /player|video|embed|dailymotion|vimeo|jwp|brightcove|youtu|wistia/i;
  const TAP_TOLERANCE_PX = 10;    // au-delà, c'est un scroll, pas un tap
  const UNLOADED = 'ncUnloaded';  // → attribut data-nc-unloaded

  let lastGesture = 0;
  let relayedIntent = 0; // tap dans la page, relayé à ce lecteur en iframe

  // Branché par la section 3 (page principale) : suit chaque lecteur dès qu'il est repéré
  let onPlayerFound = null;

  const allowed = new WeakSet();  // lancé volontairement une fois : reste autorisé
  const guarded = new WeakSet();  // écouteur déjà posé
  // Médias en attente d'un tap : source retirée, ou autoplay neutralisé
  const dormant = new Set();

  function rest(media) {
    dormant.add(media);
    // Sites en une seule page : on oublie les médias retirés du document
    if (dormant.size > 40) dormant.forEach((m) => { if (!m.isConnected) dormant.delete(m); });
  }

  // Retire la source pour stopper le téléchargement ; mémorisée pour la remettre au tap.
  // Les sources blob: (Media Source Extensions) ne se rechargent pas une fois
  // détachées : pour celles-là, on se contente de la pause.
  function unload(media) {
    rest(media);
    const src = media.getAttribute('src');
    if (src && src.startsWith('blob:')) {
      if (DEBUG) log('pause seule (blob) : ' + describe(media));
      return;
    }
    const sources = Array.from(media.querySelectorAll('source[src]'));
    if (!src && !sources.length) return;

    if (src) {
      media.dataset.ncSrc = src;
      media.removeAttribute('src');
    }
    sources.forEach((s) => {
      s.dataset.ncSrc = s.getAttribute('src');
      s.removeAttribute('src');
    });
    media.dataset[UNLOADED] = '';
    media.load(); // interrompt le téléchargement en cours
  }

  function reload(media) {
    if (!(UNLOADED in media.dataset)) return;
    delete media.dataset[UNLOADED];
    if (media.dataset.ncSrc) {
      media.setAttribute('src', media.dataset.ncSrc);
      delete media.dataset.ncSrc;
    }
    media.querySelectorAll('source').forEach((s) => {
      if (s.dataset.ncSrc) {
        s.setAttribute('src', s.dataset.ncSrc);
        delete s.dataset.ncSrc;
      }
    });
    media.load();
  }

  // Geste récent de l'utilisateur. Deux sources, car les taps ne remontent pas
  // toujours sous forme d'événements pointer (sur certains sites, la plupart étaient invisibles) :
  // - nos propres détecteurs (pointer, touch, click, clavier) ;
  // - l'activation utilisateur de Safari (navigator.userActivation, iOS 16.4+),
  //   qui voit tous les gestes réels, quel que soit l'élément touché.
  function recentGesture() {
    const now = Date.now();
    if (now - lastGesture < GESTURE_WINDOW_MS) return true;
    if (now - relayedIntent < INTENT_WINDOW_MS) return true;
    const ua = navigator.userActivation;
    return !!(ua && ua.isActive);
  }

  // Minuscule vidéo en data: URI : sonde avec laquelle certains lecteurs testent si
  // l'autoplay est permis. La bloquer dérègle leur logique ; elle ne coûte rien.
  function isProbe(media) {
    return (media.currentSrc || media.getAttribute('src') || '').startsWith('data:');
  }

  // Avec l'attribut autoplay, Safari télécharge la vidéo dès son insertion,
  // quel que soit preload, puis la lance. Retirer l'attribut à ce moment-là
  // évite ce téléchargement, au lieu de le couper après coup.
  function holdAutoplay(media) {
    if (!media.autoplay || !media.paused || allowed.has(media) || isProbe(media) || recentGesture()) return;
    media.autoplay = false;
    rest(media);
    if (DEBUG) log('autoplay retiré : ' + describe(media));
  }

  function onPlay(media) {
    if (allowed.has(media)) return;
    // La sonde passe, sans autoriser l'élément pour la suite : certains
    // lecteurs (Viously) réutilisent la même balise pour la vraie vidéo.
    if (isProbe(media)) {
      log('sonde autoplay laissée passer');
      return;
    }
    if (recentGesture()) {
      allowed.add(media);
      dormant.delete(media);
      if (DEBUG) log('autorisé : ' + describe(media));
      if (UNLOADED in media.dataset) {
        reload(media);
        media.play().catch(() => {});
      }
      return;
    }
    media.pause();
    if (DEBUG) log('bloqué : ' + describe(media));
    unload(media);
  }

  // Écouteur posé directement sur le média : l'événement "play" ne traverse pas
  // les shadow DOM, un écouteur global ne suffit donc pas
  function guard(media) {
    if (onPlayerFound && media.tagName === 'VIDEO') onPlayerFound(frameOf(media) || media);
    if (guarded.has(media)) return;
    guarded.add(media);
    if (!allowed.has(media)) media.preload = 'none';
    afterHello(() => holdAutoplay(media));
    media.addEventListener('play', () => onPlay(media));
    if (DEBUG) {
      ['play', 'playing', 'pause', 'emptied', 'loadstart', 'error'].forEach((ev) =>
        media.addEventListener(ev, () => {
          const ua = navigator.userActivation;
          log('  ev ' + ev + (media.paused ? ' (paused)' : '') +
              (ev === 'pause' ? ' ' + describe(media) : '') +
              (ev === 'play' && ua ? ' activation=' + ua.isActive : ''));
        }));
    }
    if (!media.paused) onPlay(media); // déjà lancé avant qu'on le repère
  }

  // Délai laissé au lecteur du site pour réagir lui-même au tap. Doit rester
  // sous 1 s : au-delà, Safari ne considère plus le play() comme suite au geste.
  const RESUME_DELAY_MS = 300;

  // Tap sur un média en attente : on remet sa source, puis on lance la lecture
  // nous-mêmes si le lecteur du site ne l'a pas fait (il ignore souvent ce premier
  // tap, car il a vu la vidéo se vider juste avant). S'il l'a lancée, on ne touche
  // à rien. Vérifié en pratique : la vidéo démarre en un seul tap.
  function wakeTappedMedia(x, y) {
    dormant.forEach((m) => {
      if (!m.isConnected) {
        dormant.delete(m);
        return;
      }
      const r = rectInPage(m);
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return;
      dormant.delete(m);
      allowed.add(m);
      reload(m);
      if (DEBUG) log('réveillé au tap : ' + describe(m));
      setTimeout(() => {
        if (!m.paused) return;
        log('relance auto à +' + RESUME_DELAY_MS + ' ms');
        m.play().catch((err) => log('relance refusée : ' + err.name));
      }, RESUME_DELAY_MS);
    });
  }

  let lastTapAt = 0;

  function tap(x, y, source) {
    const now = Date.now();
    lastGesture = now;
    if (now - lastTapAt < 400) return; // même tap vu par plusieurs détecteurs
    lastTapAt = now;
    if (DEBUG) log('TAP (' + source + ') ' + Math.round(x) + ',' + Math.round(y));
    if (isTop) forwardGesture(x, y);
    wakeTappedMedia(x, y);
    if (pendingHosts.size) kickPending(); // un tap fait souvent apparaître un lecteur
  }

  function isTap(start, x, y) {
    return start && Math.hypot(x - start.x, y - start.y) < TAP_TOLERANCE_PX;
  }

  // Seuls les gestes réels comptent (isTrusted) : un site qui simule un clic
  // par script n'obtient pas le droit de lancer une vidéo.
  // win : la page, ou une iframe vide dont le site remplit le contenu (section
  // « Iframes vides ») ; frame : cette iframe, pour ramener les coordonnées
  // du tap dans le repère de la page.
  function listenGestures(win, frame) {
    const toPage = (x, y) => {
      if (!frame) return [x, y];
      const r = frame.getBoundingClientRect();
      return [x + r.left, y + r.top];
    };
    const onTap = (x, y, source) => tap(...toPage(x, y), source);

    let pointerStart = null;
    win.addEventListener('pointerdown', (e) => {
      if (e.isTrusted) pointerStart = { x: e.clientX, y: e.clientY };
    }, true);

    win.addEventListener('pointerup', (e) => {
      if (e.isTrusted && isTap(pointerStart, e.clientX, e.clientY)) onTap(e.clientX, e.clientY, 'pointer');
      pointerStart = null;
    }, true);

    // iOS peut annuler les événements pointer (lecteur qui gère le toucher) : les
    // événements touch et click servent de relais
    let touchStart = null;
    win.addEventListener('touchstart', (e) => {
      const t = e.isTrusted && e.changedTouches[0];
      touchStart = t ? { x: t.clientX, y: t.clientY } : null;
    }, { capture: true, passive: true });

    win.addEventListener('touchend', (e) => {
      const t = e.isTrusted && e.changedTouches[0];
      if (t && isTap(touchStart, t.clientX, t.clientY)) onTap(t.clientX, t.clientY, 'touch');
      touchStart = null;
    }, { capture: true, passive: true });

    win.addEventListener('click', (e) => { if (e.isTrusted) onTap(e.clientX, e.clientY, 'click'); }, true);

    win.addEventListener('keydown', (e) => { if (e.isTrusted) lastGesture = Date.now(); }, true);
  }

  listenGestures(window, null);

  if (DEBUG) {
    addEventListener('pointercancel', () => log('pointercancel'), true);
    addEventListener('touchcancel', () => log('touchcancel'), true);
  }

  // --- Geste relayé de la page vers le lecteur en iframe ---------------------
  // Un tap dans la page (ex. sur une image d'aperçu qui charge alors le
  // lecteur en iframe) n'est pas visible depuis l'iframe : sans relais, le
  // démarrage demandé par ce tap était pris pour un autoplay et bloqué.
  // Seules les iframes situées sous le tap (à une marge près) reçoivent le geste.
  // La page répond toujours au « bonjour » d'une iframe (-1 : pas de geste) :
  // l'iframe sait ainsi tout de suite si elle peut retirer l'autoplay.
  const FORWARD_MARGIN_PX = 40;
  const HELLO_TIMEOUT_MS = 500;
  let lastTopTap = null; // { t, x, y }

  let helloDone = isTop;
  const waitingHello = [];

  function afterHello(fn) {
    if (helloDone) fn();
    else waitingHello.push(fn);
  }

  function endHello() {
    if (helloDone) return;
    helloDone = true;
    waitingHello.splice(0).forEach((fn) => fn());
  }

  function frameNear(iframe, x, y) {
    const r = iframe.getBoundingClientRect();
    if (!r.width || !r.height) return true; // pas encore mise en page
    const M = FORWARD_MARGIN_PX;
    return x >= r.left - M && x <= r.right + M && y >= r.top - M && y <= r.bottom + M;
  }

  function sendGesture(win, age) {
    try { win.postMessage({ ncGesture: age }, '*'); } catch (_) { /* ignoré */ }
  }

  function forwardGesture(x, y) {
    lastTopTap = { t: Date.now(), x, y };
    document.querySelectorAll('iframe').forEach((f) => {
      if (f.contentWindow && PLAYER_HINT.test(f.src || '') && frameNear(f, x, y)) {
        sendGesture(f.contentWindow, 0);
      }
    });
  }

  if (isTop) {
    addEventListener('message', (e) => {
      if (!e.data || e.data.ncHello !== true || !e.source) return;
      let age = -1;
      if (lastTopTap && Date.now() - lastTopTap.t < INTENT_WINDOW_MS) {
        const iframe = Array.from(document.querySelectorAll('iframe'))
          .find((f) => f.contentWindow === e.source);
        if (iframe && PLAYER_HINT.test(iframe.src || '') && frameNear(iframe, lastTopTap.x, lastTopTap.y)) {
          age = Date.now() - lastTopTap.t;
        }
      }
      sendGesture(e.source, age);
    });
  } else {
    addEventListener('message', (e) => {
      if (e.source !== window.top || !e.data || typeof e.data.ncGesture !== 'number') return;
      if (e.data.ncGesture >= 0) {
        relayedIntent = Math.max(relayedIntent, Date.now() - e.data.ncGesture);
        log('geste relayé depuis la page');
      }
      endHello();
    });
    try { window.top.postMessage({ ncHello: true }, '*'); } catch (_) { /* ignoré */ }
    setTimeout(endHello, HELLO_TIMEOUT_MS); // page principale muette
  }

  // Filet de sécurité pour les médias hors shadow DOM repérés trop tard
  document.addEventListener('play', (e) => {
    const m = e.target;
    // déjà surveillé par son propre écouteur : évite un double traitement
    if (m instanceof HTMLMediaElement && !guarded.has(m)) onPlay(m);
  }, true);

  // ===========================================================================
  // 2. Lecteurs en iframe (Dailymotion, Vimeo…) : on ne peut pas les mettre en
  //    pause depuis la page, donc on ne les charge pas. Une façade "▶ Lire la
  //    vidéo" prend leur place (même taille) ; le vrai lecteur se charge au tap.
  //    Le libellé suit la langue du navigateur : français, sinon anglais.
  // ===========================================================================

  const FACADE_FR = /^fr\b/i.test(navigator.language || '');
  const FACADE_LABEL = FACADE_FR ? '▶ Lire la vidéo' : '▶ Play video';

  const FACADE_HTML = `<!doctype html><html lang="${FACADE_FR ? 'fr' : 'en'}"><style>
    html, body { margin: 0; height: 100%; }
    body { background: #000; color: #fff; cursor: pointer;
           display: flex; align-items: center; justify-content: center;
           font: 600 16px -apple-system, system-ui, sans-serif; }
    span { padding: 10px 18px; border: 2px solid #fff; border-radius: 999px; }
  </style><span>${FACADE_LABEL}</span>`;

  const handled = new WeakSet();

  function applyFacade(iframe) {
    if (handled.has(iframe) || !PLAYER_IFRAME.test(iframe.src || '')) return;
    handled.add(iframe);
    if (DEBUG) log('façade : ' + new URL(iframe.src, location.href).hostname);

    // srcdoc prend le pas sur src : le lecteur n'est pas chargé, la mise en page est intacte
    iframe.srcdoc = FACADE_HTML;

    iframe.addEventListener('load', function onLoad() {
      let doc;
      try { doc = iframe.contentDocument; } catch (_) { return; }
      if (!doc) return;
      doc.addEventListener('click', () => {
        iframe.removeEventListener('load', onLoad);
        const src = iframe.src;
        iframe.removeAttribute('srcdoc');
        iframe.src = src; // charge le vrai lecteur, qui démarre sur ton geste
      }, { once: true });
    });
  }

  // Les lecteurs reçoivent parfois leur src après coup : chaque iframe est
  // observée individuellement, plutôt que tous les attributs src de la page
  // (images paresseuses, carrousels : des centaines de changements au scroll).
  const framesSeen = new WeakSet();
  const srcObserver = new MutationObserver((records) => {
    for (const r of records) onFrame(r.target);
  });

  function onFrame(iframe) {
    if (!framesSeen.has(iframe)) {
      framesSeen.add(iframe);
      srcObserver.observe(iframe, { attributes: true, attributeFilter: ['src'] });
      iframe.addEventListener('load', () => watchBlankFrame(iframe));
    }
    watchBlankFrame(iframe);
    applyFacade(iframe);
    if (onPlayerFound) onPlayerFound(iframe);
  }

  // ===========================================================================
  // Iframes vides (about:blank, sans adresse) : les gestionnaires de userscripts
  // n'y injectent pas le script. Certains lecteurs (Viously, sur Marmiton) en
  // créent une et y construisent eux-mêmes, depuis la page, le lecteur et sa
  // vidéo : sans surveillance, celle-ci démarrait seule et flottait. Leur
  // document appartient à la page : on l'observe comme un shadow DOM, et on y
  // écoute les taps. Les iframes chargées depuis une vraie adresse ont leur
  // propre exemplaire du script, on n'y touche pas.
  // ===========================================================================

  const blankFrames = new WeakSet();

  function isBlankFrame(iframe) {
    const src = iframe.getAttribute('src');
    return !src || src.startsWith('about:');
  }

  function watchBlankFrame(iframe) {
    if (!isBlankFrame(iframe)) return;
    let doc;
    try { doc = iframe.contentDocument; } catch (_) { return; }
    if (!doc) return;
    blankFrames.add(iframe);
    if (roots.has(doc)) return;
    if (DEBUG) log('iframe vide surveillée');
    watchRoot(doc);
    listenGestures(doc.defaultView, iframe);
  }

  // Iframe vide de la page qui contient ce nœud (null s'il est dans la page)
  function frameOf(node) {
    let frame = null;
    for (let w = node.ownerDocument.defaultView; w && w !== window; w = w.parent) {
      frame = w.frameElement;
      if (!frame) return null;
    }
    return frame;
  }

  // Position d'un élément dans le repère de la page, même dans une iframe vide
  function rectInPage(el) {
    const r = el.getBoundingClientRect();
    let left = r.left, top = r.top;
    for (let w = el.ownerDocument.defaultView; w && w !== window && w.frameElement; w = w.parent) {
      const f = w.frameElement.getBoundingClientRect();
      left += f.left;
      top += f.top;
    }
    return { left, top, right: left + r.width, bottom: top + r.height };
  }

  // ===========================================================================
  // Repérage des médias et iframes, y compris dans les shadow DOM ouverts
  // (lecteurs en web components). Pas de balayage périodique de la page :
  // - chaque élément ajouté est examiné une fois, à son insertion ;
  // - chaque shadow DOM trouvé est observé à son tour, comme le document ;
  // - un composant pas encore défini (son shadow DOM n'existe pas encore) est
  //   mis en attente et revérifié quelques fois, puis au tap et au scroll.
  // ===========================================================================

  const roots = new WeakSet();
  const pendingHosts = new Set();
  const PENDING_DELAYS = [1000, 3000, 8000];
  let pendingStep = 0;
  let pendingTimer = 0;

  const domObserver = new MutationObserver((records) => {
    for (const r of records) {
      for (const n of r.addedNodes) if (n.nodeType === 1) scanTree(n);
    }
  });

  function watchRoot(root) {
    if (roots.has(root)) return;
    roots.add(root);
    domObserver.observe(root, { childList: true, subtree: true });
    scanTree(root);
  }

  function scanElement(el) {
    const tag = el.tagName;
    if (tag === 'IFRAME') onFrame(el);
    else if (tag === 'VIDEO' || tag === 'AUDIO') guard(el);
    if (el.shadowRoot) watchRoot(el.shadowRoot);
    else if (tag.includes('-') && !pendingHosts.has(el) && !el.matches(':defined')) {
      pendingHosts.add(el);
      kickPending();
    }
  }

  // Pendant le chargement, le navigateur insère les éléments un par un, sans
  // enfants : le parcours des descendants ne sert qu'aux blocs insérés d'un coup.
  function scanTree(node) {
    if (node.nodeType === 1) scanElement(node);
    if (!node.firstElementChild) return;
    const all = node.getElementsByTagName ? node.getElementsByTagName('*') : node.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) scanElement(all[i]);
  }

  function recheckPending() {
    pendingHosts.forEach((el) => {
      if (el.shadowRoot) {
        pendingHosts.delete(el);
        watchRoot(el.shadowRoot);
      } else if (!el.isConnected || el.matches(':defined')) {
        pendingHosts.delete(el); // défini sans shadow DOM, ou retiré de la page
      }
    });
  }

  function runPending() {
    pendingTimer = 0;
    recheckPending();
    if (pendingHosts.size && ++pendingStep < PENDING_DELAYS.length) {
      pendingTimer = setTimeout(runPending, PENDING_DELAYS[pendingStep]);
    }
  }

  function kickPending() {
    pendingStep = 0;
    if (!pendingTimer) pendingTimer = setTimeout(runPending, PENDING_DELAYS[0]);
  }

  addEventListener('load', () => { if (pendingHosts.size) kickPending(); }, { once: true });
  // Composants chargés à l'arrivée dans l'écran : rien à faire si aucun n'attend
  addEventListener('scroll', () => { if (pendingHosts.size) kickPending(); },
    { passive: true, capture: true });

  // ===========================================================================
  // 3. Lecteurs flottants (page principale uniquement)
  //    - sticky : on le décolle, il reste à sa place dans la page
  //    - fixed  : on le masque (et on met en pause) tant que le site le fait flotter
  //    Chaque lecteur repéré est suivi par deux observateurs passifs, sans
  //    écouteur de scroll ni calcul de style pendant le défilement :
  //    - ses ancêtres (classe, position en ligne) : le site le fait flotter ;
  //    - sa visibilité à l'écran : un lecteur sorti de l'écran qui y revient
  //      d'un coup vient de passer en superposition (feuille de style seule).
  // ===========================================================================

  if (isTop) {
    const NO_STICK = 'data-nostick';
    const NO_FLOAT = 'data-nofloat';
    const MAX_DEPTH = 10;
    const MAX_FLOAT_HEIGHT_RATIO = 0.6; // au-delà : plein écran / lightbox ouverte exprès
    const VIDEO_IFRAME = /youtu|dailymotion|vimeo|jwplayer|jwplatform|brightcove|player|embed|video/i;

    const floaters = new Set();
    const players = new Set();
    let style = null;

    const injectStyle = () => {
      if (style && style.isConnected) return;
      style = document.createElement('style');
      style.textContent = `
        [${NO_STICK}] { position: relative !important; top: auto !important; bottom: auto !important; }
        [${NO_FLOAT}] { display: none !important; }`;
      (document.head || document.documentElement).appendChild(style);
    };

    const parentOf = (n) => {
      if (n.parentElement) return n.parentElement;
      const root = n.getRootNode();
      return root instanceof ShadowRoot ? root.host : null; // on remonte à travers le shadow DOM
    };

    const floatingAncestor = (el) => {
      for (let n = el, depth = 0; n && depth < MAX_DEPTH; n = parentOf(n), depth++) {
        if (n === document.body || n === document.documentElement) return null;
        const pos = getComputedStyle(n).position;
        if (pos === 'fixed' || pos === 'sticky') return n;
      }
      return null;
    };

    const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

    // Médias d'un conteneur, shadow DOM compris (seulement au moment de le masquer)
    const deepMedia = (root, out = []) => {
      root.querySelectorAll('video, audio').forEach((m) => out.push(m));
      root.querySelectorAll('*').forEach((el) => {
        if (el.shadowRoot) deepMedia(el.shadowRoot, out);
        if (el.tagName === 'IFRAME' && blankFrames.has(el) && el.contentDocument) deepMedia(el.contentDocument, out);
      });
      return out;
    };

    const evaluate = (host) => {
      if (!host.isConnected) {
        floaters.delete(host);
        return;
      }
      if (host.hasAttribute(NO_STICK)) return;

      const pos = getComputedStyle(host).position;
      if (pos === 'sticky') {
        host.setAttribute(NO_STICK, '');
        log('décollé (sticky)');
        return;
      }

      const floating = pos === 'fixed' &&
        (host.hasAttribute(NO_FLOAT) ||
         host.getBoundingClientRect().height < innerHeight * MAX_FLOAT_HEIGHT_RATIO);

      if (floating && !host.hasAttribute(NO_FLOAT)) {
        host.setAttribute(NO_FLOAT, '');
        deepMedia(host).forEach((m) => m.pause());
        log('masqué (flottant)');
      } else if (!floating && host.hasAttribute(NO_FLOAT)) {
        host.removeAttribute(NO_FLOAT);
        log('réaffiché');
      }
    };

    const viewport = new IntersectionObserver(() => scheduleCheck(), { threshold: [0, 1] });

    const check = () => {
      if (!players.size && !floaters.size) return;
      if (isFullscreen()) return;
      injectStyle();
      // Juste après un tap, un "fixed" est probablement une lightbox ouverte volontairement
      const afterTap = Date.now() - lastGesture < 1000;

      players.forEach((p) => {
        if (!p.isConnected) {
          players.delete(p);
          viewport.unobserve(p);
          return;
        }
        if (afterTap) return;
        const host = floatingAncestor(p);
        if (host) floaters.add(host);
      });
      floaters.forEach(evaluate);
    };

    // Regroupés en un seul calcul, exécuté avant l'affichage : pas de clignotement
    let queued = false;
    function scheduleCheck() {
      if (queued) return;
      queued = true;
      queueMicrotask(() => { queued = false; check(); });
    }

    // Une animation du site peut réécrire le style en ligne d'un ancêtre à
    // chaque image (transform, opacity) : sans effet sur le flottement, ces
    // changements sont écartés par une simple lecture de texte, sans aucun
    // calcul de style. Seuls comptent une classe qui change, ou une position.
    const POSITION = /(?:^|;)\s*position\s*:\s*([a-z-]+)/i;
    const positionIn = (css) => {
      const m = css && POSITION.exec(css);
      return m ? m[1].toLowerCase() : '';
    };

    const chainObserver = new MutationObserver((records) => {
      for (const r of records) {
        if (r.attributeName === 'class' ||
            positionIn(r.oldValue) !== positionIn(r.target.getAttribute('style'))) {
          scheduleCheck();
          return;
        }
      }
    });
    const CHAIN_OPTIONS = { attributes: true, attributeFilter: ['class', 'style'], attributeOldValue: true };

    // Appelé à chaque insertion d'un lecteur, y compris quand le site le déplace
    // dans un conteneur flottant : on observe alors sa nouvelle chaîne d'ancêtres.
    // observe() sur un nœud déjà observé ne crée pas de doublon.
    const track = (el) => {
      if (el.tagName === 'IFRAME' && !blankFrames.has(el) && !VIDEO_IFRAME.test(el.src || '')) return;
      if (!players.has(el)) {
        players.add(el);
        viewport.observe(el); // premier rappel immédiat : vérification initiale
      }
      for (let n = el; n; n = parentOf(n)) chainObserver.observe(n, CHAIN_OPTIONS);
    };

    onPlayerFound = track;
  }

  // Démarrage, une fois tout branché : le document entier, puis chaque ajout
  watchRoot(document);
})();
