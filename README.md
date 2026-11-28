# Userscripts

Two userscripts for a calmer web: dark pages at night, and videos that only play when you ask them to.

*[Version française](README.fr.md)*

## Generic dark theme

Turns light pages dark when your device is in dark mode, on sites that offer no dark theme of their own.

- Inverts the page colours, then restores photos and videos so they keep their real colours. Logos and icons are inverted with their background, which keeps them readable.
- Sites that are already dark, or that declare their own active dark theme, are left untouched. A site with a dark background and light panels keeps its dark background.
- Remembers its decision for each site, so the next visit is dark from the first frame, with no white flash.
- Content added later (infinite scroll, JavaScript apps) is handled as it appears.

Settings at the top of the file: `EXCLUSIONS` (sites never to darken), `FOLLOW_SYSTEM` (only act when the device is in dark mode), `LIGHT_THRESHOLD` (how light a page must be to be darkened).

**[Install](https://gitlab.com/nieven-oss/userscripts/-/raw/main/dark-theme.user.js)**

## Videos: no autoplay, no floating player

- A video only plays right after you tap or press a key. Autoplaying videos are blocked and unloaded, so nothing downloads in the background.
- Known embedded players (Dailymotion, Vimeo, JW Player, Brightcove, Twitch, YouTube embeds…) are replaced by a "▶ Play video" placeholder of the same size ("▶ Lire la vidéo" in French). The real player loads when you tap it.
- Players that follow you while scrolling stay in place in the page, or are hidden and paused while the site makes them float.
- Also works with players inside iframes and in shadow DOM.
- YouTube itself is left alone: there, the video is the page. YouTube videos embedded in other sites are still handled.

Setting at the top of the file: `DEBUG` (shows a diagnostic panel at the bottom of the screen).

**[Install](https://gitlab.com/nieven-oss/userscripts/-/raw/main/video-no-autoplay.user.js)**

## Installation

- **iPhone / iPad (Safari):** the Userscripts app has no field to paste a URL: scripts are installed from Safari.
  1. Install the free [Userscripts](https://apps.apple.com/app/userscripts/id1463298887) app, then enable its extension in *Settings → Apps → Safari → Extensions*, allowing it on other websites.
  2. Open an **Install** link above in Safari. The script's code is shown as plain text: that's expected.
  3. Tap the **ᴬA** (or puzzle) icon in the address bar, then **Userscripts**. If asked, allow the extension on this site.
  4. Tap **Install**. The extension then checks for updates by itself.
- **Desktop (dark theme):** with [Violentmonkey](https://violentmonkey.github.io/) or [Tampermonkey](https://www.tampermonkey.net/), click the dark theme's **Install** link above.

## Compatibility

| Script | Tested on |
|---|---|
| Generic dark theme | iOS (Safari + Userscripts), desktop Firefox |
| Videos: no autoplay, no floating player | iOS (Safari + Userscripts). Designed for mobile: of little use on desktop. |

Feedback is welcome in the [issues](https://gitlab.com/nieven-oss/userscripts/-/issues).

## Support the project

These scripts are free. If they make your browsing better, you can support their development on [GitHub Sponsors](https://github.com/sponsors/nieven-dev).

## License

[AGPL-3.0-or-later](LICENSE).
