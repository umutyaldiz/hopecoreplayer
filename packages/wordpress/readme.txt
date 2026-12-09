=== HopeCorePlayer – Video & Audio Player with Ads ===
Contributors: umutyaldiz
Tags: video player, hls, video ads, vast, audio player
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.22.0
License: MIT
License URI: https://opensource.org/licenses/MIT

Fast, accessible video and audio player block: HLS / DASH, subtitles, chapters, playlists, sticky mini player and VAST / VMAP ads.

== Description ==

HopeCorePlayer adds a modern, lightweight player to your site as a block and a shortcode. It is the WordPress plugin of the open-source [HopeCorePlayer](https://github.com/umutyaldiz/hopecoreplayer) web component.

**Media**

* Video files (MP4, WebM), audio files (MP3, M4A…) from the media library or any URL.
* HLS (.m3u8) and DASH (.mpd) streams, including live streams, with adaptive quality.
* Quality menu: add your own MP4 renditions (1080p, 720p…).
* Subtitles (WebVTT) with a size / color menu, chapters on the progress bar, poster image.
* Audio player with cover, title and artist.
* Playlist with a list next to the player.

**Viewing**

* Sticky mini player: keeps playing in a corner when the player scrolls out of view; viewers can move and resize it.
* Picture-in-picture, fullscreen, playback speed, keyboard shortcuts, double-tap to seek on phones.
* Four themes and an accent color; English and Turkish interface.
* Accessible: keyboard and screen reader friendly.

**Ads**

* Pre-roll, mid-roll and post-roll VAST tags or a VMAP schedule, site-wide or per block (Google IMA SDK).
* Ads are off until you add a tag.

**For developers**

* Every player option is available through the "Advanced (JSON)" field in the block and in the settings, and through the `hopecoreplayer_options` filter.
* Optionally plays the core Video block and the `[video]` shortcode with HopeCorePlayer, without changing your posts.

Documentation and live demos: [umutyaldiz.com/hopecoreplayer](https://umutyaldiz.com/hopecoreplayer)

== Installation ==

1. Install the plugin from **Plugins → Add New** (search "HopeCorePlayer"), or upload the zip, then activate it.
2. In the block editor, add the **HopeCorePlayer** block and pick a video or audio file, or paste a link.
3. Optional: set site-wide defaults (theme, sticky player, ads) in **Settings → HopeCorePlayer**.

Shortcode example:

`[hopeplayer src="https://example.com/video.mp4" poster="https://example.com/poster.jpg" subtitles="https://example.com/en.vtt|English|en"]`

Audio example:

`[hopeplayer src="https://example.com/episode.mp3" audio="on" title="Episode 12" artist="My Podcast" poster="https://example.com/cover.jpg"]`

Shortcode attributes: `id` (media library ID), `src` (file or stream URL), `format` (auto, mp4, hls, dash), `poster`, `audio` (on: audio player layout; the file still goes in `src`; audio files picked by `id` switch automatically), `title`, `artist`, `autoplay` (on), `muted` (on), `loop` (on), `theme`, `accent` (#hex), `aspect_ratio`, `subtitles` (comma separated `url|Label|lang`), `sticky` (on / off), `ads` (off), `ad_preroll`, `ad_vmap`.

== Frequently Asked Questions ==

= Does it load anything from other sites? =

Not by default: the player's code is included in the plugin. Other services are contacted only when you turn on a feature that needs them — see "External services" below.

= Why does autoplay start muted? =

Browsers block autoplay with sound. The viewer can turn the sound on with one tap.

= Can I use my existing videos? =

Yes. Turn on "Play the core Video block and the [video] shortcode with HopeCorePlayer" in Settings → HopeCorePlayer. Your posts are not changed; turning the setting off brings the default player back.

= How do I use an option that is not in the block panel? =

Put it in the "Advanced (JSON)" field, for example `{ "playbackRates": [0.75, 1, 1.5, 2] }`. All options are listed in the documentation.

== External services ==

The plugin bundles the player and does not contact other services by default. These are used only when you configure the matching feature:

* **Google IMA SDK** (imasdk.googleapis.com) — loaded on pages with a player that has an ad tag (Settings → HopeCorePlayer → Ads, or a block's own ad tag). The ad requests go to the ad server in your tag. Google terms: https://policies.google.com/terms — privacy: https://policies.google.com/privacy
* **Google Ad Manager GPT** (securepubads.g.doubleclick.net) — only with the `pauseAd` advanced option.
* **Google Cast SDK** (www.gstatic.com) — only with the `cast` advanced option, when the viewer uses Chromecast.
* **GeoJS** (get.geojs.io) — only with the `geoChecker` advanced option, to read the viewer's country. Terms: https://www.geojs.io/
* Your own media, subtitle and stream URLs are loaded from the servers you enter.

== Source code and building ==

The plugin's own PHP, the block editor script (`blocks/player/index.js`) and `assets/frontend.js` are plain, unminified source files.

The player in `assets/player/` is generated (bundled and minified) from the open-source HopeCorePlayer repository:

* Source code: https://github.com/umutyaldiz/hopecoreplayer
* Player source: `packages/core/src` (TypeScript) — every file in `assets/player/` is built from it.
* WordPress plugin source: `packages/wordpress`.

Every JavaScript file in `assets/player/` starts with a comment naming its source. Files in `assets/player/chunks/` are named after the source module they are built from (the part after the dash is a content hash), for example:

* `chunks/review-*.js` → `packages/core/src/plugins/review/`
* `chunks/gesture-*.js` → `packages/core/src/plugins/gesture/`
* `chunks/qrResume-*.js` → `packages/core/src/plugins/qr-resume/` (plus qrcode-generator, see below)
* `chunks/skipSegments-*.js` → `packages/core/src/plugins/skip-segments/`
* `chunks/shareNetworks-*.js` → `packages/core/src/plugins/shared/shareNetworks.ts`
* `chunks/fi-*.js`, `chunks/ca-*.js`, `chunks/bn-*.js` and the other language files → `packages/core/src/i18n/locales/extra/<language>.ts`

To build it yourself (Node.js 20 or newer):

1. `git clone https://github.com/umutyaldiz/hopecoreplayer.git && cd hopecoreplayer`
2. `npm ci`
3. `npm run build:core` — compiles `packages/core/src` with Vite into `packages/core/dist`.
4. `npm run build:wp` — copies the player into `packages/wordpress/assets/player` and writes the plugin zip to `packages/wordpress/dist`.

Open-source libraries bundled into the player (loaded only when needed):

* hls.js 1.7.4 (Apache-2.0) — HLS streams; files `assets/player/chunks/hls-*.js` and `hlsLight-*.js`. Source: https://github.com/video-dev/hls.js
* dash.js 5.3.0 (BSD-3-Clause) — MPEG-DASH streams; file `assets/player/chunks/dash-*.js`. Source: https://github.com/Dash-Industry-Forum/dash.js
* qrcode-generator 2.0.4 (MIT) — QR code for "continue on your phone"; file `assets/player/chunks/qrResume-*.js`. Source: https://github.com/kazuhikoarase/qrcode-generator

== Screenshots ==

1. The player on a post.
2. Block settings in the editor.
3. Audio player.
4. Sticky mini player.
5. Settings → HopeCorePlayer.

== Changelog ==

= 1.22.0 =
* Player 1.22.0: with the paywall, subscribers no longer stop at the end of the preview (access is checked on the first play), changing the MP4 quality in Safari keeps the position instead of restarting the video, the vertical volume panel no longer closes when the mouse moves slowly up to it, the iPhone "In the browser" fullscreen now fills the whole screen.

= 1.21.0 =
* Player 1.21.0: the screen stays on while a video plays, balanced subtitle lines, the settings menu opens above the page (no longer cut off by the theme's containers) and closes with Esc, the sticky mini player slides into the corner and back, smaller first download, settings menu fits narrow phones, sound with the iPhone silent switch on.

= 1.20.0 =
* Player 1.20.0: moving the player on the page keeps the video playing, controls and features come back when the player is put back on the page, turning off the A-B loop keeps the other progress bar markers, smaller first download.

= 1.19.0 =
* Readme and bundled files: every minified player file now starts with a comment naming its source, and the readme maps each file to its source folder.
* Player 1.19.0: faster start with several players on a page (especially in Safari), smaller first download, story videos no longer keep the previous video's error screen, plugin buttons come back after the player is moved on the page.

= 1.18.2 =
* Player 1.18.2: simpler bottom row on narrow players and phones (double tap to seek, no skip buttons), seek bar fill up to the pointer, settings menu stays inside the player in right-to-left languages.

= 1.18.1 =
* Security: the aspect ratio (block, shortcode and advanced JSON) is now rebuilt from numbers only before it reaches the inline style.
* Readme: source code and build steps for the bundled player.
* Player 1.18.1: the settings menu fits longer languages; Vimeo addresses are no longer supported (YouTube stays).

= 1.18.0 =
* Player 1.18.0: YouTube and Vimeo addresses play with the player's own controls, chapters from a WebVTT or JSON file, 55 interface languages (including right-to-left), screen reader announcements, customisable keyboard shortcuts and Windows high contrast support.

= 1.17.0 =
* Player 1.17.0: full WebVTT subtitle styling and positioning (STYLE, REGION, line / position / size / align, karaoke) and theme variables for every surface of the player.

= 1.16.0 =
* Player 1.16.0: review mode (viewers send feedback about a moment, with the frame and timecode, to your own API) and a connection lost screen for live streams that reconnects automatically.

= 1.15.0 =
* Player 1.15.0: horizontal volume slider with a level indicator, captions (CC) button and C shortcut, smoother animations across the controls, optional page-wide keyboard shortcuts (globalShortcuts in Advanced JSON).

= 1.14.1 =
* First WordPress.org release, with player 1.14.1: block, shortcode, settings page, optional core Video block replacement.

== Upgrade Notice ==

= 1.22.0 =
Paywall subscribers play without a stop, Safari quality change keeps the position, iPhone in-browser fullscreen fills the screen, volume panel fix.

= 1.21.0 =
Screen stays on while playing, settings menu above the page, sticky slide transition, narrow phone menu fix.

= 1.20.0 =
Playback continues when the player is moved, controls fixed after re-insert, A-B loop marker fix.

= 1.19.0 =
Faster start with many players, smaller first download, story error screen fix.

= 1.18.2 =
Simpler phone layout, seek bar hover fill, right-to-left settings menu fix.

= 1.18.1 =
Security fix for the aspect ratio setting; settings menu fix; Vimeo support removed.

= 1.18.0 =
YouTube and Vimeo with the player's controls, chapters from a file, 55 languages, better screen reader support.

= 1.17.0 =
Styled and positioned WebVTT subtitles, theme variables for every surface.

= 1.16.0 =
Review mode and automatic reconnect for live streams.

= 1.15.0 =
New volume slider, captions button and smoother controls.

= 1.14.1 =
First release.
