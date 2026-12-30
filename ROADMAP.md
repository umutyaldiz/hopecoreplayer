# Roadmap

What we are working on, what comes next, and what is out of scope. Dates are not promises; the order can change based on feedback.

**Have a say:** vote with 👍 on an issue, or open an idea in [GitHub Discussions](https://github.com/umutyaldiz/hopecoreplayer/discussions). Every release is listed in the [CHANGELOG](./CHANGELOG.md).

Last updated: 2026-12-30 (version 1.25.0).

## Principles

- **Small first load.** The player you see before pressing play stays under **80 KB gzip** (checked in CI). New features load on demand as separate chunks, only when an option turns them on.
- **No new runtime dependencies.** hls.js stays the only one. DASH, DRM, ads and analytics load only when used.
- **Tested in every browser.** Every change runs the end-to-end suite in Chromium, Firefox and WebKit on GitHub, plus real Safari on macOS and iOS.
- **Accessible by default.** Keyboard, screen readers, high contrast and right-to-left languages are part of each feature, not an add-on.
- **Semantic versioning.** Options that exist keep working; breaking changes wait for a major version and are announced in the CHANGELOG first.

## Now

| | Status |
|---|---|
| **WordPress plugin** on WordPress.org: a block and a shortcode with all player options | [Live on WordPress.org](https://wordpress.org/plugins/hopecoreplayer/) since 2026-12-27 |
| **Real-device testing in CI**: iPhone and Android on a device cloud, in addition to the iOS simulator | Planned for early 2027 |

## Next

Ideas we plan to build. The order depends on feedback.

**Live streaming**
- **Live catch-up:** play slightly faster to get back to the live edge after a stall, and show the current delay.
- **Premiere:** a scheduled video that everyone watches at the same time, with a countdown before it starts.
- **Viewer-count badge** fed by your own backend.

**Watching**
- **Watch queue:** "Play next" and "Add to queue" on top of the existing playlist.
- **Auto picture-in-picture** when the viewer switches tabs (where the browser allows it).
- **One player at a time across tabs:** a player that starts pauses the same site's players in other tabs.

**Platform features**
- **Smarter quality choice** using the browser's MediaCapabilities (skip formats the device cannot play smoothly).
- **"Skip ad" on the lock screen and headphones** (Media Session) during skippable ads.
- **Cookie-consent connectors** for Google Consent Mode, Usercentrics and CookieYes, next to the existing OneTrust, Cookiebot and TCF support.

**Tools**
- **Embed builder** in the docs: choose options, copy the code for HTML, React, Vue or WordPress.

## Out of scope

These are left out on purpose. Most of them can be built as a plugin with the [plugin API](./docs/PLUGIN_API.md).

- **Companion ads** and **ad frequency capping:** ad-server or site logic; easy to build as a plugin.
- **Pausing in-stream ads when off-screen:** `requestWhen: 'visible'` already covers this.
- **Vimeo and Wistia as sources:** Vimeo's player needs a paid plan to hide its own controls and fails on iOS, so it was removed in 1.18.1; Wistia is not planned. YouTube is supported.
- **Voice control** and **in-browser machine-learning effects:** quality differs too much between devices.

## Recently shipped

| Version | Highlights |
|---|---|
| 1.25.0 | Interval midrolls count watched time: correct on live streams with a long DVR window, after seeking and when resuming |
| 1.24.0 | Ad blocker detection (`adblockDetector`): a "turn it off and reload" screen before the content, with steps for the viewer's browser |
| 1.23.1 | Security: VPAID ads in a sandboxed iframe; live DASH without the default third-party time server |
| 1.23.0 | Server-side ads and HLS Interstitials (`ssai`): ad mode, "Learn more", skip, SVTA tracking beacons |
| 1.22.0 | Paywall subscribers play without a stop, Safari quality change keeps the position, iPhone in-browser fullscreen fix |
| 1.21.0 | Outstream video ads (sticky, refill, Prebid), screen stays on while playing, settings menu above the page |
| 1.20.0 | `player.state` with `useHopeState` for React and Vue |
| 1.19.0 | Faster start with several players on a page, smaller first download |
| 1.18.0 | 55 languages + right-to-left, chapters, custom hotkeys, YouTube as a source |

See the [CHANGELOG](./CHANGELOG.md) for everything else.
