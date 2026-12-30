=== HopeCorePlayer – Video & Audio Player with Ads ===
Contributors: umutyaldiz
Tags: video player, hls, video ads, vast, audio player
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.25.0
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

The plugin bundles the player and does not contact any other service by default. The services below are contacted only when you turn on the matching feature. When the browser loads a file from or sends a request to one of them, the service also receives the viewer's IP address and browser user agent, as with any web request.

* **Google IMA SDK** (imasdk.googleapis.com) — shows video ads (VAST / VMAP). Used only on pages with a player that has an ad tag: Settings → HopeCorePlayer → Ads, a block's own ad tag, or the `ads` or `outstream` advanced options. When the player loads (or, with `requestWhen: 'visible'`, when it comes near the screen), the SDK is downloaded from imasdk.googleapis.com and the ad request is sent to the ad server in your tag (for Google Ad Manager: pubads.g.doubleclick.net, pagead2.googlesyndication.com). The request contains the page URL, the player size and the parameters in your ad tag; Google may use cookies or device identifiers for ads, unless you limit this with the `privacy` advanced option. Terms of Service: https://policies.google.com/terms (IMA SDK terms: https://developers.google.com/interactive-media-ads/docs/sdks/html5/client-side/terms) — Privacy Policy: https://policies.google.com/privacy
* **Google IMA DAI SDK** (imasdk.googleapis.com) — server-side ad insertion for live streams. Used only with the `dai` advanced option. When the player loads, the SDK is downloaded and a stream request with your asset key and the page URL is sent to Google. Terms of Service: https://policies.google.com/terms — Privacy Policy: https://policies.google.com/privacy
* **Google Ad Manager GPT** (securepubads.g.doubleclick.net) — display ads shown by the player. Used only with the `pauseAd` advanced option (an ad when the viewer pauses), the `rewardedUnlock` option with a Google Ad Manager ad unit (a rewarded ad when the viewer chooses to watch one), or a display ad in `adTriggers`. At that moment the library is downloaded and an ad request with the page URL, your ad unit path and the slot size is sent to Google Ad Manager. Terms of Service: https://policies.google.com/terms — Privacy Policy: https://policies.google.com/privacy
* **Google Cast SDK** (www.gstatic.com) — lets the viewer play the video on a Chromecast. Used only with the `cast` advanced option, and only in Chrome or Edge over HTTPS. The SDK is downloaded when the player loads, to find Cast devices on the viewer's network. When the viewer starts casting, the video URL, title, poster image and current position are sent to the chosen Cast device, which plays the video from your server. Terms of Service: https://developers.google.com/cast/docs/terms — Privacy Policy: https://policies.google.com/privacy
* **GeoJS** (get.geojs.io) — finds the viewer's country to allow or block the video by country. Used only with the `geoChecker` advanced option, unless you set its `apiUrl` to your own service. When the player loads, before the video can start, one request is sent to get.geojs.io; GeoJS reads the country from the viewer's IP address and returns its country code (`country_code`). No other data is sent. Terms of Service: https://www.geojs.io/tos/ — Privacy Policy: https://www.geojs.io/privacy/
* **Google AdSense script address** (pagead2.googlesyndication.com) — checks whether an ad blocker is on. Used only with the `adblockDetector` advanced option, unless you set its `network` to your own address or to `false`. When the player loads, one `HEAD` request is sent without cookies and without the page address (no referrer), and its response is never read; only whether the request was blocked is used. No ad is loaded. Terms of Service: https://policies.google.com/terms — Privacy Policy: https://policies.google.com/privacy
* **YouTube** (www.youtube.com, www.youtube-nocookie.com) — plays YouTube videos with the player's controls. Used only when you enter a YouTube link as the video source. When the player loads, the YouTube IFrame API is downloaded from www.youtube.com and the video is loaded from www.youtube-nocookie.com with its video ID and the page URL; YouTube may set cookies once the video plays. Terms of Service: https://www.youtube.com/t/terms — Privacy Policy: https://policies.google.com/privacy
* **Share buttons** (x.com, facebook.com, linkedin.com, reddit.com, t.me, wa.me) — used only with the `share` advanced option. Nothing is sent until the viewer clicks a network; the click opens that network's share page in a new window with the page URL and video title. These are plain links: the plugin itself never contacts these networks, and from that point the network's own terms and privacy policy apply.
* Your own media, subtitle, stream and analytics URLs are loaded from or sent to the servers you enter. The plugin does not send them anywhere else. With the `analytics` advanced option, playback events can also go to the Google Analytics or Google Tag Manager code that your site already loads; the plugin does not load it. With the `ssai` advanced option, the ad tracking URLs that your own stream lists (for example an impression URL of your ad server) are requested when the viewer reaches that point of the ad, only when the viewer allows ads. For live MPEG-DASH streams, the player reads the clock time only from the time server your stream's manifest names (its UTCTiming element) or from your stream server's Date header; the default time server of dash.js (time.akamai.com) is turned off.

== Source code and building ==

The plugin's own PHP, the block editor script (`blocks/player/index.js`) and `assets/frontend.js` are plain, unminified source files.

**The full source code of the player is included in the plugin, in the `source/` folder:** `source/core/src/` holds the TypeScript and CSS source, `source/core/package.json`, `source/core/vite.config.ts` and `source/core/tsconfig.json` the build setup, and `source/wordpress/scripts/build.mjs` the script that builds `assets/player/` and the plugin zip. WordPress never loads this folder.

The player in `assets/player/` is compiled from that source into plain JavaScript and is **not minified**: names, formatting and comments of the original code are kept, so it can be read and reviewed as it is. The CSS inside these files (for example `const css = ...` in a chunk) is the matching `.css` file from `source/core/src/`, inlined with its comments and formatting. The same source is developed in the public HopeCorePlayer repository:

* Source code: https://github.com/umutyaldiz/hopecoreplayer
* Player source: `packages/core/src` (TypeScript) — every file in `assets/player/` is built from it.
* WordPress plugin source: `packages/wordpress`.

Every JavaScript file in `assets/player/` starts with a `/*! HopeCorePlayer … */` comment naming its source. Files in `assets/player/chunks/` are named after the source module they are built from; the part after the dash is a content hash. How the names map to the source (`packages/core/src/` in the repository is `source/core/src/` in the plugin):

* `hope-player.js` and `chunks/player-*.js` → the player itself: `packages/core/src/index.ts`, `HopePlayerElement.ts` and the folders `controllers/`, `controls/`, `screens/`, `theme/`, `icons/`, `keyboard/`, `state/`, `events/`, `hls/`, `subtitles/`, `utils/`.
* Feature chunks are named after the option that loads them and come from `packages/core/src/plugins/<folder>/`, where the folder is the option name in kebab-case: `chunks/analytics-*.js` → `plugins/analytics/`, `chunks/ads-*.js` → `plugins/ads/`, `chunks/segments-*.js` → `plugins/segments/`, `chunks/geoChecker-*.js` → `plugins/geo-checker/`, `chunks/review-*.js` → `plugins/review/`, `chunks/qrResume-*.js` → `plugins/qr-resume/`. Exceptions: `rewardedUnlock` → `plugins/rewarded/`, `liveWallClock` → `plugins/live/`, `statsPanel` → `plugins/stats/`, `debugPanel` → `plugins/debug/`.
* Shared helper chunks have the name of their source file: `chunks/seekWhenReady-*.js` → `plugins/shared/seekWhenReady.ts`, `chunks/shareNetworks-*.js` → `plugins/shared/shareNetworks.ts`, `chunks/toast-*.js` → `plugins/shared/toast.ts`, `chunks/scrub-*.js` → `utils/scrub.ts`, `chunks/gpt-*.js` → `plugins/pause-ad/loadGpt.ts`, `chunks/keySystems-*.js` → `drm/keySystems.ts`, `chunks/vtt-parse-*.js` → `subtitles/vtt-parse.ts`, `chunks/advanced-*.js` → `subtitles/advanced.ts`.
* Language files (`chunks/it-*.js`, `chunks/lt-*.js`, `chunks/hy-*.js` and the other language codes) → `packages/core/src/i18n/locales/extra/<language>.ts`.
* All other `chunks/<name>-*.js` files in `assets/player/chunks/` correspond directly to TypeScript modules under `packages/core/src/` (such as `plugins/`, `controllers/`, `controls/` and `utils/`).

To build it yourself (Node.js 20 or newer):

1. `git clone https://github.com/umutyaldiz/hopecoreplayer.git && cd hopecoreplayer`
2. `npm ci`
3. `npm run build:wp` — compiles `packages/core/src` with Vite into `packages/core/dist-wp` without minification, copies it into `packages/wordpress/assets/player` and writes the plugin zip to `packages/wordpress/dist`.

Open-source libraries bundled into the player (loaded only when needed), each from its unminified distribution file:

* hls.js 1.7.5 (Apache-2.0) — HLS streams; files `assets/player/chunks/hls-*.js` and `hlsLight-*.js` (from `dist/hls.mjs` and `dist/hls.light.mjs`). Source: https://github.com/video-dev/hls.js
* dash.js 5.3.0 (BSD-3-Clause) — MPEG-DASH streams; file `assets/player/chunks/dash-*.js` (from `dist/modern/esm/dash.all.debug.js`). Source: https://github.com/Dash-Industry-Forum/dash.js
* qrcode-generator 2.0.4 (MIT) — QR code for "continue on your phone"; file `assets/player/chunks/qrResume-*.js` (from `dist/qrcode.mjs`). Source: https://github.com/kazuhikoarase/qrcode-generator

The libraries are installed from npm by `npm ci` (versions pinned in the repository's `package-lock.json`); their bundled code is the libraries' own unminified distribution files, unchanged.

== Screenshots ==

1. The player on a post.
2. Block settings in the editor.
3. Audio player.
4. Sticky mini player.
5. Settings → HopeCorePlayer.

== Changelog ==

= 1.25.0 =
* Player 1.25.0: the mid-roll interval now counts the time actually watched instead of the position in the video. Fixes mid-rolls starting right away on live streams with a long DVR window, and mid-rolls triggered by seeking.
* Settings: the mid-roll interval help text now says what 0 does (no mid-rolls); it wrongly said "once in the middle".

= 1.24.0 =
* Player 1.24.0: ad blocker detection (`adblockDetector` advanced option). When an ad-blocking extension or a browser's built-in blocker is on, a screen before the video asks the viewer to turn it off for the site and reload, with steps for their browser; optional "Continue anyway".

= 1.23.1 =
* Player 1.23.1, security: VPAID ads from the Google IMA SDK now run in a sandboxed iframe (`VpaidMode.ENABLED` instead of `INSECURE`), so ad code cannot reach the page.
* Live DASH streams no longer contact the default dash.js time server (time.akamai.com).

= 1.23.0 =
* Player 1.23.0: ads that your own server puts into the stream (server-side ad insertion with SVTA ad signaling, and HLS Interstitials) get the ad controls, a "Learn more" button, a skip button and the ad tracking requests listed in the stream, with the `ssai` advanced option; hls.js 1.7.5.

= 1.22.0 =
* Player 1.22.0: with the paywall, subscribers no longer stop at the end of the preview (access is checked on the first play), changing the MP4 quality in Safari keeps the position instead of restarting the video, the vertical volume panel no longer closes when the mouse moves slowly up to it, the iPhone "In the browser" fullscreen now fills the whole screen.
* Plugin: the full player source is included in the new `source/` folder, the bundled player is no longer minified (readable code, source comments kept); the readme lists every external service with the data it sends, when, and its terms and privacy policy.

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

= 1.25.0 =
Mid-roll interval counts watched time; fixes mid-rolls on live streams with a long DVR window.

= 1.24.0 =
Ad blocker detection screen (adblockDetector advanced option).

= 1.23.1 =
Security: VPAID ads run in a sandboxed iframe; live DASH streams no longer contact time.akamai.com.

= 1.23.0 =
Ad controls, "Learn more", skip and tracking for ads stitched into your stream (ssai advanced option), hls.js 1.7.5.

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
