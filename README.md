# Userscripts

Two userscripts for a calmer web: dark pages at night, and videos that only play when you ask them to.

*[Version française](README.fr.md)*

## Generic dark theme

Turns light pages dark when your device is in dark mode, on sites that offer no dark theme of their own.

- Inverts the page colours, then restores photos and videos so they keep their real colours. Logos and icons are inverted with their background, which keeps them readable.
- Sites that are already dark, or that declare their own active dark theme, are left untouched.
- Remembers its decision for each site, so the next visit is dark from the first frame, with no white flash.
- Content added later (infinite scroll, JavaScript apps) is handled as it appears.

Settings at the top of the file: `EXCLUSIONS` (sites never to darken), `FOLLOW_SYSTEM` (only act when the device is in dark mode), `LIGHT_THRESHOLD` (how light a page must be to be darkened).

**[Install](https://gitlab.com/nieven-oss/userscripts/-/raw/main/dark-theme.user.js)**

## Videos: no autoplay, no floating player

- A video only plays right after you tap or press a key. Autoplaying videos are blocked and unloaded, so nothing downloads in the background.
- Known embedded players (Dailymotion, Vimeo, JW Player, Brightcove, Twitch, YouTube embeds…) are replaced by a "▶ Lire la vidéo" placeholder of the same size. The real player loads when you tap it.
- Players that follow you while scrolling stay in place in the page, or are hidden and paused while the site makes them float.
- Also works with players inside iframes and in shadow DOM.
- YouTube itself is left alone: there, the video is the page. YouTube videos embedded in other sites are still handled.

Setting at the top of the file: `DEBUG` (shows a diagnostic panel at the bottom of the screen).

**[Install](https://gitlab.com/nieven-oss/userscripts/-/raw/main/video-no-autoplay.user.js)**

## Installation

- **iPhone / iPad (Safari):** install the free [Userscripts](https://apps.apple.com/app/userscripts/id1463298887) app and enable its Safari extension. Open an **Install** link above in Safari, then tap the extension's icon and choose *Install*. The extension checks for updates by itself.
- **Desktop:** with [Violentmonkey](https://violentmonkey.github.io/) or [Tampermonkey](https://www.tampermonkey.net/), click an **Install** link above.

## Compatibility

Tested only on iOS, in Safari, with the Userscripts extension. The dark theme should also work on desktop browsers, but this has not been tested. Feedback is welcome in the [issues](https://gitlab.com/nieven-oss/userscripts/-/issues).

## Support the project

These scripts are free. If they make your browsing better, you can support their development on [GitHub Sponsors](https://github.com/sponsors/nieven-oss).

## License

[AGPL-3.0-or-later](LICENSE).
