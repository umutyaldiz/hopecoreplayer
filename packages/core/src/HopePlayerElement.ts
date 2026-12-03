import tailwindCss from './theme/tailwind.css?inline';
import type { HopeSourceOption, AdsOptions, HopePlayerOptions, HopeQoeMetrics, WatchPartyMessage, CourseProgress, PrivacyConsent, HopeQualityInfo, HopeSubtitleInfo, Scte35Signal } from './types';
import type Hls from 'hls.js';
import { SourceManager, type HlsQualityLevel, type PlaybackEngineInfo, type StreamAudioTrack, type StreamTextTrack } from './hls/SourceManager';
import { cannotPlay, groupSources, sourceFormat, type SourceGroup } from './hls/sourceGroups';
import { ControlBar } from './controls/ControlBar';
import { LIVE_EDGE_TOLERANCE_SEC } from './controls/SeekBar';
import { TooltipController } from './controls/Tooltip';
import { KeyboardController } from './keyboard/KeyboardController';
import { LoadingSpinner } from './screens/LoadingSpinner';
import { ErrorScreen } from './screens/ErrorScreen';
import { isAudioOutputError } from './utils/media-error';
import {
    attachSubtitleTracks,
    clearPooledTracks,
    clearSubtitleTracks,
    isPooledTrack,
    pooledTrack,
    selectSubtitleTrack,
    type AttachedTrack,
} from './subtitles/attachTracks';
import { CaptionRenderer, type CaptionFontSize } from './subtitles/CaptionRenderer';
import { MiniProgress } from './controls/MiniProgress';
import { SeekFeedback } from './controls/SeekFeedback';
import type { Announcements } from './controls/announce';
import { ContextMenu } from './controls/ContextMenu';
import { seekBy } from './utils/seek-by';
import { durationText } from './utils/duration-text';
import type { TapGestures } from './plugins/tap-gestures';
import type { StatsPanel } from './plugins/stats';
import type { DebugPanel } from './plugins/debug';
import { ErrorLog } from './debug/ErrorLog';
import type { SettingsCaptionAppearance, SettingsColorOption } from './controls/SettingsMenu';
import { createIcon } from './icons/Icon';
import { haptic, replayAnim } from './utils/anim';
import { injectIconFont } from './icons/injectIconFont';
import { adoptRootStyle } from './utils/plugin-style';
import type { AdsController } from './plugins/ads';
import type { GestureControls } from './plugins/gesture';
import type { LoopSection } from './plugins/loop-section';
import type { AudioStage } from './plugins/audio';
import type { InViewAutoplay } from './plugins/in-view-autoplay';
import type { StickyUnregister } from './plugins/sticky';
import type { PlaylistRunner } from './plugins/playlist';
import type { HopeStory } from './plugins/story';
import { MediaEvents } from './events/MediaEvents';
import type { MarkProgress } from './plugins/markers';
import type { Segments } from './plugins/segments';
import type { SpriteThumbnails } from './plugins/sprite-thumbnails';
import type { CountdownScreen } from './plugins/countdown-screen';
import type { AgeGate } from './plugins/age-gate';
import type { GeoChecker } from './plugins/geo-checker';
import type { RedirectScreen } from './plugins/redirect-screen';
import type { Transcript } from './plugins/transcript';
import type { Heatmap } from './plugins/heatmap';
import type { DocumentPip } from './plugins/doc-pip';
import type { Interactive } from './plugins/interactive';
import type { Multiview } from './plugins/multiview';
import type { Share } from './plugins/share';
import type { Review } from './plugins/review';
import type { Reconnect } from './plugins/reconnect';
import type { AudioDescription } from './plugins/audio-description';
import type { EngagementController } from './plugins/engagement';
import { getPrivacy, onPrivacyChange, privacyReady, setPrivacyPending, updatePrivacy, type PrivacyState } from './utils/privacy';
import type { PluginHost } from './plugin-api/PluginHost';
import type { HopePlugin, PluginEntry, PluginInstanceHandle, PluginLoader } from './plugin-api/types';
import { globalPluginEntries, onGlobalPluginsChange, registerPlugin } from './plugin-api/registry';
import type { Accessibility } from './plugins/accessibility';
import type { PlaybackHistory } from './plugins/history';
import type { QoeTracker } from './plugins/analytics';
import type { QrResume } from './plugins/qr-resume';
import type { PauseAd } from './plugins/pause-ad';
import type { AdTriggers } from './plugins/ad-triggers';
import type { CastController, CastMedia } from './plugins/cast';
import type { Dubbing } from './plugins/dubbing';
import type { LiveWallClock } from './plugins/live';
import type { DaiController } from './plugins/dai';
import { createLocaleStrings, applyLocale, onLocaleStrings, ensureLocale, isRtl } from './i18n';
import { PrerollGate, expectsPreroll, DEFAULT_PREROLL_TIMEOUT_MS } from './plugins/ads/PrerollGate';
import { preconnectAdHosts } from './plugins/ads/preconnect';
import type { HopeLocaleStrings } from './i18n/types';

const DEFAULT_PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
const noop = (): void => {};
/** options.autoHideDelayMs verilmezse kullanılan varsayılan. */
const DEFAULT_AUTO_HIDE_DELAY_MS = 1200;
/** Dokunmayla açılan kontroller en az bu kadar (ms) açık kalır — fare süresi (1,2 sn) parmak için çok kısa. */
const TOUCH_AUTO_HIDE_DELAY_MS = 3000;
/** options.cursorHideDelayMs verilmezse — fare bu kadar kıpırdamazsa imleç gizlenir. */
const DEFAULT_CURSOR_HIDE_DELAY_MS = 5000;
/** Basış ile kalkış arasındaki imleç/parmak hareketi bu eşiği aşarsa "tık" değil sürükleme sayılır — toggle tetiklenmez. */
const TAP_MAX_MOVE_PX = 10;
/** options.skipButtons'ta süre verilmezse. */
const DEFAULT_SKIP_SECONDS = 10;
/** options.keyboardSeekStep verilmezse ←/→ ve J/L ile sarma süresi (sn). */
const DEFAULT_KEYBOARD_SEEK_STEP = 5;
/** Yayının alternatif ses izleri için ayarlar alt menüsü. */
const STREAM_AUDIO_SUBMENU_KEY = 'stream-audio';
/** Paket sürümü — build sırasında package.json'dan gömülür. */
export const HOPE_PLAYER_VERSION = __HOPE_VERSION__;

/** Cast receiver'ın beklediği MIME türleri (biçim → tür). */
const CAST_MIME: Record<string, string> = {
    hls: 'application/x-mpegurl',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    ogg: 'audio/ogg',
    wav: 'audio/wav',
    flac: 'audio/flac',
};

const TEMPLATE = /* html */ `
  <div class="video-area">
    <div class="media-layer">
      <video part="video" playsinline webkit-playsinline preload="metadata"></video>
      <div part="ad-layer" class="hp:absolute hp:inset-0 hp:z-10 hp:hidden"></div>
    </div>
  </div>
`;

/** options.aspectRatio → CSS değeri: '21:9' / '21 / 9' → '21 / 9', 2.35 → '2.35'; geçersizse null. */
function normalizeAspectRatio(value: string | number | undefined): string | null {
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? String(value) : null;
    if (typeof value !== 'string') return null;
    const m = value.trim().match(/^(\d+(?:\.\d+)?)\s*(?:[:/]\s*(\d+(?:\.\d+)?))?$/);
    if (!m || Number(m[1]) <= 0 || (m[2] !== undefined && Number(m[2]) <= 0)) return null;
    return m[2] !== undefined ? `${m[1]} / ${m[2]}` : m[1]!;
}

/** SSR'da (Node) HTMLElement yok — import çökmesin diye boş taban. */
const ElementBase = (typeof HTMLElement === 'undefined' ? class {} : HTMLElement) as typeof HTMLElement;

/** <hope-player> — çekirdek oynatma ve kontroller; plugin'ler ilgili option verilince dinamik import edilir. */
export class HopePlayerElement extends ElementBase {
    static get observedAttributes(): string[] {
        return ['src', 'poster', 'autoplay', 'muted', 'loop', 'theme', 'locale'];
    }

    private readonly root: ShadowRoot;
    private readonly videoArea: HTMLDivElement;
    private readonly videoEl: HTMLVideoElement;
    private readonly mediaEvents: MediaEvents;
    /** Son bildirilen durumlar — olay yalnızca değişince gelir. */
    private lastFullscreen = false;
    private lastSubtitle: string | null = null;
    private readonly adLayerEl: HTMLDivElement;
    private readonly chromeEl: HTMLDivElement;
    private readonly centerPlayButton: HTMLButtonElement;
    /** Oynatınca ortada beliren ikon (`.hp-flash`). */
    private readonly flashEl: HTMLDivElement;
    private lastUserInputAt = -Infinity;
    /** Son 1 sn içinde izleyici bir şeye bastı mı (bildirim animasyonları otomatik oynatmada çıkmasın). */
    private recentUserInput(): boolean {
        return performance.now() - this.lastUserInputAt < 1000;
    }
    private readonly captionRenderer: CaptionRenderer;
    /** options.miniProgress açıkken kurulur. */
    private miniProgress: MiniProgress | null = null;
    private chromeVisible = true;

    private readonly sourceManager: SourceManager;
    private readonly controlBar: ControlBar;
    private readonly tooltip: TooltipController;
    private readonly keyboard: KeyboardController;
    private readonly loadingSpinner: LoadingSpinner;
    /**
     * Preroll kapısı — reklam plugin'i yüklenmeden önce kurulur ki autoplay / ilk play araya kaçmasın.
     * Video'nun 'play'/'pause' dinleyicilerinin İLKİ olmalı (yuttuğu olayları UI ve hp:play görmesin).
     */
    private readonly prerollGate: PrerollGate;
    /** Ads plugin kurulumu sürüyor — erken başlatılan kurulum ile sonraki bekleme aynı promise'i paylaşır. */
    private adsInstall: Promise<void> | null = null;
    /** Yükleme halkası açık (medya takıldı / preroll bekleniyor) — kontroller bu sırada otomatik gizlenmez. */
    private loadingActive = false;
    private readonly errorScreen: ErrorScreen;
    /** İleri/geri sarmada sağda/solda beliren anlık bildirim. */
    private readonly seekFeedback: SeekFeedback;
    /** Ekran okuyucu duyuruları (oynat / duraklat, ses, hız, altyazı, tam ekran…) — tembel yüklenir. */
    private announcements: Announcements | null = null;
    private a11yAbort: AbortController | null = null;
    private connAbort: AbortController | null = null;
    /** Kapsayıcıya bizim yazdığımız aria-label (sayfanınki ezilmez). */
    private ownHostLabel: string | null = null;
    private readonly contextMenu: ContextMenu;
    /** options.contextMenu çözülmüş hali — null = kapalı (tarayıcının kendi menüsü). */
    private contextMenuConfig: { stats: boolean } | null = { stats: false };
    /** İlk açılışta yüklenir (plugins/stats). */
    private statsPanel: StatsPanel | null = null;
    private debugPanel: DebugPanel | null = null;
    /** options.debug — sağ tık menüsündeki "Hata ayıklama" girişini açar. */
    private debugEnabled = false;
    /** Player'ın tüm hataları (medya, yayın, reklam, altyazı) — her zaman tutulur; bkz. `errorLog`. */
    private readonly log = new ErrorLog();
    /** Son basılan işaretçi türü — sağ tık menüsü yalnızca fareyle (dokunmatikte uzun basma gesture'a ait). */
    private lastPointerType = 'mouse';
    /** options.tapGestures kuruluysa (plugins/tap-gestures). */
    private tapGestures: TapGestures | null = null;
    /** Dokunmadan sonra tarayıcının ürettiği uyumluluk mouse olayları ikinci bir dokunuş sayılmasın. */
    private lastTouchEndAt = 0;
    /** Video alanı boyutu değişince merkez play butonunun yerini yeniden hesaplar. */
    private centerPlayObserver: ResizeObserver | null = null;
    private tapToPlay: 'auto' | boolean = 'auto';
    private adsController: AdsController | null = null;
    private gestureControls: GestureControls | null = null;
    private loopSection: LoopSection | null = null;
    private audioStage: AudioStage | null = null;
    /** Kalite kilidi (rewardedUnlock eklentisi) — kilitliyse yüksek kaliteler menüde kilitli, HLS'te üst sınır var. */
    private qualityGate: { isLocked(height: number | null): boolean; requestUnlock(): void } | null = null;
    private rewardedUnlock: import('./plugins/rewarded').RewardedUnlock | null = null;
    private sponsorship: import('./plugins/sponsorship').SponsorshipLayer | null = null;
    /** Son uygulanan MP4 kaynak listesi ve seçili etiket — kilit açılınca menü yeniden kurulur. */
    /** Çalan biçim grubunun kaynakları (kalite menüsü bunlar) — bkz. `sourceGroups`. */
    private currentSources: HopeSourceOption[] = [];
    /** `sources` biçime göre gruplu, `sourcePriority` sırasıyla; ölümcül hatada sıradakine geçilir. */
    private sourceGroups: SourceGroup[] = [];
    private activeGroup = 0;
    /** Sıradaki gruba geçiş başladı — aynı arızanın ikinci hata olayı hata ekranı açmasın. */
    private fallbackPending = false;
    /** hls.js ölümcül hatasının MediaError karşılığı (video.error oluşmaz) — hp:sourcefallback detayı için. */
    private streamErrorCode: number | undefined;
    private activeSourceLabel = '';
    private lastHlsLevels: HlsQualityLevel[] = [];
    private lastHlsActive = -1;
    /** options.audio — kapak + plak sahnesi, kontroller hep görünür, tam ekran yok. */
    private audioMode = false;
    /** Tarayıcı içi tam ekran açıkken çıkış fonksiyonu (plugins/browser-fullscreen). */
    private browserFullscreen: (() => void) | null = null;
    private inViewAutoplay: InViewAutoplay | null = null;
    private unregisterSticky: StickyUnregister | null = null;
    private playlistRunner: PlaylistRunner | null = null;
    private hopeStory: HopeStory | null = null;
    private markProgress: MarkProgress | null = null;
    private segments: Segments | null = null;
    private spriteThumbnails: SpriteThumbnails | null = null;
    private countdownScreen: CountdownScreen | null = null;
    private ageGate: AgeGate | null = null;
    private geoChecker: GeoChecker | null = null;
    private redirectScreen: RedirectScreen | null = null;
    private redirectKey = '';
    private transcript: Transcript | null = null;
    private transcriptKey = '';
    private heatmap: Heatmap | null = null;
    private heatmapKey = '';
    private docPip: DocumentPip | null = null;
    private docPipOptions: import('./types').DocumentPipOptions | null = null;
    private interactive: Interactive | null = null;
    private interactiveKey = '';
    private multiview: Multiview | null = null;
    private multiviewKey = '';
    private share: Share | null = null;
    private shareKey = '';
    private review: Review | null = null;
    private reviewKey = '';
    private reconnect: Reconnect | null = null;
    private reconnectOpts: import('./types').ReconnectOptions | null = {};
    private reconnectLoading = false;
    private audioDescription: AudioDescription | null = null;
    private audioDescriptionKey = '';
    private privacyKey = '';
    private offPrivacy: (() => void) | null = null;
    private disconnectCmp: (() => void) | null = null;
    /** 1.8 eklentileri (ödeme duvarı, klip, eğitim modu…) — biri açılınca indirilir. */
    private engagement: EngagementController | null = null;
    /** Eklentileri çalıştıran taraf — yalnızca bir eklenti kullanılınca indirilir (plugin-api/PluginHost). */
    private pluginHost: PluginHost | null = null;
    /** Seçenekler uygulanırken eklenti senkronu bitince çözülür (reklam tag dönüşümü bekler). */
    private settlePlugins: () => void = () => {};
    private pluginsSettled = new Promise<void>((r) => (this.settlePlugins = r));
    /** `player.use()` ile çalışırken eklenenler. */
    private readonly runtimePlugins: PluginEntry[] = [];
    private offGlobalPlugins: (() => void) | null = null;
    private localeLabels: HopePlayerOptions['labels'];
    /** Eklenti metinleri yüklenince sözlük tamamlanır (eklentiler ana pakete metin taşımaz). */
    private offLocaleStrings: (() => void) | null = null;
    private accessibility: Accessibility | null = null;
    private accessibilityKey = '';
    private playbackHistory: PlaybackHistory | null = null;
    private qoeTracker: QoeTracker | null = null;
    private analyticsKey = '';
    private historyKey = '';
    private qrResume: QrResume | null = null;
    private pauseAd: PauseAd | null = null;
    private adTriggers: AdTriggers | null = null;
    private castController: CastController | null = null;
    /** İçerik Chromecast'te oynuyor (player kumanda) — yerel reklam / otomatik oynatma devre dışı. */
    private casting = false;
    private dubbing: Dubbing | null = null;
    /** Kurulu dublaj menüsünün seçenekleri (değişince yeniden kurulur). */
    private dubbingKey = '';
    /** Seçili dublaj dili (null = varsayılan); seçenekler yeniden uygulansa da korunur. */
    private dubbingIndex: number | null = null;
    /** Son uygulanan seçenekler — dublaj geçişi kaynak listesini buradan kurar. */
    private playOptions: HopePlayerOptions = {};
    private liveWallClock: LiveWallClock | null = null;
    private daiController: DaiController | null = null;
    private readonly instanceKey: string;

    private subtitleTracks: AttachedTrack[] = [];
    /** Altyazı seçiminin tek giriş noktası — iOS native tam ekrandan dönüşte de kullanılır. */
    private selectCaption: ((label: string | null) => void) | null = null;
    /** `applyOptions()`'ta aktif bir altyazı track'i seçiliyken `true` — dil değişince Boyut/Konum görünümünü tazelemek için. */
    private captionTrackActive = false;
    /** `options.subtitles` izleri. */
    private optionTracks: AttachedTrack[] = [];
    /** Yayının izleri: hls.js'ten (havuzda, `sub:`/`cc:`) ya da tarayıcının native HLS in-band izleri (`native:`). */
    private streamTracks: (AttachedTrack & { id: string })[] = [];
    /** hls.js aynı cue'yu (seek sonrası) yeniden gönderebilir — iz başına eklenenler. */
    private streamCueKeys = new Map<TextTrack, Set<string>>();
    /** Seçili altyazı — yayın izleri sonradan gelince seçim korunur. */
    private activeCaptionLabel: string | null = null;
    private streamAudio: { tracks: StreamAudioTrack[]; active: number } = { tracks: [], active: -1 };
    /** Kapı (geri sayım / yaş) açıkken ertelenen init'in en güncel options'ı — ilk tamamlanma tüketir, init bir kez koşar. */
    private pendingPlaybackOptions: HopePlayerOptions | null = null;
    /**
     * countdownScreen gibi alanlar yalnızca .options ile gelir. connectedCallback'teki ilk (options'suz) geçiş chrome'u
     * bir an açıp player'ı gösteriyordu; 'boot' bloklayıcısı gerçek options gelene kadar bekletir.
     */
    private bootResolved = false;
    private bootGraceTimer: ReturnType<typeof setTimeout> | null = null;
    /**
     * Son uygulanan `.options` nesnesi + attribute'lar. `.options` element sayfaya eklenmeden önce verilince
     * connectedCallback AYNI seçenekleri yeniden uyguluyordu; değişen bir şey yoksa bu ikinci geçiş atlanır.
     */
    private lastSynced: { options: HopePlayerOptions; attrs: string } | null = null;
    /**
     * applyOptions'ın asenkron kısmı (plugin kurulumu + kaynak yükleme) aynı anda tek kez çalışır. İki geçiş
     * üst üste binince `!this.adsController` gibi kontroller ikisinde de geçiyor, plugin (ör. IMA) iki kez kuruluyordu.
     * Çalışırken gelen seçenekler bekletilir; bitince yalnızca en sonuncusu uygulanır.
     */
    private pluginApplyRun: Promise<void> | null = null;
    private pendingPluginOptions: HopePlayerOptions | null = null;
    private _options: HopePlayerOptions = {};
    private hideTimer: ReturnType<typeof setTimeout> | null = null;
    private cursorTimer: ReturnType<typeof setTimeout> | null = null;
    /** null = imleç hiç gizlenmez (options.cursorHideDelayMs: false). */
    private cursorHideDelayMs: number | null = DEFAULT_CURSOR_HIDE_DELAY_MS;
    /** Fare kontrollerin (buton/seek bar) üzerinde mi — üzerindeyken otomatik gizlenmez; videonun üstünde hareketsizse gizlenir. */
    private pointerOverControls = false;
    /** Kalite menüsünde şu an HLS seviyeleri mi var (kaynak değişince temizlemek için). */
    private hlsQualitiesShown = false;
    /** Son uygulanan options.showRemainingTime — bkz. applyOptions. */
    private appliedShowRemaining: boolean | undefined;
    private autoHideDelayMs = DEFAULT_AUTO_HIDE_DELAY_MS;
    private tapCandidate = false;
    private tapStartX = 0;
    private tapStartY = 0;
    /** Tüm UI'ın paylaştığı tek, mutable sözlük — dil değişince referans değil alanlar güncellenir. */
    private readonly i18n: HopeLocaleStrings = createLocaleStrings('tr');
    /** IMA SDK'nın kendi ad-UI dili (skip butonu/sayaç metni) de aynı dili takip etsin diye — bkz. plugins/ads/AdsController. */
    private localeCode = 'tr';

    constructor() {
        super();
        injectIconFont();
        this.root = this.attachShadow({ mode: 'open' });

        // Tek ayrıştırılan, tüm player'larda paylaşılan stil (bkz. utils/plugin-style).
        adoptRootStyle(this.root, tailwindCss);

        const wrapper = document.createElement('div');
        // Tam ekranda yüksekliği zincirlemek için sınıflı (tailwind.css `:host(:fullscreen) .hp-root`).
        wrapper.className = 'hp-root';
        wrapper.innerHTML = TEMPLATE;
        this.root.appendChild(wrapper);

        this.videoArea = this.root.querySelector('.video-area')!;
        this.videoEl = this.root.querySelector('video')!;
        this.adLayerEl = this.root.querySelector('[part="ad-layer"]')!;
        this.instanceKey = `hp-${Math.random().toString(36).slice(2, 10)}`;
        this.mediaEvents = new MediaEvents(this, this.videoEl, {
            isAdActive: () => this.isAdPlaying(),
            segments: () => this._options.segments,
        });

        this.prerollGate = new PrerollGate(this.videoEl);
        this.prerollGate.onWaitChange = (waiting) => this.onPrerollWaitChange(waiting);
        this.videoEl.addEventListener('error', this.onMediaError);
        this.videoEl.addEventListener('durationchange', this.onDurationForReconnect);
        this.videoEl.addEventListener('hp-internal:subtitle-error', this.onSubtitleError);
        for (const ev of ['enterpictureinpicture', 'leavepictureinpicture'] as const) {
            this.videoEl.addEventListener(ev, () =>
                this.dispatchEvent(new CustomEvent('hp:pip', { detail: { state: ev === 'enterpictureinpicture' ? 'enter' : 'exit', mode: 'native' } }))
            );
        }

        this.loadingSpinner = new LoadingSpinner(this.videoEl);
        this.root.querySelector('.media-layer')!.appendChild(this.loadingSpinner.el);

        this.errorScreen = new ErrorScreen(this.videoEl, this.i18n);
        this.errorScreen.setOnRetry(() => void this.retrySource());
        // hp:error yalnızca kullanıcı hatayı gerçekten görünce — kurtarılan hatalar (yedek kaynak, native → hls.js) sayılmaz.
        this.errorScreen.setOnShown(({ code, message }) => this.dispatchEvent(new CustomEvent('hp:error', { detail: { message, code } })));
        // Chrome'un (z-20) üstünde — merkez play butonu ve kontroller hata ekranına binmesin.
        this.videoArea.appendChild(this.errorScreen.el);

        this.centerPlayButton = document.createElement('button');
        this.centerPlayButton.type = 'button';
        this.centerPlayButton.setAttribute('part', 'center-play-button');
        this.centerPlayButton.setAttribute('aria-label', this.i18n.play);
        // Tıklama alanı tüm video alanı; görsel olarak yalnızca ortadaki yuvarlak buton.
        this.centerPlayButton.className =
            'hp-center-play hp:absolute hp:inset-0 hp:flex hp:items-center hp:justify-center hp:bg-transparent hp:border-0 hp:cursor-pointer hp:text-on-surface hp:transition-opacity';
        const centerChip = document.createElement('span');
        centerChip.className = 'hp-chip hp:flex hp:items-center hp:justify-center hp:w-16 hp:h-16';
        // .hp-chip'in kendi --hp-chip-radius'u rounded-full utility'sini ezer
        // (bkz. VolumePanel'deki aynı not) — tam daire için inline override.
        centerChip.style.borderRadius = '9999px';
        centerChip.appendChild(createIcon('play', 'hp:text-2xl'));
        this.centerPlayButton.appendChild(centerChip);
        this.centerPlayButton.addEventListener('click', (e) => {
            const play = (): void => {
                if (this.videoEl.paused) void this.videoEl.play();
            };
            const pointer = this.lastPointerType === 'pen' ? 'pen' : this.lastPointerType === 'touch' ? 'touch' : null;
            // Duraklatılmışken bu buton tüm alanı kaplar; yuvarlak butonun DIŞINA dokunmak "videoya dokunmak" sayılır.
            const onChip = e.composedPath().includes(centerChip);
            const single = onChip ? play : (): void => this.onBackgroundTap(pointer ?? 'mouse', play);
            // Dokunuşlar çift dokunma hareketlerinden (tapGestures) geçsin.
            if (pointer && this.tapGestures?.handleTap(e.clientX, pointer, single)) return;
            single();
        });
        this.videoArea.appendChild(this.centerPlayButton);
        // İzleyici oynatınca ortada büyüyüp sönen oynat ikonu (duraklatınca ortadaki buton zaten "pop" ile gelir).
        this.flashEl = document.createElement('div');
        this.flashEl.className = 'hp-flash';
        this.flashEl.setAttribute('part', 'play-flash');
        this.flashEl.setAttribute('aria-hidden', 'true');
        const flashChip = document.createElement('span');
        flashChip.className = 'hp-chip';
        flashChip.appendChild(createIcon('play'));
        this.flashEl.appendChild(flashChip);
        this.videoArea.appendChild(this.flashEl);
        // Bildirim yalnızca izleyicinin hareketiyle (otomatik oynatmada değil).
        const markInput = (): void => {
            this.lastUserInputAt = performance.now();
        };
        this.addEventListener('pointerdown', markInput, true);
        this.addEventListener('keydown', markInput, true);
        // Kompakt düzen ControlBar'ın kendi ResizeObserver'ında değişiyor — bir kare sonra ölç.
        this.centerPlayObserver = new ResizeObserver(() => requestAnimationFrame(() => this.layoutCenterPlay()));
        this.centerPlayObserver.observe(this.videoArea);

        this.chromeEl = document.createElement('div');
        // pointer-events-none: tüm video alanını kaplıyor; açık olsaydı alttaki video/reklam tıklamalarını yutardı.
        this.chromeEl.className = 'hp-chrome hp:absolute hp:inset-0 hp:z-20 hp:pointer-events-none';
        this.videoArea.appendChild(this.chromeEl);

        this.sourceManager = new SourceManager(this.videoEl, {
            onChaptersUrl: (url) => {
                this.streamChapters = url;
                void this.syncChapters();
            },
            onLevelsChanged: this.onHlsLevelsChanged,
            // Çözünürlüğü bildirilmeyen (RESOLUTION'sız) seviyede "0p" gibi anlamsız bir kalite bildirilmez.
            onRendition: ({ height, bitrate }, auto) => {
                if (height > 0) this.dispatchEvent(new CustomEvent('hp:qualitychange', { detail: { label: `${height}p`, auto, height, bitrate } }));
            },
            onSourceLoad: (src, format) => {
                this.scte35Tracker?.reset();
                if (this.streamChapters) {
                    this.streamChapters = null;
                    void this.syncChapters();
                }
                this.dispatchEvent(new CustomEvent('hp:sourcechange', { detail: { src, format } }));
            },
            onAudioTracksChanged: this.onStreamAudioTracks,
            onTextTracksFound: this.onStreamTextTracks,
            onCues: this.onStreamCues,
            onFatalError: (kind) => {
                const code = kind === 'drm' ? 5 : kind === 'unsupported' ? 4 : kind === 'network' ? 2 : 3;
                this.streamErrorCode = code;
                this.errorScreen.showStreamError(code);
            },
            onStreamError: (e) =>
                this.log.add({
                    source: 'stream',
                    message: `${e.type}: ${e.details}`,
                    fatal: e.fatal,
                    details: { url: e.url, httpStatus: e.httpStatus, reason: e.reason, engine: e.engine ?? 'hls.js' },
                }),
        });
        // Her ölümcül hata (video.error ve hls.js) buradan geçer: sıradaki biçim grubuna geçilecekse ekran açılmaz.
        this.errorScreen.setShouldShow(() => !this.sourceManager.isRecovering() && !this.reconnectHandles() && !this.tryNextSourceGroup());

        this.controlBar = new ControlBar(
            this.videoEl,
            DEFAULT_PLAYBACK_RATES,
            {
                onRequestFullscreen: () => this.requestFullscreenCompat(),
                liveSyncPosition: () => this.sourceManager.hlsInstance?.liveSyncPosition ?? null,
                onLiveState: (atLiveEdge, behind) => this.dispatchEvent(new CustomEvent('hp:live', { detail: { atLiveEdge, behind } })),
                onExitFullscreen: () => this.exitFullscreenCompat(),
                isFullscreen: () => this.isFullscreenActive(),
                // adsController sonradan kurulur — closure'lar her çağrıda güncel this.adsController'ı okur.
                isAdActive: () => this.isAdPlaying(),
                interceptTogglePlay: () => this.cancelPrerollWait(),
                onLoadingChange: (loading) => this.onLoadingChange(loading),
                onTogglePip: () => this.toggleDocPip(),
                adTogglePlay: () => this.adsController?.toggleAdPlayPause(),
                adIsPaused: () => this.adsController?.isAdPaused() ?? true,
                adVolume: {
                    isAdActive: () => this.isAdPlaying(),
                    getVolume: () => this.adsController?.getAdVolume() ?? 1,
                    setVolume: (v) => this.adsController?.setAdVolume(v),
                    toggleMute: () => this.adsController?.toggleAdMute(),
                },
            },
            this.i18n
        );
        this.chromeEl.appendChild(this.controlBar.el);
        // İlerleme çubuğu sürüklenirken `data-scrubbing`: eklentiler bu sıradaki duraklatmayı yok sayar.
        this.controlBar.seekBar.onScrubChange = (on) => {
            this.toggleAttribute('data-scrubbing', on);
            // Sürüklerken kontroller açık kalır; bitince (oynuyorsa) normal gizleme sayacı başlar.
            if (on && this.hideTimer) clearTimeout(this.hideTimer);
            else if (!on && !this.videoEl.paused && !this.isChromeBlocked) this.scheduleAutoHide();
        };
        // Kompakt (küçük player) düzende sağ grubun taşındığı üst bar — chrome'la birlikte otomatik gizlenir.
        this.chromeEl.appendChild(this.controlBar.topEl);
        // "Sesi aç" rozeti chrome'un DIŞINDA: kontroller gizlense de sessiz videoda görünür kalmalı.
        this.videoArea.appendChild(this.controlBar.volumePanel.unmuteBadge);

        // z-index: video < caption(5) < ad-layer(10) < chrome(20) — reklam altyazıyı kendiliğinden örter.
        this.captionRenderer = new CaptionRenderer(this.videoEl, this.videoArea, this.controlBar.seekBar.el, this.i18n);
        this.videoArea.appendChild(this.captionRenderer.layerEl);

        this.keyboard = new KeyboardController(this, this.videoEl, () =>
            this.isFullscreenActive() ? this.exitFullscreenCompat() : this.requestFullscreenCompat()
        );

        // Tek bir delegasyon dinleyicisi, TÜM butonlar için (bkz. Tooltip.ts'teki
        // mimari not) — videoArea zaten position:relative (bkz. tailwind.css),
        // bu yüzden tooltip'in konum hesaplaması bu kapsayıcıya göre doğru çalışır.
        this.tooltip = new TooltipController(this.videoArea);

        this.contextMenu = new ContextMenu(this.videoArea);
        this.seekFeedback = new SeekFeedback(this.i18n);
        this.videoArea.appendChild(this.seekFeedback.el);
        this.controlBar.onSkip = (delta) => this.seekFeedback.show(delta);
        this.keyboard.onSeek = (delta) => this.seekFeedback.show(delta);
        this.keyboard.interceptTogglePlay = () => this.cancelPrerollWait();
        this.keyboard.onToggleCaptions = () => this.toggleCaptions();
        this.keyboard.onTogglePip = () => {
            if (!document.pictureInPictureEnabled && !this.docPipOptions) return false;
            this.togglePip();
            return true;
        };
        this.keyboard.onJump = (time) => this.announcePosition(time);
        this.keyboard.onHotkeysChange = () => this.syncShortcuts();
        this.controlBar.onMobileChange = () => void this.syncTapGestures();
        this.syncShortcuts();
        this.controlBar.onCaptionsToggle = () => void this.toggleCaptions();
        // Üst çubuk / buton satırı sonradan dolabiliyor (kompakta geçiş, dil dosyası) — onlar değişince de yeniden ölç.
        this.centerPlayObserver.observe(this.controlBar.topEl);
        this.centerPlayObserver.observe(this.controlBar.bottomRow);
        this.controlBar.seekBar.onKeyboardSeek = (delta) => this.seekFeedback.show(delta);

        // 'boot': gerçek `.options` (ör. countdownScreen) gelene kadar chrome
        // HİÇ görünmesin diye — bkz. `bootResolved` alanındaki mimari not.
        this.blockChrome('boot');
    }

    connectedCallback(): void {
        this.offGlobalPlugins ??= onGlobalPluginsChange(() => void this.syncPlugins());
        this.offLocaleStrings ??= onLocaleStrings(() => applyLocale(this.i18n, this.localeCode, this.localeLabels));
        // tabIndex constructor'da değil burada: tabindex attribute'una yansır ve Custom Elements spec'i
        // constructor'da attribute eklemeyi yasaklar (createElement "must not have attributes" hatası).
        // `tabindex` verilmemişse 0 — `this.tabIndex || 0` YAZILMAMALI: attribute'suz öğede tabIndex -1 döner (truthy),
        // host -1 kalır ve negatif tabindex'li shadow host'un içi Tab sırasından tamamen çıkar (kontrollere klavyeyle
        // ulaşılamıyordu). Sayfanın kendi verdiği değere (ör. -1) dokunulmaz.
        if (!this.hasAttribute('tabindex')) this.tabIndex = 0;

        this.syncFromAttributes();
        this.wireA11y();

        // Yalnızca HTML attribute'larıyla kullanım için güvenlik ağı — .options set edilirse bu zamanlayıcı iptal edilir.
        if (!this.bootResolved) {
            this.bootGraceTimer = setTimeout(() => {
                this.bootGraceTimer = null;
                if (!this.bootResolved) {
                    this.bootResolved = true;
                    this.syncFromAttributes();
                }
            }, 80);
        }

        // Bağlıyken dinleyiciler — ayrılınca tek abort() ile kalkar.
        this.connAbort?.abort();
        const { signal } = (this.connAbort = new AbortController());
        this.videoEl.addEventListener('play', this.onPlay, { signal });
        this.videoEl.addEventListener('pause', this.onPause, { signal });
        this.videoEl.addEventListener('ended', this.onEnded, { signal });
        this.videoEl.addEventListener('ratechange', this.onRateChange, { signal });
        this.mediaEvents.attach();
        this.addEventListener('pointermove', this.onPointerMove, { signal });
        this.addEventListener('pointerleave', this.onPointerLeave, { signal });
        this.addEventListener('pointerdown', this.onPointerDownFocus, { signal });
        document.addEventListener('fullscreenchange', this.onFullscreenChange, { signal });
        document.addEventListener('webkitfullscreenchange', this.onFullscreenChange, { signal });
        // iPhone video tam ekranı (webkitEnterFullscreen) kendi olaylarını yayınlar.
        this.videoEl.addEventListener('webkitbeginfullscreen', this.onFullscreenChange, { signal });
        this.videoEl.addEventListener('webkitendfullscreen', this.onFullscreenChange, { signal });
        this.addEventListener('contextmenu', this.onContextMenu, { signal });
        this.addEventListener('pointerdown', this.onPointerTypeTrack, { capture: true, signal });
        // Safari native HLS manifest altyazılarını kendisi textTracks'e ekler — menüye bunları da al.
        this.videoEl.textTracks.addEventListener('addtrack', this.onNativeTextTracksChanged, { signal });
        this.videoEl.textTracks.addEventListener('removetrack', this.onNativeTextTracksChanged, { signal });
        // Ayarlar menüsü açıkken kontroller gizlenmesin (mobilde menü de onlarla kayboluyordu).
        this.controlBar.settingsMenu.onOpenChange = (open) => {
            if (open && this.hideTimer) clearTimeout(this.hideTimer);
            if (!open) this.scheduleAutoHide();
            this.tooltip.recheckOcclusion();
        };
        // Açık menüyle çakışan tooltip menünün "altında" kalır (gösterilmez).
        this.tooltip.setOcclusionCheck((r) => {
            const p = this.controlBar.settingsMenu.panelRect;
            return !!p && r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top;
        });

        // "Ekrana dokun → oynat/duraklat": doğrudan videoEl'e bağlı, kontrol çubuğu tıklamaları tetiklemez.
        this.videoEl.addEventListener('mousedown', this.onVideoPressStart, { signal });
        this.videoEl.addEventListener('mouseup', this.onVideoPressEnd, { signal });
        this.videoEl.addEventListener('mouseleave', this.onVideoPressCancel, { signal });
        this.videoEl.addEventListener('touchstart', this.onVideoPressStart, { passive: true, signal });
        this.videoEl.addEventListener('touchend', this.onVideoPressEnd, { signal });
        this.videoEl.addEventListener('touchcancel', this.onVideoPressCancel, { signal });
        // iOS Safari :active basma geri bildirimini yalnızca touchstart dinleyicisi varsa uygular.
        this.videoArea.addEventListener('touchstart', noop, { passive: true });

        // Bir mikro görev sonra: `import '@hopeplayer/core'` element'i senkron upgrade ediyor — hemen ardından
        // `addEventListener('hp:ready', …)` ekleyen sayfa (README örneği) olayı eskiden kaçırıyordu. Önceden bağlanan
        // dinleyiciler (React / Vue wrapper'ları) olayı yine alır.
        queueMicrotask(() => {
            if (this.isConnected) this.dispatchEvent(new CustomEvent('hp:ready'));
        });
    }

    disconnectedCallback(): void {
        this.a11yAbort?.abort();
        this.a11yAbort = null;
        this.announcements?.destroy();
        this.announcements = null;
        this.announcing = null;
        this.centerPlayObserver?.disconnect();
        this.showCursor();
        this.miniProgress?.destroy();
        this.miniProgress = null;
        this.connAbort?.abort();
        this.connAbort = null;
        this.mediaEvents.detach();
        this.controlBar.settingsMenu.onOpenChange = null;
        this.browserFullscreen?.();
        this.controlBar.destroy();
        this.captionRenderer.destroy();
        this.keyboard.destroy();
        this.tooltip.destroy();
        this.loadingSpinner.destroy();
        this.errorScreen.destroy();
        this.seekFeedback.destroy();
        this.contextMenu.destroy();
        this.statsPanel?.destroy();
        this.debugPanel?.destroy();
        this.videoEl.removeEventListener('error', this.onMediaError);
        this.videoEl.removeEventListener('durationchange', this.onDurationForReconnect);
        this.videoEl.removeEventListener('hp-internal:subtitle-error', this.onSubtitleError);
        this.tapGestures?.destroy();
        this.sourceManager.destroy();
        this.adsController?.destroy();
        this.gestureControls?.destroy();
        this.loopSection?.destroy();
        this.audioStage?.destroy();
        this.audioStage = null;
        this.rewardedUnlock?.destroy();
        this.rewardedUnlock = null;
        this.sponsorship?.destroy();
        this.sponsorship = null;
        this.adTriggers?.destroy();
        this.adTriggers = null;
        this.castController?.destroy();
        this.castController = null;
        this.inViewAutoplay?.destroy();
        this.unregisterSticky?.();
        this.playlistRunner?.destroy();
        this.hopeStory?.destroy();
        this.markProgress?.destroy();
        this.segments?.destroy();
        this.spriteThumbnails?.destroy();
        this.countdownScreen?.destroy();
        this.ageGate?.destroy();
        this.geoChecker?.destroy();
        this.redirectScreen?.destroy();
        this.transcript?.destroy();
        this.heatmap?.destroy();
        this.docPip?.destroy();
        this.interactive?.destroy();
        this.multiview?.destroy();
        this.share?.destroy();
        this.review?.destroy();
        this.reconnect?.destroy();
        this.reconnect = null;
        this.audioDescription?.destroy();
        this.engagement?.destroy();
        this.engagement = null;
        this.offPrivacy?.();
        this.offPrivacy = null;
        this.disconnectCmp?.();
        this.disconnectCmp = null;
        this.privacyKey = '';
        this.pluginHost?.destroy();
        this.pluginHost = null;
        this.offGlobalPlugins?.();
        this.offGlobalPlugins = null;
        this.offLocaleStrings?.();
        this.offLocaleStrings = null;
        this.accessibility?.destroy();
        this.accessibility = null;
        this.accessibilityKey = '';
        this.playbackHistory?.destroy();
        this.playbackHistory = null;
        this.historyKey = '';
        this.qoeTracker?.destroy();
        this.qoeTracker = null;
        this.analyticsKey = '';
        this.qrResume?.destroy();
        this.pauseAd?.destroy();
        this.pauseAd = null;
        this.dubbing?.destroy();
        this.dubbing = null;
        this.dubbingKey = '';
        this.liveWallClock?.destroy();
        this.daiController?.destroy();
        this.prerollGate.release(false);
        if (this.hideTimer) clearTimeout(this.hideTimer);
        if (this.bootGraceTimer) clearTimeout(this.bootGraceTimer);
        // Tekrar sayfaya eklenirse seçenekler baştan uygulansın.
        this.lastSynced = null;
    }

    /** Reklam/consent-farkında plugin'lerin (gesture/sticky/in-view-autoplay) ortak sorgusu. */
    isAdPlaying(): boolean {
        return this.chromeBlockers.has('ads');
    }

    attributeChangedCallback(): void {
        this.syncFromAttributes();
    }

    get options(): HopePlayerOptions {
        return this._options;
    }

    set options(value: HopePlayerOptions) {
        this._options = value ?? {};
        // Attribute'larla birleştir — aksi halde theme alanı olmayan bir .options ataması attribute'tan gelen temayı silerdi.
        if (this.bootGraceTimer) {
            clearTimeout(this.bootGraceTimer);
            this.bootGraceTimer = null;
        }
        this.bootResolved = true;
        // Açık atama her zaman uygulanır (aynı nesne değiştirilip yeniden atanmış olabilir).
        this.lastSynced = null;
        this.syncFromAttributes();
    }

    play(): Promise<void> {
        // Preroll bekleniyorsa istek kapıda tutulur; reklam (ya da reklamsız içerik) kapı açılınca başlar.
        if (this.prerollGate.interceptPlay()) return Promise.resolve();
        return this.videoEl.play();
    }

    pause(): void {
        this.videoEl.pause();
    }

    // ── Okuma / kontrol API'si (içerik videosu) ──

    /** Oynatma konumu (sn); atanırsa o saniyeye sarar. */
    get currentTime(): number {
        return this.videoEl.currentTime;
    }
    set currentTime(value: number) {
        if (Number.isFinite(value)) this.videoEl.currentTime = Math.max(0, value);
    }
    /** Süre (sn); canlıda Infinity, yüklenmeden NaN. */
    get duration(): number {
        return this.videoEl.duration;
    }
    get paused(): boolean {
        return this.videoEl.paused;
    }
    get ended(): boolean {
        return this.videoEl.ended;
    }
    get buffered(): TimeRanges {
        return this.videoEl.buffered;
    }
    /** Ses 0–1; kendi ses çubuğu da güncellenir. */
    get volume(): number {
        return this.videoEl.volume;
    }
    set volume(value: number) {
        if (Number.isFinite(value)) this.videoEl.volume = Math.min(1, Math.max(0, value));
    }
    get muted(): boolean {
        return this.videoEl.muted;
    }
    set muted(value: boolean) {
        this.videoEl.muted = !!value;
    }
    get playbackRate(): number {
        return this.videoEl.playbackRate;
    }
    set playbackRate(value: number) {
        if (Number.isFinite(value) && value > 0) this.videoEl.playbackRate = value;
    }

    /** Kalite menüsündeki seçenekler (`auto`: "Otomatik" satırı). */
    getQualities(): HopeQualityInfo[] {
        const { options, active } = this.controlBar.settingsMenu.qualityState;
        return options.map((q) => ({ label: q.label, active: q.label === active, locked: !!q.locked, auto: q.label === this.i18n.autoQuality }));
    }

    /** Kaliteyi seç: menüdeki etiket ("720p") ya da 'auto'. Bulunamaz ya da kilitliyse false. */
    setQuality(label: string): boolean {
        const { options } = this.controlBar.settingsMenu.qualityState;
        const q = options.find((o) => (label === 'auto' ? o.label === this.i18n.autoQuality : o.label === label));
        if (!q || q.locked) return false;
        q.onSelect();
        return true;
    }

    /** Altyazı izleri (`options.subtitles` + yayın izleri). */
    getSubtitles(): HopeSubtitleInfo[] {
        return this.subtitleTracks.map(({ label, track }) => ({ label, srclang: track.language || undefined, active: label === this.activeCaptionLabel }));
    }

    /** Altyazıyı seç: etiket ya da dil kodu; null kapatır. Bulunamazsa false. */
    setSubtitle(labelOrLang: string | null): boolean {
        if (!this.selectCaption) return labelOrLang === null;
        if (labelOrLang === null) {
            this.selectCaption(null);
            return true;
        }
        const t = this.subtitleTracks.find((x) => x.label === labelOrLang) ?? this.subtitleTracks.find((x) => x.track.language === labelOrLang);
        if (!t) return false;
        this.selectCaption(t.label);
        return true;
    }

    /** Dublaj dilini seç: sıra numarası ya da `srclang`. Bulunamazsa false. */
    setDubbing(indexOrLang: number | string): boolean {
        const tracks = this.playOptions.dubbing?.tracks;
        if (!tracks?.length) return false;
        const index = typeof indexOrLang === 'number' ? indexOrLang : tracks.findIndex((t) => t.srclang === indexOrLang);
        if (!tracks[index] || !this.dubbing) return false;
        this.dubbing.select(index);
        return true;
    }

    /** Tam ekran (iPhone'da `fullscreenMode`'a göre). Not: öğenin kendi requestFullscreen()'i değil. */
    enterFullscreen(): void {
        if (!this.isFullscreenActive()) this.requestFullscreenCompat();
    }
    exitFullscreen(): void {
        if (this.isFullscreenActive()) this.exitFullscreenCompat();
    }
    toggleFullscreen(): void {
        if (this.isFullscreenActive()) this.exitFullscreenCompat();
        else this.requestFullscreenCompat();
    }
    get isFullscreen(): boolean {
        return this.isFullscreenActive();
    }

    /** Kaynak yüklenmeden önce kurulur — ilk oynatma ölçülsün. */
    private async applyAnalytics(options: HopePlayerOptions): Promise<void> {
        const key = options.analytics ? JSON.stringify(options.analytics) : '';
        if (key === this.analyticsKey) return;
        this.analyticsKey = key;
        this.qoeTracker?.destroy();
        this.qoeTracker = null;
        if (!options.analytics) return;
        const { installAnalytics } = await import('./plugins/analytics');
        if (this.analyticsKey !== key) return;
        this.qoeTracker = installAnalytics(
            {
                hostEl: this,
                videoEl: this.videoEl,
                currentSrc: () => this.sourceManager.currentSrc,
                isAdActive: () => this.isAdPlaying(),
                currentLevel: () => this.sourceManager.currentLevel(),
                engine: () => this.sourceManager.engine.engine,
                isFullscreen: () => this.isFullscreenActive(),
                playerId: () => this._options.id,
                sessionId: () => this.sourceManager.sessionId,
            },
            options.analytics === true ? {} : options.analytics
        );
    }

    /** Oturumun deneyim (QoE) ölçümleri — `options.analytics` kapalıysa null. */
    get qoe(): HopeQoeMetrics | null {
        return this.qoeTracker?.metrics ?? null;
    }

    /** Şu anki oynatma yolu: `native` (MP4/WebM), `native-hls` (tarayıcının HLS'i), `hls.js` ya da `dash.js` — teşhis için. */
    get playbackEngine(): PlaybackEngineInfo {
        return this.sourceManager.engine;
    }

    /** Paket sürümü (ör. "1.0.4"). */
    static readonly version = HOPE_PLAYER_VERSION;

    /** Player'ın hata kaydı (medya, yayın, reklam, altyazı) — `options.debug` kapalıyken de tutulur. */
    get errorLog(): ErrorLog {
        return this.log;
    }

    /** Hata ayıklama penceresini aç (sağ tık menüsündeki "Hata ayıklama" ile aynı). */
    async showDebugLog(): Promise<void> {
        if (!this.debugPanel) {
            const { installDebugPanel } = await import('./plugins/debug');
            this.debugPanel ??= installDebugPanel({ containerEl: this.videoArea, i18n: this.i18n, log: this.log, version: HOPE_PLAYER_VERSION });
        }
        this.debugPanel.show();
    }

    private readonly onMediaError = (): void => {
        const err = this.videoEl.error;
        if (!err) return;
        const names: Record<number, string> = { 1: 'MEDIA_ERR_ABORTED', 2: 'MEDIA_ERR_NETWORK', 3: 'MEDIA_ERR_DECODE', 4: 'MEDIA_ERR_SRC_NOT_SUPPORTED' };
        const src = this.videoEl.currentSrc;
        this.log.add({
            source: 'media',
            message: err.message || names[err.code] || `MediaError ${err.code}`,
            // Ses aygıtı yok (Firefox): video sessiz oynamaya devam ediyor — kayda düşer ama ölümcül değil.
            fatal: !isAudioOutputError(err),
            details: { code: err.code, name: names[err.code], src: src && !src.startsWith('blob:') ? src : src ? `MediaSource (${this.sourceManager.engine.engine})` : undefined },
        });
    };

    private readonly onSubtitleError = (e: Event): void => {
        const d = (e as CustomEvent<{ src: string; message: string }>).detail;
        this.log.add({ source: 'subtitles', message: `Subtitle file could not be loaded: ${d.message}`, details: { src: d.src } });
    };

    /**
     * Açık reklam tetikleyici reklamını kapat (adTriggers). `layout: 'none'` kreatifleri kendi kodlarından çağırabilir:
     * `window.top.document.querySelector('hope-player').closeAdTrigger()`.
     */
    closeAdTrigger(): void {
        this.adTriggers?.close('user');
    }

    /** Teknik istatistik panelini aç/kapat (`force`: true = aç, false = kapat). Sağ tık menüsündeki "İstatistikler" ile aynı. */
    async toggleStats(force?: boolean): Promise<void> {
        if (!this.statsPanel) {
            if (force === false) return;
            const { installStats } = await import('./plugins/stats');
            this.statsPanel ??= installStats({
                videoEl: this.videoEl,
                containerEl: this.videoArea,
                i18n: this.i18n,
                version: HOPE_PLAYER_VERSION,
                getEngine: () => this.sourceManager.engine,
                getHls: () => this.sourceManager.hlsInstance,
            });
        }
        this.statsPanel.toggle(force);
    }

    private readonly onPointerTypeTrack = (e: PointerEvent): void => {
        this.lastPointerType = e.pointerType;
    };

    /** Sağ tık: tarayıcı menüsü yerine player adı + sürüm (options.contextMenu). */
    private readonly onContextMenu = (e: MouseEvent): void => {
        const config = this.contextMenuConfig;
        if (!config || this.lastPointerType !== 'mouse') return;
        e.preventDefault();
        this.contextMenu.show(e.clientX, e.clientY, [
            { label: 'HopeCorePlayer', meta: `v${HOPE_PLAYER_VERSION}` },
            ...(config.stats ? [{ label: this.i18n.statsTitle, onSelect: () => void this.toggleStats(true) }] : []),
            // Yalnızca debug açıkken ve kayıtlı bir hata varsa.
            ...(this.debugEnabled && this.log.entries.length
                ? [{ label: this.i18n.debugTitle, meta: String(this.log.entries.length), onSelect: () => void this.showDebugLog() }]
                : []),
        ]);
    };

    /** hls.js ile oynatılıyorsa hls.js instance'ı (olaylar, `bandwidthEstimate`, `levels`...); değilse `null`. */
    get hls(): Hls | null {
        return this.sourceManager.hlsInstance;
    }

    /** Eklenti ekler (sayfa yenilenene ya da `remove()` çağrılana kadar). */
    use<O>(plugin: HopePlugin<O> | PluginLoader, options?: O): PluginInstanceHandle {
        const entry: PluginEntry = [plugin, options];
        this.runtimePlugins.push(entry);
        void this.syncPlugins();
        return {
            name: typeof plugin === 'function' ? '' : plugin.name,
            remove: () => {
                const i = this.runtimePlugins.indexOf(entry);
                if (i < 0) return;
                this.runtimePlugins.splice(i, 1);
                void this.syncPlugins();
            },
        };
    }

    /** Eklentiyi sayfadaki tüm player'lara ekler. */
    static use<O>(plugin: HopePlugin<O> | PluginLoader, options?: O): () => void {
        return registerPlugin(plugin, options);
    }

    private async syncPlugins(): Promise<void> {
        try {
            await this.doSyncPlugins();
        } finally {
            this.settlePlugins();
        }
    }

    private markPluginsPending(): void {
        const prev = this.settlePlugins;
        this.pluginsSettled = new Promise<void>((r) => (this.settlePlugins = r));
        prev();
    }

    private async adTagTransform(url: string, type: 'preroll' | 'midroll' | 'postroll'): Promise<string> {
        const anyPlugins = !!this._options.plugins?.length || this.runtimePlugins.length > 0 || globalPluginEntries().length > 0;
        if (anyPlugins) await Promise.race([this.pluginsSettled, new Promise((r) => setTimeout(r, 2000))]);
        return this.pluginHost?.transformAdTag(url, type) ?? url;
    }

    private async doSyncPlugins(): Promise<void> {
        const o = this._options;
        const builtin: PluginEntry[] = o.skipSegments?.length ? [[() => import('./plugins/skip-segments').then((m) => m.skipSegmentsPlugin), o.skipSegments]] : [];
        const user: PluginEntry[] = [...globalPluginEntries(), ...(o.plugins ?? []), ...this.runtimePlugins];
        if (!builtin.length && !user.length && !this.pluginHost) return;
        if (!this.pluginHost) {
            const { PluginHost } = await import('./plugin-api/PluginHost');
            this.pluginHost ??= new PluginHost({
                element: this,
                video: this.videoEl,
                videoArea: this.videoArea,
                chromeEl: this.chromeEl,
                labels: this.i18n as unknown as Record<string, unknown>,
                locale: () => this._options.locale ?? 'tr',
                currentSrc: () => this.sourceManager.currentSrc,
                isAdPlaying: () => this.isAdPlaying(),
                blockAds: () => this.blockChrome('ads', 'hidden'),
                unblockAds: () => this.unblockChrome('ads'),
                isFullscreen: () => this.isFullscreenActive(),
                addControlButton: (btn, position, place) => this.controlBar.addPluginButton(btn, position, place),
                settings: {
                    registerToggle: (row) => this.controlBar.settingsMenu.registerToggle(row.key, row),
                    unregisterToggle: (key) => this.controlBar.settingsMenu.unregisterToggle(key),
                    registerSubmenu: (def) => this.controlBar.settingsMenu.registerSubmenu(def),
                    unregisterSubmenu: (key) => this.controlBar.settingsMenu.unregisterSubmenu(key),
                },
                log: (message, details) => this.log.add({ source: 'player', message, details }),
            });
        }
        await this.pluginHost.sync(builtin, user);
    }
    /** `options.qrResume` kuruluysa "telefonundan devam et" QR ekranını manuel göster (ör. entegratörün kendi "telefona gönder" butonu) — otomatik gösterim kuralları (minElapsed/minRemaining) burada uygulanmaz. */
    showQrResume(): void {
        this.qrResume?.show();
    }

    get showRemainingTime(): boolean {
        return this.controlBar.getShowRemaining();
    }

    set showRemainingTime(value: boolean) {
        this.controlBar.setShowRemaining(value);
    }

    toggleTimeDisplay(): void {
        this.controlBar.toggleTimeMode();
    }

    private syncFromAttributes(): void {
        const attrOptions: HopePlayerOptions = {
            src: this.getAttribute('src') ?? undefined,
            poster: this.getAttribute('poster') ?? undefined,
            autoplay: this.hasAttribute('autoplay'),
            muted: this.hasAttribute('muted'),
            loop: this.hasAttribute('loop'),
            theme: this.getAttribute('theme') ?? undefined,
            locale: this.getAttribute('locale') ?? undefined,
        };
        const attrs = JSON.stringify(attrOptions);
        if (this.bootResolved) {
            if (this.lastSynced?.options === this._options && this.lastSynced.attrs === attrs) return;
            this.lastSynced = { options: this._options, attrs };
        }
        this.setupPrivacy(this._options.privacy);
        void this.applyOptions({ ...attrOptions, ...this._options });
    }

    /** `privacy` değişince: başlangıç değerleri, CMP bağlantısı ve ilk yanıt beklemesi (reklam isteği bunu bekler). */
    private setupPrivacy(o: HopePlayerOptions['privacy']): void {
        const key = o ? JSON.stringify(o, (_k, v: unknown) => (typeof v === 'function' ? 'fn' : v)) : '';
        if (key === this.privacyKey) return;
        this.privacyKey = key;
        this.disconnectCmp?.();
        this.disconnectCmp = null;
        if (!o) return;
        this.listenPrivacy();
        setPrivacyPending(
            import('./plugins/privacy')
                .then((m) => m.startPrivacy(o, (off) => (this.privacyKey === key ? (this.disconnectCmp = off) : off())))
                .catch(() => undefined)
        );
    }

    private listenPrivacy(): void {
        this.offPrivacy ??= onPrivacyChange((state, source) => this.onPrivacyChanged(state, source));
    }

    /** Onay değişti: olay yayılır; reklam onayı geri çekilirse sayfa içi reklamlar kalkar, verilirse kurulur. */
    private onPrivacyChanged(state: Readonly<PrivacyState>, source: string): void {
        this.dispatchEvent(new CustomEvent('hp:privacy', { detail: { consent: { ...state }, source } }));
        const o = this._options;
        if (!state.ads) {
            this.pauseAd?.destroy();
            this.pauseAd = null;
            this.adTriggers?.destroy();
            this.adTriggers = null;
        } else if (this.isConnected) {
            if (o.ads && !this.adsController) void this.installAdsOnce(o);
            void this.applyAdTriggers(o);
        }
    }

    /** Gizlilik onayını değiştir (kendi onay sisteminiz) — yalnızca verilen alanlar; sayfadaki tüm player'lar etkilenir. */
    setPrivacy(consent: PrivacyConsent): void {
        this.listenPrivacy();
        updatePrivacy(consent ?? {}, 'api');
    }

    /** Geçerli gizlilik onayı. */
    getPrivacy(): PrivacyState {
        return { ...getPrivacy() };
    }

    private queuePluginApply(options: HopePlayerOptions): Promise<void> {
        this.pendingPluginOptions = options;
        if (!this.pluginApplyRun) {
            this.pluginApplyRun = (async () => {
                while (this.pendingPluginOptions) {
                    const next = this.pendingPluginOptions;
                    this.pendingPluginOptions = null;
                    try {
                        await this.applyPluginsAndPlayback(next);
                    } catch (err) {
                        console.error('[hope-player] options could not be applied:', err);
                    }
                }
            })().finally(() => {
                this.pluginApplyRun = null;
            });
        }
        return this.pluginApplyRun;
    }

    private async applyOptions(options: HopePlayerOptions): Promise<void> {
        this.markPluginsPending();
        if (options.poster) this.videoEl.poster = options.poster;
        // Cast sırasında yerel video kendiliğinden çalmasın (kaynak değişse bile) — CastController dönüşte geri yükler.
        if (!this.casting) this.videoEl.autoplay = !!options.autoplay;
        this.videoEl.muted = !!options.muted;
        this.videoEl.loop = !!options.loop;
        this.videoEl.preload = options.preload ?? 'metadata';
        // iOS: inline oynatma (aksi halde play() videoyu zorla tam ekrana alır). Eski iOS/WebView'lar için webkit- adı.
        this.videoEl.playsInline = true;
        this.videoEl.setAttribute('webkit-playsinline', '');
        this.autoHideDelayMs = options.autoHideDelayMs ?? DEFAULT_AUTO_HIDE_DELAY_MS;
        this.tapToPlay = options.tapToPlay ?? 'auto';
        this.cursorHideDelayMs = options.cursorHideDelayMs === false ? null : (options.cursorHideDelayMs ?? DEFAULT_CURSOR_HIDE_DELAY_MS);
        if (this.cursorHideDelayMs === null) this.showCursor();
        this.controlBar.settingsMenu.setQualityBadgeEnabled(options.qualityBadge !== false);
        // Eskiden okunmuyordu — menü hep varsayılan hızlarla kuruluyordu.
        this.controlBar.settingsMenu.setPlaybackRates(options.playbackRates ?? DEFAULT_PLAYBACK_RATES);
        this.controlBar.setLiveSeekBar(options.liveSeekBar !== false);
        this.controlBar.setOrder(options.controlsOrder ?? null);
        this.controlBar.setMobileLayout(options.mobileLayout ?? 'always');
        this.controlBar.setButtonsVisible({ pip: options.pipButton !== false, fullscreen: options.fullscreenButton !== false });
        this.controlBar.volumePanel.setOrientation(options.volumeSlider === 'vertical' ? 'vertical' : 'horizontal');
        this.controlBar.volumePanel.setPercentVisible(options.volumePercent !== false);
        this.controlBar.setCaptionsButtonEnabled(options.captionsButton !== false);
        this.docPipOptions = options.documentPip && 'documentPictureInPicture' in window ? (options.documentPip === true ? {} : options.documentPip) : null;
        this.controlBar.setDocPip(this.docPipOptions !== null, this.docPip?.active ?? false);
        if (options.miniProgress && !this.miniProgress) {
            this.miniProgress = new MiniProgress(this.videoEl);
            this.videoArea.appendChild(this.miniProgress.el);
            this.updateMiniProgress();
        } else if (!options.miniProgress && this.miniProgress) {
            this.miniProgress.destroy();
            this.miniProgress = null;
        }
        // Yalnızca DEĞER değişince uygula — başka bir option güncellemesi kullanıcının tıklayarak seçtiği modu sıfırlamasın.
        this.debugEnabled = !!options.debug;
        if (!this.debugEnabled) this.debugPanel?.hide();
        this.contextMenuConfig =
            options.contextMenu === false ? null : { stats: typeof options.contextMenu === 'object' && options.contextMenu.stats === true };
        if (!this.contextMenuConfig) this.contextMenu.close();
        const seekStep = options.keyboardSeekStep && options.keyboardSeekStep > 0 ? options.keyboardSeekStep : DEFAULT_KEYBOARD_SEEK_STEP;
        this.keyboard.seekStep = seekStep;
        this.keyboard.setGlobal(options.globalShortcuts === true);
        this.keyboard.frameRate = options.frameRate && options.frameRate > 0 ? options.frameRate : null;
        this.keyboard.rates = options.playbackRates ?? DEFAULT_PLAYBACK_RATES;
        this.keyboard.setHotkeys(options.hotkeys);
        this.controlBar.seekBar.keyboardStep = seekStep;
        const skip = options.skipButtons === true ? {} : options.skipButtons || null;
        this.controlBar.setSkipButtons(
            skip && skip.back !== false ? (skip.back ?? DEFAULT_SKIP_SECONDS) : null,
            skip && skip.forward !== false ? (skip.forward ?? DEFAULT_SKIP_SECONDS) : null
        );
        if (options.showRemainingTime !== undefined && options.showRemainingTime !== this.appliedShowRemaining) {
            this.appliedShowRemaining = options.showRemainingTime;
            this.controlBar.setShowRemaining(options.showRemainingTime);
        }
        const ratio = normalizeAspectRatio(options.aspectRatio);
        if (ratio) this.style.setProperty('--hp-aspect-ratio', ratio);
        else this.style.removeProperty('--hp-aspect-ratio');
        if (options.theme) this.setAttribute('data-theme', options.theme);
        else this.removeAttribute('data-theme');

        this.localeCode = options.locale ?? 'tr';
        this.localeLabels = options.labels;
        applyLocale(this.i18n, options.locale, options.labels);
        this.refreshAllLabels();
        const wanted = this.localeCode;
        void ensureLocale(wanted).then((fresh) => {
            if (!fresh || this.localeCode !== wanted) return;
            applyLocale(this.i18n, wanted, this.localeLabels);
            this.refreshAllLabels();
        });

        if (!this.bootResolved) {
            return;
        }
        await this.queuePluginApply(options);
    }

    /** applyOptions'ın asenkron kısmı — yalnızca queuePluginApply üzerinden, sırayla çalışır. */
    private async applyPluginsAndPlayback(options: HopePlayerOptions): Promise<void> {
        if (options.ads && !this.adsController) {
            const adsOptions: AdsOptions = options.ads === true ? {} : options.ads;
            // Kapı kaynak yüklenmeden / autoplay denenmeden önce kurulur — içerik preroll'dan önce oynamasın.
            if (expectsPreroll(adsOptions) && !this.prerollGate.isArmed) {
                this.prerollGate.arm(adsOptions.prerollTimeoutMs ?? DEFAULT_PREROLL_TIMEOUT_MS);
            }
            preconnectAdHosts();
            // IMA SDK + reklam isteği kaynak yüklemesiyle PARALEL başlasın (countdown varken reklam sonra istenir).
            if (!options.countdownScreen && !options.ageGate) void this.installAdsOnce(options);
        }

        await this.applyAudioMode(options);

        // Gate plugin'leri (countdown/geo) KAYNAK YÜKLENMEDEN/autoplay denenmeden
        // ÖNCE kuruluyor ki blockChrome() + 'play' dinleyicisi zaten takılı olsun
        // — aksi halde autoplay bir an için gerçekten oynamaya başlayabilirdi.
        const gateCtx = (key = 'countdown-geo') => ({
            videoEl: this.videoEl,
            overlayContainerEl: this.videoArea,
            blockChrome: () => this.blockChrome(key),
            unblockChrome: () => this.unblockChrome(key),
            i18n: this.i18n,
        });

        if (options.countdownScreen && !this.countdownScreen) {
            const { installCountdownScreen } = await import('./plugins/countdown-screen');
            this.countdownScreen = installCountdownScreen(gateCtx(), options.countdownScreen);
        }

        if (options.geoChecker && !this.geoChecker) {
            const { installGeoChecker } = await import('./plugins/geo-checker');
            this.geoChecker = installGeoChecker(gateCtx(), options.geoChecker);
        }

        if (options.ageGate && !this.ageGate) {
            const { installAgeGate } = await import('./plugins/age-gate');
            this.ageGate = installAgeGate({ ...gateCtx('age'), hostEl: this }, options.ageGate);
        } else this.ageGate?.setOptions(options.ageGate);

        this.unblockChrome('boot');

        await this.playAfterGates(options);
    }

    /** Kapılar (geri sayım, yaş) geçilene kadar kaynak / reklam / autoplay ertelenir. */
    private async playAfterGates(options: HopePlayerOptions): Promise<void> {
        const gate = [this.countdownScreen, this.ageGate].find((g) => g && !g.isComplete());
        if (!gate) return this.initPlayback(options);
        this.pendingPlaybackOptions = options;
        gate.onComplete(() => {
            const pending = this.pendingPlaybackOptions;
            this.pendingPlaybackOptions = null;
            if (pending) void this.playAfterGates(pending);
        });
    }

    private async initPlayback(options: HopePlayerOptions): Promise<void> {
        const cmcd = options.cmcd ? { ...(options.cmcd === true ? {} : options.cmcd) } : null;
        if (cmcd && !cmcd.contentId && options.id) cmcd.contentId = options.id;
        this.sourceManager.configure(options.hls, { dash: options.dash, drm: options.drm, qualityLimit: options.qualityLimit, cmcd });
        this.applyScte35(!!(options.scte35 || (typeof options.ads === 'object' && options.ads.live?.scte35)));
        await this.applyAnalytics(options);
        this.errorScreen.dismiss();
        this.reconnect?.reset();
        await this.applyRewardedUnlock(options);

        // Dublaj seçenekleri değişti (başka film): varsayılan dile dön.
        const dubKey = options.dubbing ? JSON.stringify(options.dubbing) : '';
        if (dubKey !== this.dubbingKey) this.dubbingIndex = null;
        this.playOptions = options;
        this.sourceGroups = groupSources(this.playbackSources(options), options.sourcePriority);
        // O an yüklü kaynak listede varsa (ve kilitli değilse) korunur: seçenekler yeniden uygulanınca (ör. React prop)
        // kullanıcının seçtiği kalite `selected` olana geri dönmesin — yedek gruba düşülmüşse o grupta kalınır.
        const isLive = (s: HopeSourceOption): boolean => this.sourceManager.isLoaded(s.src, s.type) && !this.isSourceLocked(s);
        const loadedGroup = this.sourceGroups.findIndex((g) => g.sources.some(isLive));
        this.activeGroup = loadedGroup !== -1 ? loadedGroup : this.firstPlayableGroup();
        const sources = this.limitSources(this.sourceGroups[this.activeGroup]?.sources ?? []);
        this.currentSources = sources;
        this.fallbackPending = false;
        const loaded = sources.find(isLive);
        const initial = loaded ?? this.pickInitialSource(sources);
        // Kaynak değişmediyse yeniden yükleme: başka bir seçenek değişince (ör. React'te prop) çalan medya başa sarılmasın.
        if (initial && !this.sourceManager.isLoaded(initial.src, initial.type)) {
            // Tek kaynakta önceki kaynağın (MP4 sources) kalite listesi kalmasın — yüklemeden ÖNCE temizle,
            // ki hls.js'in birazdan bildireceği seviyeler silinmesin.
            if (sources.length <= 1) {
                this.controlBar.setQualities([], '');
                this.hlsQualitiesShown = false;
            }
            await this.sourceManager.load(initial.src, initial.type);
            if (options.autoplay) this.videoEl.play().catch(() => {});
        }

        if (initial) this.activeSourceLabel = initial.label;
        this.renderSourceQualities();

        await this.installAdsOnce(options);
        await this.applySponsorship(options);
        await this.applyAdTriggers(options);
        await this.applyCast(options);

        if (options.gesture && !this.gestureControls) {
            const gestureOptions = options.gesture === true ? {} : options.gesture;
            const { installGesture } = await import('./plugins/gesture');
            this.gestureControls = installGesture(
                { videoEl: this.videoEl, overlayContainerEl: this.videoArea, isAdActive: () => this.isAdPlaying() },
                gestureOptions
            );
        }

        if (options.loopSection && !this.loopSection) {
            const loopOptions = options.loopSection === true ? {} : options.loopSection;
            const { installLoopSection } = await import('./plugins/loop-section');
            this.loopSection = installLoopSection(
                {
                    videoEl: this.videoEl,
                    seekBarEl: this.controlBar.seekBar.el,
                    markers: this.controlBar.seekBar,
                    addControlButton: (label, icon, onClick) => this.controlBar.addButton(label, icon, onClick, 'loop'),
                    i18n: this.i18n,
                },
                loopOptions
            );
        }

        if (options.inViewAutoplay && !this.inViewAutoplay) {
            const inViewOptions = options.inViewAutoplay === true ? {} : options.inViewAutoplay;
            const { installInViewAutoplay } = await import('./plugins/in-view-autoplay');
            this.inViewAutoplay = installInViewAutoplay(
                // Video TV'deyken ya da Document PiP penceresindeyken sayfa kaydırılınca duraklatma.
                { videoEl: this.videoEl, observeEl: this, isAdActive: () => this.isAdPlaying() || this.casting || !!this.docPip?.active },
                inViewOptions
            );
        }

        if (options.sticky && !this.unregisterSticky) {
            const stickyOptions = options.sticky === true ? {} : options.sticky;
            const { installSticky } = await import('./plugins/sticky');
            this.unregisterSticky = installSticky(
                {
                    key: this.instanceKey,
                    videoEl: this.videoEl,
                    hostEl: this,
                    wrapperEl: this,
                    closeButtonMountEl: this.videoArea,
                    isAdActive: () => this.isAdPlaying(),
                    isSuspended: () => !!this.docPip?.active,
                    i18n: this.i18n,
                },
                stickyOptions
            );
        }

        if (options.playlist && !this.playlistRunner) {
            const { installPlaylist } = await import('./plugins/playlist');
            this.playlistRunner = installPlaylist(
                {
                    videoEl: this.videoEl,
                    hostEl: this,
                    panelEl: this.getOrCreatePanelContainer(),
                    loadSource: (src, type) => this.sourceManager.load(src, type),
                    setPoster: (url) => {
                        this.videoEl.poster = url;
                    },
                    requestFreshAd: (tag) => this.adsController?.resetForNewItem(tag),
                    isAdActive: () => this.isAdPlaying(),
                    i18n: this.i18n,
                },
                options.playlist
            );
        }

        if (options.story && !this.hopeStory) {
            const { installStory } = await import('./plugins/story');
            this.hopeStory = installStory(
                {
                    videoEl: this.videoEl,
                    hostEl: this,
                    videoAreaEl: this.videoArea,
                    playerBodyEls: [this.root.querySelector<HTMLDivElement>('.media-layer')!, this.chromeEl, this.centerPlayButton],
                    loadSource: (src, type) => this.sourceManager.load(src, type),
                    setPoster: (url) => {
                        this.videoEl.poster = url;
                    },
                    requestFreshAd: (tag) => this.adsController?.resetForNewItem(tag),
                    i18n: this.i18n,
                },
                options.story
            );
        }

        if (options.markers && !this.markProgress) {
            const { installMarkers } = await import('./plugins/markers');
            this.markProgress = installMarkers(
                {
                    videoEl: this.videoEl,
                    overlayContainerEl: this.videoArea,
                    addSeekBarMarker: (ratio, extraClass, label) => this.controlBar.seekBar.addMarker(ratio, extraClass, label),
                    i18n: this.i18n,
                },
                options.markers
            );
        }

        void this.syncChapters();
        if (options.segments?.length && !this.segments) {
            const { installSegments } = await import('./plugins/segments');
            this.segments = installSegments({ videoEl: this.videoEl, seekBar: this.controlBar.seekBar }, options.segments);
        }

        if (options.spriteThumbnails && !this.spriteThumbnails) {
            const { installSpriteThumbnails } = await import('./plugins/sprite-thumbnails');
            this.spriteThumbnails = installSpriteThumbnails(
                {
                    videoEl: this.videoEl,
                    seekBar: this.controlBar.seekBar,
                    playerWidth: () => this.videoArea.clientWidth,
                },
                options.spriteThumbnails
            );
        }

        await this.applyTranscript(options);
        await this.applyHeatmap(options);
        await this.applyInteractive(options);
        await this.applyMultiview(options);
        await this.applyShare(options);
        await this.applyReview(options);
        this.applyReconnect(options);
        await this.applyAudioDescription(options);
        await this.applyEngagementPlugins(options);
        // Document PiP parçası önceden yüklenir — tıklamada (kullanıcı hareketi süresi içinde) pencere hemen açılsın.
        if (this.docPipOptions && !this.docPip) {
            const { installDocumentPip } = await import('./plugins/doc-pip');
            this.docPip ??= installDocumentPip({
                hostEl: this,
                videoArea: this.videoArea,
                rootEl: this.root.querySelector('.hp-root')!,
                css: tailwindCss,
                i18n: this.i18n,
                onChange: (active, win) => this.onDocPipChange(active, win),
                forwardKey: (e) => this.forwardPipKey(e),
            });
        }

        // Ayar değişince (ör. playlist'te sıradaki video, mode) yeniden kurulur — eski kart / ekran kalmasın.
        const redirectKey = options.redirectScreen ? JSON.stringify(options.redirectScreen) : '';
        if (redirectKey !== this.redirectKey) {
            this.redirectKey = redirectKey;
            this.redirectScreen?.destroy();
            this.redirectScreen = null;
            if (options.redirectScreen) {
                const { installRedirectScreen } = await import('./plugins/redirect-screen');
                this.redirectScreen = installRedirectScreen(
                    { hostEl: this, videoEl: this.videoEl, overlayContainerEl: this.videoArea, isAdActive: () => this.isAdPlaying(), i18n: this.i18n },
                    options.redirectScreen
                );
            }
        }

        // Erişilebilirlik alt menüsü — ayar değişince yeniden kurulur (izleyicinin seçimleri localStorage'dan geri gelir).
        const a11yKey = options.accessibility ? JSON.stringify(options.accessibility) : '';
        if (a11yKey !== this.accessibilityKey) {
            this.accessibilityKey = a11yKey;
            this.accessibility?.destroy();
            this.accessibility = null;
            if (options.accessibility) {
                const { installAccessibility } = await import('./plugins/accessibility');
                if (this.accessibilityKey === a11yKey) {
                    this.accessibility = installAccessibility(
                        {
                            hostEl: this,
                            videoEl: this.videoEl,
                            videoAreaEl: this.videoArea,
                            i18n: this.i18n,
                            registerSubmenu: (def) => this.controlBar.settingsMenu.registerSubmenu(def),
                            unregisterSubmenu: (key) => this.controlBar.settingsMenu.unregisterSubmenu(key),
                            addQuickButton: (btn, getDef, getParents) => this.controlBar.settingsMenu.addQuickButton(btn, getDef, getParents),
                            seekStep: () => this.keyboard.seekStep,
                            keysFor: (action) => this.keyboard.keysFor(action),
                            extraShortcuts: () => this.pluginHost?.shortcuts() ?? [],
                        },
                        options.accessibility === true ? {} : options.accessibility
                    );
                }
            }
        }
        // Eklentiler: yerleşik olanlar (API üstüne kurulu) + sayfa geneli (registerPlugin) + options.plugins + player.use().
        await this.syncPlugins();
        // Zaman ve ses geçmişi — QR ile devamdan (?vtime=) ÖNCE kurulur: o parametreyi uygulayıp adresten siliyor; link
        // ile gelen konum bu açılışta kayıtlı konumu ezer.
        const historyKey = options.history ? JSON.stringify(options.history) : '';
        if (historyKey !== this.historyKey) {
            this.historyKey = historyKey;
            this.playbackHistory?.destroy();
            this.playbackHistory = null;
            if (options.history) {
                const qrParam = options.qrResume ? (options.qrResume.paramName ?? 'vtime') : null;
                const linkTimePresent = !!qrParam && new URL(location.href).searchParams.has(qrParam);
                const { installHistory } = await import('./plugins/history');
                if (this.historyKey === historyKey) {
                    this.playbackHistory = installHistory(
                        {
                            hostEl: this,
                            videoEl: this.videoEl,
                            overlayContainerEl: this.videoArea,
                            i18n: this.i18n,
                            currentSrc: () => this.sourceManager.currentSrc,
                            isAdActive: () => this.isAdPlaying(),
                            mutedRequested: () => !!this._options.muted,
                            linkTimePresent,
                        },
                        options.history === true ? {} : options.history
                    );
                }
            }
        }
        if (options.qrResume && !this.qrResume) {
            const { installQrResume } = await import('./plugins/qr-resume');
            this.qrResume = installQrResume({ videoEl: this.videoEl, overlayContainerEl: this.videoArea, i18n: this.i18n }, options.qrResume);
        }
        if (this.qrResume) {
            // QrResume aç/kapa satırı her initPlayback'te yeniden eklenir (dil değişimi vb.).
            const qr = this.qrResume;
            this.controlBar.settingsMenu.setQrResumeToggle({
                label: this.i18n.qrResumeMenuLabel,
                getValueLabel: () => (qr.isEnabled() ? this.i18n.qrResumeOn : this.i18n.qrResumeOff),
                onToggle: () => qr.setEnabled(!qr.isEnabled()),
            });
        }

        await this.syncTapGestures();

        if (options.pauseAd?.adUnitPath && !this.pauseAd && getPrivacy().ads) {
            const { installPauseAd } = await import('./plugins/pause-ad');
            this.pauseAd = installPauseAd(
                { videoEl: this.videoEl, hostEl: this, videoArea: this.videoArea, i18n: this.i18n, isBlocked: () => this.isChromeBlocked },
                options.pauseAd
            );
        }

        if (dubKey !== this.dubbingKey) {
            this.dubbingKey = dubKey;
            this.dubbing?.destroy();
            this.dubbing = null;
            if (options.dubbing?.tracks?.length) {
                const { installDubbing } = await import('./plugins/dubbing');
                if (this.dubbingKey === dubKey)
                    this.dubbing = installDubbing(
                        {
                            selectTrack: (index) => this.selectDubbing(index),
                            registerSubmenu: (def) => this.controlBar.settingsMenu.registerSubmenu(def),
                            unregisterSubmenu: (key) => this.controlBar.settingsMenu.unregisterSubmenu(key),
                            i18n: this.i18n,
                        },
                        options.dubbing
                    );
            }
        }

        if (options.liveWallClock && !this.liveWallClock) {
            const liveWallClockOptions = options.liveWallClock === true ? {} : options.liveWallClock;
            const { installLiveWallClock } = await import('./plugins/live');
            this.liveWallClock = installLiveWallClock(
                {
                    videoEl: this.videoEl,
                    seekBarEl: this.controlBar.seekBar.el,
                    addControlElement: (el) => this.controlBar.addElement(el, 'liveClock'),
                    i18n: this.i18n,
                    getPlayingDate: () => {
                        const playing = this.sourceManager.hlsInstance?.playingDate;
                        if (playing) return playing;
                        // Safari native HLS: yayının başlangıç tarihi + konum.
                        const start = (this.videoEl as HTMLVideoElement & { getStartDate?: () => Date }).getStartDate?.();
                        const ms = start?.getTime() ?? NaN;
                        return Number.isFinite(ms) && ms > 0 ? new Date(ms + this.videoEl.currentTime * 1000) : null;
                    },
                },
                liveWallClockOptions
            );
            // Canlıda seek bar hover'ında duvar saati tooltip'i gösterilir, varsayılan "-1:24" değil.
            this.controlBar.seekBar.liveHoverHandled = true;
        }

        if (options.dai && !this.daiController) {
            const { installDai } = await import('./plugins/dai');
            this.daiController = await installDai(
                {
                    videoEl: this.videoEl,
                    hostEl: this,
                    adUiEl: this.adLayerEl,
                    loadStreamUrl: (url, type) => this.sourceManager.load(url, type),
                    engines: () => ({ hls: this.sourceManager.hlsInstance, dash: this.sourceManager.dashPlayer }),
                    disableSeeking: () => this.disableSeeking(),
                    enableSeeking: () => this.enableSeeking(),
                },
                options.dai
            );
        }

        if (options.subtitles?.length) {
            this.optionTracks = attachSubtitleTracks(this.videoEl, options.subtitles);
        } else {
            clearSubtitleTracks(this.videoEl);
            this.optionTracks = [];
        }
        this.rebuildCaptions(options.subtitles?.find((s) => s.default)?.label ?? null);
    }

    /** Transkript paneli — ayar değişince yeniden kurulur. */
    private async applyTranscript(options: HopePlayerOptions): Promise<void> {
        const key = options.transcript ? JSON.stringify(options.transcript) : '';
        if (key === this.transcriptKey) return;
        this.transcriptKey = key;
        this.transcript?.destroy();
        this.transcript = null;
        if (!options.transcript) return;
        const { installTranscript } = await import('./plugins/transcript');
        if (this.transcriptKey !== key) return;
        this.transcript = installTranscript(
            {
                hostEl: this,
                videoEl: this.videoEl,
                overlayEl: this.videoArea,
                i18n: this.i18n,
                getTracks: () => this.subtitleTracks.map(({ label, track }) => ({ label, track })),
                activeLabel: () => this.activeCaptionLabel,
                addButton: (label, icon, onClick) => this.controlBar.addButton(label, icon, onClick, 'transcript'),
            },
            options.transcript === true ? {} : options.transcript
        );
    }

    /** Paylaşım — ayar değişince yeniden kurulur. */
    private async applyShare(options: HopePlayerOptions): Promise<void> {
        const key = options.share ? JSON.stringify(options.share) : '';
        if (key === this.shareKey) return;
        this.shareKey = key;
        this.share?.destroy();
        this.share = null;
        if (!options.share) return;
        const { installShare } = await import('./plugins/share');
        if (this.shareKey !== key) return;
        this.share = installShare(
            {
                hostEl: this,
                videoEl: this.videoEl,
                overlayEl: this.videoArea,
                i18n: this.i18n,
                addButton: (label, icon, onClick) => this.controlBar.addButton(label, icon, onClick, 'share'),
                isLive: () => this.videoEl.duration === Infinity,
            },
            options.share === true ? {} : options.share
        );
    }

    /** Reklam başladı / bitti — 1.8 eklentilerine haber ver. */
    private onAdPhase(): void {
        this.engagement?.onAdPhase();
    }

    /** 1.8 eklentileri: ödeme duvarı, filigran, klip, birlikte izle, tepkiler, eğitim modu, podcast, işaret dili. */
    private async applyEngagementPlugins(options: HopePlayerOptions): Promise<void> {
        const o = options;
        if (!(o.paywall || o.watermark || o.clips || o.watchParty || o.reactions || o.course || o.podcast || o.signLanguage || o.ambient || o.stableVolume || o.snapshot || o.touchLock) && !this.engagement) return;
        if (!this.engagement) {
            const { EngagementController } = await import('./plugins/engagement');
            this.engagement ??= new EngagementController({
                hostEl: this,
                videoEl: this.videoEl,
                videoArea: this.videoArea,
                i18n: this.i18n,
                controlBar: this.controlBar,
                isAdPlaying: () => this.isAdPlaying(),
                blockChrome: (key) => this.blockChrome(key),
                unblockChrome: (key) => this.unblockChrome(key),
                holdChrome: (key, hold) => this.holdChrome(key, hold),
                log: (message) => this.log.add({ source: 'player', message }),
            });
        }
        await this.engagement.apply(options);
    }

    /** Ödeme duvarının kilidini aç (abone oldu / giriş yaptı) — video kaldığı yerden sürer. */
    declare unlockPaywall: () => void;
    /** Klip seçiciyi aç (`options.clips` gerekir). */
    declare openClip: () => void;
    /** Birlikte izle: kanalınızdan gelen mesajı uygula. */
    declare receiveWatchParty: (message: WatchPartyMessage) => void;
    /** Birlikte izle: o anki durumu `sync` olarak gönder (ör. odaya yeni biri katılınca). */
    declare sendWatchPartySync: () => void;
    /** Uzaktan gelen emoji tepkisini göster (`options.reactions`). */
    declare addReaction: (emoji: string) => void;
    /** Uzaktan gelen yorumu hemen akıt (`options.reactions`). */
    declare addComment: (comment: { text: string; author?: string }) => void;
    /** Eğitim modu ilerlemesi (izlenen süre, yüzde, aralıklar, notlar); `course` yoksa null. */
    declare getCourseProgress: () => CourseProgress | null;
    /** Eğitim modu not panelini aç / kapat. */
    declare toggleCourseNotes: (force?: boolean) => void;
    /** Uyku zamanlayıcısı: dakika, 'end' (bölüm sonunda) ya da null (kapat). */
    declare setSleepTimer: (value: number | 'end' | null) => void;
    /** İşaret dili videosunu aç / kapat. */
    declare toggleSignLanguage: (force?: boolean) => void;

    // 1.8 yöntemleri tek tablodan: "yöntem eklenti işlev" — eklenti kurulu değilse null döner.
    static {
        for (const row of 'unlockPaywall paywall unlock,openClip clips open,receiveWatchParty watchParty receive,sendWatchPartySync watchParty sendSync,addReaction reactions addReaction,addComment reactions addComment,getCourseProgress course getProgress,toggleCourseNotes course toggleNotes,setSleepTimer podcast setSleep,toggleSignLanguage signLanguage toggle'.split(',')) {
            const [m, plugin, fn] = row.split(' ') as [string, string, string];
            Object.defineProperty(HopePlayerElement.prototype, m, {
                value(this: HopePlayerElement, ...args: unknown[]) {
                    const target = (this.engagement as unknown as Record<string, Record<string, (...a: unknown[]) => unknown> | null> | null)?.[plugin];
                    return target ? target[fn]!(...args) : null;
                },
                writable: true,
                configurable: true,
            });
        }
    }

    /** İnceleme modu — yalnızca şekil değişince yeniden kurulur, fonksiyonlar yerinde güncellenir. */
    private async applyReview(options: HopePlayerOptions): Promise<void> {
        const o = options.review;
        const key = o ? JSON.stringify({ ...o, submit: !!o.submit }) : '';
        if (key && key === this.reviewKey && this.review) return this.review.setOptions(o!);
        this.reviewKey = key;
        this.review?.destroy();
        this.review = null;
        if (!o) return;
        const { installReview } = await import('./plugins/review');
        if (this.reviewKey !== key) return;
        this.review = installReview(
            {
                hostEl: this,
                videoEl: this.videoEl,
                overlayEl: this.videoArea,
                i18n: this.i18n,
                addButton: (label, icon, onClick) => this.controlBar.addButton(label, icon, onClick, 'review'),
                isLive: () => this.videoEl.duration === Infinity,
                playerId: () => this._options.id,
                locale: () => this.localeCode,
                quality: () => {
                    const q = this.getQualities().find((x) => x.active);
                    const label = q?.label ?? (this.videoEl.videoHeight ? `${this.videoEl.videoHeight}p` : null);
                    return { label, height: this.videoEl.videoHeight || null };
                },
                captions: () => this.activeCaptionLabel,
                isFullscreen: () => this.isFullscreen,
                frameDuration: () => this.keyboard.frameDuration,
                version: HOPE_PLAYER_VERSION,
            },
            o
        );
    }

    /** Bağlantı koptu ekranı: canlıda varsayılan açık, parça yayın canlı anlaşılınca (çevrimiçiyken) yüklenir. */
    private applyReconnect(options: HopePlayerOptions): void {
        const r = options.reconnect;
        this.reconnectOpts = r === false ? null : r === true || r === undefined ? {} : r;
        if (!this.reconnectOpts) {
            this.reconnect?.destroy();
            this.reconnect = null;
            return;
        }
        this.reconnect?.setOptions(this.reconnectOpts);
        if (this.reconnectOpts.vod || this.videoEl.duration === Infinity) void this.ensureReconnect();
    }

    private readonly onDurationForReconnect = (): void => {
        if (this.videoEl.duration === Infinity && this.reconnectOpts) void this.ensureReconnect();
    };

    private async ensureReconnect(): Promise<void> {
        if (this.reconnect || this.reconnectLoading || !this.reconnectOpts) return;
        this.reconnectLoading = true;
        try {
            const { installReconnect } = await import('./plugins/reconnect');
            if (this.reconnect || !this.reconnectOpts || !this.isConnected) return;
            this.reconnect = installReconnect(
                {
                    hostEl: this,
                    videoEl: this.videoEl,
                    overlayEl: this.videoArea,
                    i18n: this.i18n,
                    isLive: () => this.videoEl.duration === Infinity,
                    adActive: () => this.isAdPlaying(),
                    reload: (resumeAt) => {
                        this.errorScreen.dismiss();
                        const v = this.videoEl;
                        if (resumeAt > 0) v.addEventListener('loadedmetadata', () => (v.currentTime = resumeAt), { once: true });
                        return this.sourceManager.reload();
                    },
                    showError: () => this.errorScreen.showStreamError(2),
                },
                this.reconnectOpts
            );
        } catch {
            /* parça yüklenemedi — normal hata ekranı kalır */
        } finally {
            this.reconnectLoading = false;
        }
    }

    /** Ağ hatasını bağlantı koptu ekranı üstlenirse true. */
    private reconnectHandles(): boolean {
        if (!this.reconnect) return false;
        return this.reconnect.handle(this.videoEl.error?.code ?? this.streamErrorCode ?? 0);
    }

    /** İnceleme panelini aç / kapat (`options.review` gerekir). */
    openReview(): void {
        this.review?.open();
    }

    closeReview(): void {
        this.review?.close();
    }

    /** İzleyicinin bu videoda gönderdiği inceleme sayısı. */
    get reviewCount(): number {
        return this.review?.getCount() ?? 0;
    }

    /** Paylaşım panelini aç (`options.share` gerekir). */
    openShare(): void {
        this.share?.open();
    }

    /** Sesli betimleme — ayar değişince yeniden kurulur. */
    private async applyAudioDescription(options: HopePlayerOptions): Promise<void> {
        const key = options.audioDescription ? JSON.stringify(options.audioDescription) : '';
        if (key === this.audioDescriptionKey) return;
        this.audioDescriptionKey = key;
        this.audioDescription?.destroy();
        this.audioDescription = null;
        if (!options.audioDescription) return;
        const { installAudioDescription } = await import('./plugins/audio-description');
        if (this.audioDescriptionKey !== key) return;
        this.audioDescription = installAudioDescription(
            {
                hostEl: this,
                videoEl: this.videoEl,
                i18n: this.i18n,
                registerSubmenu: (def) => this.controlBar.settingsMenu.registerSubmenu(def),
                unregisterSubmenu: (k) => this.controlBar.settingsMenu.unregisterSubmenu(k),
                streamAudio: () => this.streamAudio,
                setAudioTrack: (i) => this.sourceManager.setAudioTrack(i),
            },
            options.audioDescription === true ? {} : options.audioDescription
        );
    }

    /** Sesli betimlemeyi aç / kapat (`options.audioDescription` gerekir). */
    setAudioDescription(enabled: boolean): void {
        this.audioDescription?.setEnabled(enabled);
    }

    /** Çoklu kamera — kamera listesi / ayar değişince yeniden kurulur. */
    private async applyMultiview(options: HopePlayerOptions): Promise<void> {
        const opts = options.multiview;
        const key = opts?.sources?.length ? JSON.stringify(opts) : '';
        if (key === this.multiviewKey) return;
        this.multiviewKey = key;
        this.multiview?.destroy();
        this.multiview = null;
        if (!key || !opts) return;
        const { installMultiview } = await import('./plugins/multiview');
        if (this.multiviewKey !== key) return;
        this.multiview = installMultiview(
            {
                hostEl: this,
                videoEl: this.videoEl,
                videoAreaEl: this.videoArea,
                i18n: this.i18n,
                isAdActive: () => this.isAdPlaying(),
                loadSource: (src, type) => this.sourceManager.load(src, type),
                mainHls: () => this.sourceManager.hlsInstance as unknown as import('./plugins/multiview').HlsLike | null,
                addButton: (label, icon, onClick) => this.controlBar.addButton(label, icon, onClick, 'multiview'),
            },
            opts
        );
    }

    /** Çoklu kamerada kamerayı değiştir (`options.multiview` gerekir). */
    switchCamera(id: string): void {
        void this.multiview?.switchTo(id);
    }

    /** Çoklu kamera görünümü: 'focus' (tek + küçükler) ya da 'grid' (bölünmüş). */
    setMultiviewLayout(layout: 'focus' | 'grid'): void {
        this.multiview?.setLayout(layout);
    }

    /** Etkileşimli içerik — öğeler değişince yeniden kurulur (`onAnswer` fonksiyonu anahtara girmez). */
    private async applyInteractive(options: HopePlayerOptions): Promise<void> {
        const opts = options.interactive;
        const key = opts?.items?.length ? JSON.stringify({ ...opts, onAnswer: undefined }) : '';
        if (key === this.interactiveKey) {
            this.interactive?.setOptions(opts!);
            return;
        }
        this.interactiveKey = key;
        this.interactive?.destroy();
        this.interactive = null;
        if (!key || !opts) return;
        const { installInteractive } = await import('./plugins/interactive');
        if (this.interactiveKey !== key) return;
        this.interactive = installInteractive(
            {
                hostEl: this,
                videoEl: this.videoEl,
                overlayEl: this.videoArea,
                i18n: this.i18n,
                isAdActive: () => this.isAdPlaying(),
                addSeekBarMarker: (ratio, extraClass, label) => this.controlBar.seekBar.addMarker(ratio, extraClass, label),
            },
            opts
        );
    }

    /** Isı haritası — veri değişince yeniden çizilir. */
    private async applyHeatmap(options: HopePlayerOptions): Promise<void> {
        const h = options.heatmap;
        const opts = Array.isArray(h) ? { data: h } : h;
        const key = opts && (opts.data?.length || opts.src) ? JSON.stringify(opts) : '';
        if (key === this.heatmapKey) return;
        this.heatmapKey = key;
        this.heatmap?.destroy();
        this.heatmap = null;
        if (!key || !opts) return;
        const { installHeatmap } = await import('./plugins/heatmap');
        if (this.heatmapKey !== key) return;
        this.heatmap = installHeatmap(
            {
                videoEl: this.videoEl,
                seekBar: this.controlBar.seekBar,
                i18n: this.i18n,
                log: (entry) => this.log.add({ source: 'player', ...entry }),
            },
            opts
        );
    }

    /** PiP butonu: Document PiP açıksa kapatır, kullanılabiliyorsa açar; işlemediyse false (normal PiP). */
    private toggleDocPip(): boolean {
        const pip = this.docPip;
        if (pip?.active) {
            pip.close();
            return true;
        }
        if (!pip || !this.docPipOptions || this.isAdPlaying()) return false;
        if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {});
        void pip.open(this.docPipOptions).catch((err: unknown) => {
            this.log.add({ source: 'player', message: `Document Picture-in-Picture could not open: ${String(err)}` });
            void this.videoEl.requestPictureInPicture?.().catch(() => {});
        });
        return true;
    }

    /** Document PiP açıldı / kapandı. */
    private onDocPipChange(active: boolean, win: Window | null): void {
        this.toggleAttribute('data-doc-pip', active);
        this.controlBar.setDocPip(this.docPipOptions !== null, active);
        // Ayarlar menüsü PiP penceresinde de dışarı tıklayınca kapansın.
        win?.document.addEventListener('click', this.controlBar.settingsMenu.onDocumentClick, true);
        this.dispatchEvent(new CustomEvent('hp:pip', { detail: { state: active ? 'enter' : 'exit', mode: 'document' } }));
    }

    /** PiP penceresindeki kısayol tuşları player'a gider (tam ekran hariç). */
    private forwardPipKey(e: KeyboardEvent): boolean {
        if (e.key === 'f' || e.key === 'F') return false;
        const copy = new KeyboardEvent('keydown', {
            key: e.key,
            code: e.code,
            shiftKey: e.shiftKey,
            ctrlKey: e.ctrlKey,
            altKey: e.altKey,
            metaKey: e.metaKey,
            bubbles: true,
            cancelable: true,
            composed: true,
        });
        this.dispatchEvent(copy);
        return copy.defaultPrevented;
    }

    /** Picture-in-Picture'ı aç / kapat — `documentPip` açıksa ve destekleniyorsa Document PiP, değilse normal PiP. */
    togglePip(): void {
        if (this.toggleDocPip()) return;
        if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {});
        else void this.videoEl.requestPictureInPicture?.().catch(() => {});
    }

    /** Transkript panelini aç / kapat (`force` verilmezse tersine çevirir). `options.transcript` gerekir. */
    toggleTranscript(force?: boolean): void {
        this.transcript?.setOpen(force ?? !this.transcript.isOpen);
    }

    /** CC butonu / `C`: açıksa kapatır, kapalıysa son açılanı (yoksa ilkini) açar. Altyazı yoksa false. */
    private lastCaptionLabel: string | null = null;
    private toggleCaptions(): boolean {
        if (!this.selectCaption || !this.subtitleTracks.length) return false;
        if (this.activeCaptionLabel) {
            this.selectCaption(null);
            return true;
        }
        const last = this.lastCaptionLabel;
        this.selectCaption(last && this.subtitleTracks.some((t) => t.label === last) ? last : this.subtitleTracks[0]!.label);
        return true;
    }

    /** Altyazı menüsünü `options.subtitles` + yayın izlerinden kurar; `activeLabel` varsa onu seçer. */
    private rebuildCaptions(activeLabel: string | null): void {
        this.subtitleTracks = [...this.optionTracks, ...this.streamTracks];
        if (!this.subtitleTracks.length) {
            this.emitSubtitle(null);
            this.selectCaption = null;
            this.activeCaptionLabel = null;
            this.controlBar.setCaptions([], this.i18n.captionsOff);
            this.controlBar.setCaptionsState(false, false);
            this.captionRenderer.setActiveTrack(null);
            this.captionTrackActive = false;
            this.controlBar.settingsMenu.setCaptionAppearance(null);
            this.sourceManager.selectTextTrack(null);
            this.transcript?.onTracksChanged();
            return;
        }
        // selectCaption: altyazı seçiminin tek doğruluk kaynağı (track mode + renderer + ayarlar menüsü + hls.js).
        const selectCaption = (label: string | null): void => {
            const track = selectSubtitleTrack(this.subtitleTracks, label);
            this.activeCaptionLabel = track ? label : null;
            this.sourceManager.selectTextTrack(this.streamTracks.find((t) => t.label === label)?.id ?? null);
            this.captionRenderer.setActiveTrack(track);
            this.captionTrackActive = track !== null;
            this.controlBar.settingsMenu.setActiveCaption(track ? label! : this.i18n.captionsOff);
            this.controlBar.settingsMenu.setCaptionAppearance(track !== null ? this.buildCaptionAppearance() : null);
            this.transcript?.onTracksChanged();
            this.emitSubtitle(track ? label : null, track?.language);
            if (track) this.lastCaptionLabel = label;
            this.controlBar.setCaptionsState(true, track !== null);
        };
        this.selectCaption = selectCaption;
        const active = activeLabel && this.subtitleTracks.some((t) => t.label === activeLabel) ? activeLabel : null;
        this.controlBar.setCaptions(
            [
                { label: this.i18n.captionsOff, onSelect: () => selectCaption(null) },
                ...this.subtitleTracks.map(({ label }) => ({ label, onSelect: () => selectCaption(label) })),
            ],
            active ?? this.i18n.captionsOff
        );
        selectCaption(active);
    }

    /**
     * Yayın izinin menü adı: manifestteki ad teknik/boşsa ("stream_5", "und", dil kodunun kendisi) dil kodundan
     * player diliyle dil adı üretilir ("en" → "İngilizce" / "English").
     */
    private streamTrackLabel(name: string, lang: string): string {
        const generic = !name || name.toLowerCase() === lang.toLowerCase() || /^(stream|audio|track|text|sub|subtitle|und)[\s_-]*\d*$/i.test(name);
        if (!generic || !lang || lang === 'und') return name || lang;
        try {
            const display = new Intl.DisplayNames([this.localeCode], { type: 'language' }).of(lang);
            if (display) return display.charAt(0).toLocaleUpperCase(this.localeCode) + display.slice(1);
        } catch {
            // Geçersiz dil kodu — ham adı kullan.
        }
        return name || lang;
    }

    /** Aynı adlı iz varsa (ör. options.subtitles'ta da "English") dil/sırayla ayırt edilir. */
    private uniqueLabel(label: string, suffix: string, taken: Set<string>): string {
        const unique = taken.has(label) ? `${label} (${suffix})` : label;
        taken.add(unique);
        return unique;
    }

    private readonly onStreamTextTracks = (tracks: StreamTextTrack[]): void => {
        const native = this.streamTracks.filter((t) => t.id.startsWith('native:'));
        if (!tracks.length) {
            clearPooledTracks(this.videoEl, 'stream');
            this.streamCueKeys.clear();
            this.streamTracks = native;
        } else {
            const taken = new Set([...this.optionTracks, ...native].map((t) => t.label));
            this.streamTracks = [
                ...native,
                ...tracks.map((t) => {
                    // CEA-608 genelde manifest altyazısıyla aynı adı taşır ("English") — "(CC)" ile ayırt edilir.
                    const label = this.uniqueLabel(this.streamTrackLabel(t.label, t.lang) || t.id, t.kind === 'captions' ? 'CC' : t.lang || t.kind, taken);
                    return { id: t.id, label, track: pooledTrack(this.videoEl, 'stream', t.kind, label, t.lang) };
                }),
            ];
        }
        this.rebuildCaptions(this.activeCaptionLabel);
    };

    private readonly onStreamCues = (trackId: string, cues: VTTCue[]): void => {
        const track = this.streamTracks.find((t) => t.id === trackId)?.track;
        if (!track) return;
        let keys = this.streamCueKeys.get(track);
        if (!keys) this.streamCueKeys.set(track, (keys = new Set()));
        for (const cue of cues) {
            const key = `${cue.startTime}|${cue.endTime}|${cue.text}`;
            if (keys.has(key)) continue;
            keys.add(key);
            track.addCue(cue);
        }
    };

    /** Tarayıcının kendi (native HLS) altyazı izleri — bizim havuz izlerimiz ve metadata izleri hariç. */
    private readonly onNativeTextTracksChanged = (): void => {
        // dash.js'in kendi izleri: altyazılar DashEngine üzerinden (stream izleri) gelir.
        if (this.sourceManager.engine.engine === 'dash.js') return;
        const list = Array.from(this.videoEl.textTracks).filter((t) => (t.kind === 'subtitles' || t.kind === 'captions') && !isPooledTrack(t));
        const hadNative = this.streamTracks.some((t) => t.id.startsWith('native:'));
        if (!list.length && !hadNative) return;
        const fromHls = this.streamTracks.filter((t) => !t.id.startsWith('native:'));
        const taken = new Set([...this.optionTracks, ...fromHls].map((t) => t.label));
        this.streamTracks = [
            ...fromHls,
            ...list.map((track, i) => ({
                id: `native:${i}`,
                label: this.uniqueLabel(track.label || track.language || `${this.i18n.captions} ${i + 1}`, track.language || String(i + 1), taken),
                track,
            })),
        ];
        this.rebuildCaptions(this.activeCaptionLabel);
    };

    /** Yayında birden fazla ses izi varsa ayarlarda "Ses" alt menüsü (HLS alternatif ses / Safari audioTracks). */
    private readonly onStreamAudioTracks = (tracks: StreamAudioTrack[], active: number): void => {
        this.streamAudio = { tracks, active };
        const menu = this.controlBar.settingsMenu;
        const taken = new Set<string>();
        // Betimleme izi adında belirtilmemişse "(sesli betimleme)" eklenir.
        const named = (t: StreamAudioTrack): string => {
            const base = this.streamTrackLabel(t.label, t.lang);
            return t.description && !/betimleme|description|\bAD\b/i.test(base) ? `${base} (${this.i18n.audioDescriptionTag})` : base;
        };
        const labels = new Map(tracks.map((t) => [t.index, this.uniqueLabel(named(t), String(t.index + 1), taken)]));
        this.audioDescription?.onStreamTracks();
        if (tracks.length <= 1) {
            menu.unregisterSubmenu(STREAM_AUDIO_SUBMENU_KEY);
            return;
        }
        menu.registerSubmenu({
            key: STREAM_AUDIO_SUBMENU_KEY,
            title: this.i18n.audioTrack,
            getValueLabel: () => labels.get(active) ?? '',
            getItems: () => tracks.map((t) => ({ label: labels.get(t.index)!, active: t.index === active, onSelect: () => this.sourceManager.setAudioTrack(t.index) })),
        });
    };

    /** Ayarlar menüsünün "Altyazı" alt menüsüne eklenen Boyut/Renk/Konum satırları — her zaman GÜNCEL `this.i18n`'i okur (dil sonradan değişse bile). */
    private buildCaptionAppearance(): SettingsCaptionAppearance {
        const sizes: CaptionFontSize[] = ['small', 'normal', 'large'];
        const buildColorOptions = (
            presets: readonly string[],
            get: () => string,
            set: (value: string) => void,
            label: string
        ): SettingsColorOption[] =>
            presets.map((value, i) => ({
                value,
                active: get() === value,
                ariaLabel: `${label} ${i + 1}`,
                onSelect: () => set(value),
            }));
        return {
            sizeLabel: this.i18n.captionSize,
            getSizeOptions: () =>
                sizes.map((size) => ({
                    label:
                        size === 'small'
                            ? this.i18n.captionSizeSmall
                            : size === 'large'
                              ? this.i18n.captionSizeLarge
                              : this.i18n.captionSizeNormal,
                    active: this.captionRenderer.getFontSize() === size,
                    onSelect: () => this.captionRenderer.setFontSize(size),
                })),
            bgColorLabel: this.i18n.captionBgColor,
            getBgColorOptions: () =>
                buildColorOptions(
                    CaptionRenderer.BG_COLOR_PRESETS,
                    () => this.captionRenderer.getBgColor(),
                    (v) => this.captionRenderer.setBgColor(v),
                    this.i18n.captionBgColor
                ),
            textColorLabel: this.i18n.captionTextColor,
            getTextColorOptions: () =>
                buildColorOptions(
                    CaptionRenderer.TEXT_COLOR_PRESETS,
                    () => this.captionRenderer.getTextColor(),
                    (v) => this.captionRenderer.setTextColor(v),
                    this.i18n.captionTextColor
                ),
            resetPositionLabel: this.i18n.captionResetPosition,
            onResetPosition: () => this.captionRenderer.resetPosition(),
        };
    }

    /** Playlist panelinin monte edileceği, .video-area'nın ALTINDAKİ (shadow root içi) kapsayıcı — ilk ihtiyaçta oluşturulur. */
    private panelContainer: HTMLDivElement | null = null;
    private getOrCreatePanelContainer(): HTMLDivElement {
        if (!this.panelContainer) {
            this.panelContainer = document.createElement('div');
            this.root.appendChild(this.panelContainer);
        }
        return this.panelContainer;
    }

    // ── Kalite kilidi (ödüllü reklam) ─────────────────────────────────────

    /** Kaynağın yüksekliği: `height` ya da etiketten ("1080p" → 1080); bilinmiyorsa null. */
    private sourceHeight(s: HopeSourceOption): number | null {
        if (typeof s.height === 'number' && s.height > 0) return s.height;
        const m = /(\d{3,4})\s*p\b/i.exec(s.label);
        return m ? Number(m[1]) : null;
    }

    private isSourceLocked(s: HopeSourceOption): boolean {
        return !!this.qualityGate?.isLocked(this.sourceHeight(s));
    }

    /** Başlangıç kaynağı: `selected` (ya da ilk); kilitliyse serbest kaynakların en yükseği. */
    /** `qualityLimit.max` üstü yükseklikler; hepsi üstündeyse en düşüğü kalır. */
    private limitSources(sources: HopeSourceOption[]): HopeSourceOption[] {
        const max = this._options.qualityLimit?.max;
        if (!max || sources.length < 2) return sources;
        const ok = sources.filter((s) => (this.sourceHeight(s) ?? 0) <= max);
        if (ok.length) return ok;
        return [sources.reduce((a, b) => ((this.sourceHeight(b) ?? Infinity) < (this.sourceHeight(a) ?? Infinity) ? b : a))];
    }

    /** Veri tasarrufu açık ve tarayıcı tasarruf / yavaş bağlantı bildiriyorsa üst sınır (px). */
    private dataSaverHeight(): number | null {
        const ds = this._options.qualityLimit?.dataSaver;
        if (!ds) return null;
        const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
        const slow = !!c && (c.saveData === true || ['slow-2g', '2g', '3g'].includes(c.effectiveType ?? ''));
        return slow ? (typeof ds === 'number' && ds > 0 ? ds : 480) : null;
    }

    private pickInitialSource(sources: HopeSourceOption[]): HopeSourceOption | undefined {
        const saver = this.dataSaverHeight();
        if (saver) {
            // Tasarrufta sınırın altındaki en yüksek kalite (izleyici menüden değiştirebilir).
            const fit = sources.filter((s) => !this.isSourceLocked(s) && (this.sourceHeight(s) ?? Infinity) <= saver);
            if (fit.length) return fit.reduce((a, b) => ((this.sourceHeight(b) ?? 0) > (this.sourceHeight(a) ?? 0) ? b : a));
        }
        const preferred = sources.find((s) => s.selected) ?? sources[0];
        if (!preferred || !this.isSourceLocked(preferred)) return preferred;
        const free = sources.filter((s) => !this.isSourceLocked(s));
        if (!free.length) return preferred;
        return free.reduce((a, b) => ((this.sourceHeight(b) ?? 0) > (this.sourceHeight(a) ?? 0) ? b : a));
    }

    private renderSourceQualities(): void {
        const sources = this.currentSources;
        if (sources.length <= 1) return;
        this.controlBar.setQualities(
            sources.map((s) => {
                const locked = this.isSourceLocked(s);
                return {
                    label: s.label,
                    locked,
                    onSelect: locked ? () => this.qualityGate?.requestUnlock() : () => void this.switchQualitySource(s),
                };
            }),
            this.activeSourceLabel || sources[0]!.label
        );
    }

    /** Kilitli kalite var mı (ödüllü reklam butonu yalnızca o zaman görünür) ve en yükseğinin etiketi. */
    lockedQualityLabel(): string | null {
        if (!this.qualityGate) return null;
        const heights: number[] = [];
        if (this.lastHlsLevels.length > 1) {
            for (const l of this.lastHlsLevels) if (this.qualityGate.isLocked(l.height)) heights.push(l.height);
        } else {
            for (const s of this.currentSources) {
                const h = this.sourceHeight(s);
                if (this.currentSources.length > 1 && this.qualityGate.isLocked(h)) heights.push(h ?? 0);
            }
        }
        if (!heights.length) return null;
        return `${Math.max(...heights)}p`;
    }

    /** Kilit durumu değişti: menüleri yeniden kur, HLS üst sınırını güncelle; `upgrade` ise en iyi kaliteye geç. */
    private refreshQualityGate(upgrade: boolean): void {
        if (this.lastHlsLevels.length > 1) {
            this.onHlsLevelsChanged(this.lastHlsLevels, upgrade ? -1 : this.lastHlsActive);
            if (upgrade) this.sourceManager.setLevel(-1);
        } else if (this.currentSources.length > 1) {
            const best = upgrade
                ? this.currentSources
                      .filter((s) => !this.isSourceLocked(s))
                      .reduce<HopeSourceOption | null>((a, b) => (!a || (this.sourceHeight(b) ?? 0) > (this.sourceHeight(a) ?? 0) ? b : a), null)
                : null;
            const active = this.currentSources.find((s) => s.label === this.activeSourceLabel);
            // Kilit geri geldi ve şu an kilitli bir kalitedeysek serbest olanın en yükseğine in.
            const target = best ?? (active && this.isSourceLocked(active) ? this.pickInitialSource(this.currentSources) : null);
            if (target && target.label !== this.activeSourceLabel) void this.switchQualitySource(target);
            else this.renderSourceQualities();
        }
        this.rewardedUnlock?.onQualitiesChanged();
    }

    private async applyRewardedUnlock(options: HopePlayerOptions): Promise<void> {
        const opts = options.rewardedUnlock;
        if (!opts) {
            if (this.rewardedUnlock) {
                this.rewardedUnlock.destroy();
                this.rewardedUnlock = null;
                this.qualityGate = null;
                this.refreshQualityGate(false);
            }
            return;
        }
        if (!this.rewardedUnlock) {
            const { installRewardedUnlock } = await import('./plugins/rewarded');
            this.rewardedUnlock ??= installRewardedUnlock(
                {
                    hostEl: this,
                    videoEl: this.videoEl,
                    overlayEl: this.videoArea,
                    chromeEl: this.chromeEl,
                    i18n: this.i18n,
                    log: (entry) => this.log.add({ source: 'ads', ...entry }),
                    play: () => void this.play().catch(() => {}),
                    exitFullscreen: () => {
                        if (this.isFullscreenActive()) this.exitFullscreenCompat();
                    },
                    lockedQualityLabel: () => this.lockedQualityLabel(),
                    // Kalite dosyası değil içerik: aynı videonun 240p ↔ 720p geçişi (ya da HLS → MP4 yedeği) kilidi kapatmasın.
                    contentKey: () => this.contentKey(),
                    onLockChange: (upgrade) => this.refreshQualityGate(upgrade),
                },
                opts
            );
            this.qualityGate = this.rewardedUnlock;
        } else {
            this.rewardedUnlock.update(opts);
        }
    }

    /**
     * İçerik kimliği: `sources` çalıyorsa tüm kaynakları (kalite değişimi / yedek kaynak aynı içerik), eklentinin
     * yüklediği medya (playlist, hikâye, dublaj) çalıyorsa onun adresi.
     */
    private contentKey(): string {
        const all = this.sourceGroups.flatMap((g) => g.sources.map((s) => s.src));
        const current = this.sourceManager.currentSrc ?? '';
        return !current || all.includes(current) ? all.join('|') : current;
    }

    private async applyCast(options: HopePlayerOptions): Promise<void> {
        const opts = options.cast;
        if (!opts?.chromecast && !opts?.airplay && !opts?.remotePlayback) {
            this.castController?.destroy();
            this.castController = null;
            return;
        }
        if (!this.castController) {
            const { installCast } = await import('./plugins/cast');
            this.castController ??= installCast(
                {
                    hostEl: this,
                    videoEl: this.videoEl,
                    overlayEl: this.videoArea,
                    i18n: this.i18n,
                    log: (entry) => this.log.add({ source: 'player', ...entry }),
                    addButton: (label, icon, onClick) => this.controlBar.addButton(label, icon, onClick, 'cast'),
                    getMedia: () => this.castMedia(),
                    isAdPlaying: () => this.isAdPlaying(),
                    isMse: () => this.sourceManager.engine.engine === 'hls.js' || this.sourceManager.engine.engine === 'dash.js',
                    contentKey: () => this.contentKey(),
                    onRemoteChange: (remote) => {
                        this.casting = remote;
                        this.adsController?.setRemote(remote);
                        if (remote) this.prerollGate.release(false);
                    },
                },
                opts
            );
        } else {
            this.castController.update(opts);
        }
    }

    /** TV'ye gönderilecek içerik: o an çalan kaynak (ya da `cast.source`), başlık / kapak, altyazılar, reklam tag'leri. */
    private castMedia(): CastMedia | null {
        const o = this._options;
        const c = o.cast ?? {};
        const currentSrc = this.sourceManager.currentSrc;
        if (!currentSrc) return null;
        const currentType = this.currentSources.find((s) => s.src === currentSrc)?.type;
        const picked = typeof c.source === 'function' ? c.source({ src: currentSrc, type: currentType }) : (c.source ?? { src: currentSrc, type: currentType });
        const source = typeof picked === 'string' ? { src: picked, type: undefined } : picked;
        const abs = (u: string): string => new URL(u, document.baseURI).href;
        const format = sourceFormat({ src: source.src, type: source.type, label: '' });
        const audio = typeof o.audio === 'object' ? o.audio : null;
        const image = c.metadata?.image ?? audio?.cover ?? o.poster;
        return {
            src: abs(source.src),
            contentType: source.type || CAST_MIME[format] || 'video/mp4',
            live: this.videoEl.duration === Infinity,
            title: c.metadata?.title ?? audio?.title,
            subtitle: c.metadata?.subtitle ?? audio?.artist,
            image: image ? abs(image) : undefined,
            music: !!o.audio,
            subtitles: (o.subtitles ?? []).map((s) => ({ src: abs(s.src), label: s.label, lang: s.srclang, default: s.default })),
            // Tag'ler Cast parçasında üretilir (castAds.ts) — VAST yardımcıları ana pakete girmesin.
            ads: { cast: c.ads, options: typeof o.ads === 'object' ? o.ads : null },
        };
    }

    private async applyAdTriggers(options: HopePlayerOptions): Promise<void> {
        const opts = getPrivacy().ads ? options.adTriggers : undefined;
        if (!opts?.endpoint && !opts?.config) {
            this.adTriggers?.destroy();
            this.adTriggers = null;
            return;
        }
        if (!this.adTriggers) {
            const { installAdTriggers } = await import('./plugins/ad-triggers');
            this.adTriggers ??= installAdTriggers(
                {
                    hostEl: this,
                    videoEl: this.videoEl,
                    overlayEl: this.videoArea,
                    i18n: this.i18n,
                    log: (entry) => this.log.add({ source: 'ads', ...entry }),
                    isBlocked: () => this.isChromeBlocked || this.isAdPlaying() || this.casting,
                    isFullscreen: () => this.isFullscreenActive(),
                    isNativeFullscreen: () => !!this.iosVideo.webkitDisplayingFullscreen,
                    contentKey: () => this.contentKey(),
                },
                opts
            );
        } else {
            this.adTriggers.update(opts);
        }
    }

    private async applySponsorship(options: HopePlayerOptions): Promise<void> {
        const opts = options.sponsorship;
        if (!opts?.endpoint) {
            this.sponsorship?.destroy();
            this.sponsorship = null;
            return;
        }
        if (!this.sponsorship) {
            const { installSponsorship } = await import('./plugins/sponsorship');
            this.sponsorship ??= installSponsorship(
                {
                    hostEl: this,
                    videoEl: this.videoEl,
                    overlayEl: this.videoArea,
                    i18n: this.i18n,
                    log: (entry) => this.log.add({ source: 'player', ...entry }),
                },
                opts
            );
        } else {
            this.sponsorship.update(opts);
        }
    }

    /** Kalite değişirken oynatma konumunu ve play/pause durumunu korur. */
    private async switchQualitySource(source: NonNullable<HopePlayerOptions['sources']>[number]): Promise<void> {
        this.activeSourceLabel = source.label;
        this.renderSourceQualities();
        const resumeTime = this.videoEl.currentTime;
        const wasPlaying = !this.videoEl.paused;
        await this.sourceManager.load(source.src, source.type);
        this.videoEl.currentTime = resumeTime;
        if (wasPlaying) this.videoEl.play().catch(() => {});
        this.dispatchEvent(new CustomEvent('hp:qualitychange', { detail: { label: source.label, auto: false, height: this.sourceHeight(source) ?? null, bitrate: null } }));
    }

    // ── SCTE-35 (ayrı parça) ──
    private scte35Tracker: import('./scte35').Scte35Tracker | null = null;
    private scte35Queue: Scte35Signal[] | null = null;
    private readonly scte35Sink = (s: Scte35Signal): void => {
        if (this.scte35Tracker) this.scte35Tracker.push(s);
        else this.scte35Queue?.push(s);
    };

    /** `scte35` / `ads.live.scte35`: sinyal okuma açılır; parça inene kadar gelen sinyaller sırada bekler. */
    private applyScte35(on: boolean): void {
        this.sourceManager.setScte35(on ? this.scte35Sink : null);
        if (!on) {
            this.scte35Tracker?.destroy();
            this.scte35Tracker = null;
            this.scte35Queue = null;
            return;
        }
        if (this.scte35Tracker || this.scte35Queue) return;
        this.scte35Queue = [];
        void import('./scte35').then(({ Scte35Tracker }) => {
            if (!this.scte35Queue) return;
            const tracker = new Scte35Tracker(this);
            this.scte35Tracker = tracker;
            for (const s of this.scte35Queue) tracker.push(s);
            this.scte35Queue = null;
        });
    }

    /** Canlı yayında hedef uç: hls.js'in canlı konumu ya da seekable sonu. */
    private liveEdgeTarget(): number | null {
        const sync = this.sourceManager.hlsInstance?.liveSyncPosition;
        if (sync != null && Number.isFinite(sync)) return sync;
        const { seekable, buffered } = this.videoEl;
        if (seekable.length) return Math.max(0, seekable.end(seekable.length - 1) - 1);
        if (buffered.length) return Math.max(0, buffered.end(buffered.length - 1) - 1);
        return null;
    }

    /** Canlı yayında izleyici canlı uçta mı (CANLI rozetinin kırmızı olduğu durum). */
    private isAtLiveEdge(): boolean {
        if (this.videoEl.duration !== Infinity) return false;
        const target = this.liveEdgeTarget();
        return target !== null && target - this.videoEl.currentTime <= LIVE_EDGE_TOLERANCE_SEC;
    }

    private seekToLiveEdge(): void {
        const target = this.liveEdgeTarget();
        if (target !== null && this.videoEl.duration === Infinity) this.videoEl.currentTime = target;
    }

    /** Altyazı seçimi değişince hp:subtitlechange (aynı seçim tekrar gelirse olay yok). */
    private emitSubtitle(label: string | null, srclang?: string): void {
        if (label === this.lastSubtitle) return;
        this.lastSubtitle = label;
        this.dispatchEvent(new CustomEvent('hp:subtitlechange', { detail: { label, srclang: label ? srclang || undefined : undefined } }));
    }

    /** `from`'dan itibaren tarayıcının oynatabileceği ilk grup (oynatamadıkları atlanır); hiçbiri yoksa -1 (from 0'sa 0 — yine de dene). */
    private firstPlayableGroup(from = 0): number {
        for (let i = from; i < this.sourceGroups.length; i++) {
            const g = this.sourceGroups[i]!;
            if (!cannotPlay(g, this.videoEl)) {
                if (i > from) {
                    const skipped = this.sourceGroups[from]!.format;
                    this.dispatchEvent(new CustomEvent('hp:sourcefallback', { detail: { from: skipped, to: g.format, code: 4, skipped: true } }));
                }
                return i;
            }
            this.log.add({ source: 'player', message: `Source format "${g.format}" is not playable in this browser — skipped`, details: { src: g.sources[0]?.src } });
        }
        return from === 0 ? 0 : -1;
    }

    /**
     * Ölümcül hata: sıradaki biçim grubuna geç (konum ve oynatma durumu korunur).
     * true = geçiliyor, hata ekranı gösterilmez. Hata ekranının `shouldShow`'undan çağrılır.
     */
    private tryNextSourceGroup(): boolean {
        if (this.fallbackPending) return true;
        const group = this.sourceGroups[this.activeGroup];
        // Eklentinin yüklediği başka bir medya (playlist, dublaj, hikâye) çalıyorsa gruplara dönülmez.
        if (!group || this.sourceGroups.length < 2 || !group.sources.some((s) => s.src === this.sourceManager.currentSrc)) return false;
        const code = this.videoEl.error?.code ?? this.streamErrorCode;
        this.streamErrorCode = undefined;
        if (code === 1) return false; // MEDIA_ERR_ABORTED: kullanıcı/kaynak değişimi iptali, arıza değil
        const next = this.firstPlayableGroup(this.activeGroup + 1);
        if (next === -1) return false;
        this.fallbackPending = true;
        const resumeTime = Number.isFinite(this.videoEl.duration) ? this.videoEl.currentTime : 0;
        const play = !this.videoEl.paused || !!this._options.autoplay;
        this.log.add({
            source: 'player',
            message: `Source "${group.format}" failed — falling back to "${this.sourceGroups[next]!.format}"`,
            details: { code, src: this.sourceManager.currentSrc ?? undefined },
        });
        this.dispatchEvent(new CustomEvent('hp:sourcefallback', { detail: { from: group.format, to: this.sourceGroups[next]!.format, code } }));
        // Hata olayının işlenmesi bitsin, sonra yükle (ErrorScreen/ErrorLog dinleyicileri eski kaynağı görsün).
        queueMicrotask(() => void this.activateSourceGroup(next, resumeTime, play));
        return true;
    }

    /** `preferLabel`: varsa aynı kalite etiketiyle başlar (dublaj geçişinde seçili kalite korunur). */
    private async activateSourceGroup(index: number, resumeTime: number, play: boolean, preferLabel?: string): Promise<void> {
        const group = this.sourceGroups[index];
        if (!group) return;
        this.activeGroup = index;
        this.currentSources = this.limitSources(group.sources);
        const initial = this.currentSources.find((s) => s.label === preferLabel && !this.isSourceLocked(s)) ?? this.pickInitialSource(this.currentSources)!;
        this.errorScreen.dismiss();
        this.controlBar.setQualities([], '');
        this.hlsQualitiesShown = false;
        this.activeSourceLabel = initial.label;
        if (resumeTime > 0) {
            const v = this.videoEl;
            v.addEventListener('loadedmetadata', () => (v.currentTime = resumeTime), { once: true });
            // WebKit (GStreamer) duraklatılmış yeni kaynakta erken sarmayı başa döndürüyor — bir iki kez yeniden dene.
            let tries = 0;
            const keep = (): void => {
                if (resumeTime > 0.5 && v.currentTime < 0.5 && tries++ < 2) v.currentTime = resumeTime;
                else v.removeEventListener('seeked', keep);
            };
            v.addEventListener('seeked', keep);
        }
        try {
            await this.sourceManager.load(initial.src, initial.type);
        } finally {
            this.fallbackPending = false;
        }
        this.renderSourceQualities();
        this.rewardedUnlock?.onQualitiesChanged();
        if (play) this.videoEl.play().catch(() => {});
    }

    /**
     * Çalınacak kaynak listesi: seçili dublaj dilinin `sources` / `src`'si; dil kendi kaynağını vermiyorsa (eski kullanımda
     * varsayılan dil) `sources` / `src`; o da yoksa çoklu kameranın başlangıç kamerası.
     */
    private playbackSources(o: HopePlayerOptions): HopeSourceOption[] {
        const auto = this.i18n.autoQuality;
        const mv = o.multiview?.sources?.length ? (o.multiview.sources.find((c) => c.id === o.multiview!.start) ?? o.multiview.sources[0]!) : null;
        const own: HopeSourceOption[] = o.sources?.length ? o.sources : o.src ? [{ src: o.src, label: auto }] : mv ? [{ src: mv.src, type: mv.type, label: auto }] : [];
        const tracks = o.dubbing?.tracks;
        if (!tracks?.length) return own;
        const def = Math.max(0, tracks.findIndex((t) => t.default));
        const index = this.dubbingIndex ?? def;
        const t = tracks[index];
        if (t?.sources?.length) return t.sources;
        if (!t?.src || (index === def && own.length)) return own;
        return [{ src: t.src, type: t.type, label: auto }];
    }

    /** Dublaj dili seçildi: o dilin kaynakları yüklenir; konum, oynatma, biçim (MP4'e düşüldüyse MP4) ve kalite korunur. */
    private async selectDubbing(index: number): Promise<void> {
        this.dubbingIndex = index;
        const format = this.sourceGroups[this.activeGroup]?.format;
        const label = this.activeSourceLabel;
        const resume = Number.isFinite(this.videoEl.duration) ? this.videoEl.currentTime : 0;
        const play = !this.videoEl.paused;
        this.sourceGroups = groupSources(this.playbackSources(this.playOptions), this.playOptions.sourcePriority);
        const same = this.sourceGroups.findIndex((g) => g.format === format && !cannotPlay(g, this.videoEl));
        this.fallbackPending = true;
        await this.activateSourceGroup(same >= 0 ? same : this.firstPlayableGroup(), resume, play, label);
        const t = this.playOptions.dubbing?.tracks[index];
        this.dispatchEvent(new CustomEvent('hp:dubbing', { detail: { index, label: t?.label, srclang: t?.srclang } }));
    }

    /** Hata ekranındaki "Tekrar dene": birden fazla grup varsa en öncelikli gruptan baştan başla. */
    private async retrySource(): Promise<void> {
        const owned = this.sourceGroups.some((g) => g.sources.some((s) => s.src === this.sourceManager.currentSrc));
        if (this.sourceGroups.length < 2 || !owned) return this.sourceManager.reload();
        const resumeTime = Number.isFinite(this.videoEl.duration) ? this.videoEl.currentTime : 0;
        this.fallbackPending = true;
        await this.activateSourceGroup(this.firstPlayableGroup(), resumeTime, true);
    }

    private readonly onHlsLevelsChanged = (levels: HlsQualityLevel[], activeIndex: number): void => {
        this.lastHlsLevels = levels;
        this.lastHlsActive = activeIndex;
        // Kaynak değişince boş liste gelir — önceki HLS kaynağının seviyeleri menüde (ve kilit hesabında) kalmasın.
        if (levels.length === 0 && this.hlsQualitiesShown) {
            this.hlsQualitiesShown = false;
            this.controlBar.setQualities([], '');
            return;
        }
        if (levels.length <= 1) return;
        this.hlsQualitiesShown = true;
        const label = (l: HlsQualityLevel) => `${l.height}p`;
        const gate = this.qualityGate;
        const locked = (l: HlsQualityLevel) => !!gate?.isLocked(l.height);
        // qualityLimit.max üstü seviyeler hiç kullanılmaz (menüde de yok).
        const max = this._options.qualityLimit?.max;
        const lowest = levels.reduce((a, b) => (b.height < a.height ? b : a));
        const allowed = max ? levels.filter((l) => l.height <= max) : levels;
        if (!allowed.length) allowed.push(lowest);
        // ABR üst sınırı: kilit (serbestlerin en yükseği), max ve veri tasarrufu — en düşüğü geçerli.
        const saver = this.dataSaverHeight();
        const free = allowed.filter((l) => !locked(l));
        let pool = gate ? (free.length ? free : [lowest]) : allowed;
        if (saver) {
            const under = pool.filter((l) => l.height <= saver);
            pool = under.length ? under : [pool.reduce((a, b) => (b.height < a.height ? b : a))];
        }
        const capped = !!gate || !!saver || allowed.length < levels.length;
        this.sourceManager.setMaxLevel(capped ? pool.reduce((a, b) => (b.height > a.height ? b : a)).index : -1);
        this.controlBar.setQualities(
            [
                { label: this.i18n.autoQuality, onSelect: () => this.sourceManager.setLevel(-1) },
                // Yüksekten düşüğe (hls.js artan sıralıyor) — l.index hls.js'teki gerçek seviye numarası, sıradan bağımsız.
                ...[...allowed]
                    .sort((x, y) => y.height - x.height)
                    .map((l) => ({
                        label: label(l),
                        locked: locked(l),
                        onSelect: locked(l) ? () => gate?.requestUnlock() : () => this.sourceManager.setLevel(l.index),
                    })),
            ],
            activeIndex === -1 || !levels[activeIndex] ? this.i18n.autoQuality : label(levels[activeIndex]!)
        );
        this.rewardedUnlock?.onQualitiesChanged();
    };

    // ── Fullscreen (vendor-prefix uyumlu) ───────────────────────────────

    /** iPhone Safari element tam ekranını desteklemiyor — yalnızca <video>'nun kendi (native kontrollü) tam ekranı. */
    private get iosVideo(): HTMLVideoElement & {
        webkitEnterFullscreen?: () => void;
        webkitExitFullscreen?: () => void;
        webkitDisplayingFullscreen?: boolean;
    } {
        return this.videoEl;
    }

    private requestFullscreenCompat(): void {
        if (this.audioMode) return; // ses modunda görüntü yok
        const el = this as unknown as {
            requestFullscreen?: () => Promise<void>;
            webkitRequestFullscreen?: () => void;
        };
        const videoFallback = (): void =>
            this.options.fullscreenMode === 'browser' ? this.enterBrowserFullscreen() : this.iosVideo.webkitEnterFullscreen?.();
        if (el.requestFullscreen) el.requestFullscreen().catch(videoFallback);
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
        else videoFallback();
    }

    /** Fullscreen API'siz tam ekran: player pencereyi kaplar, kontroller/altyazı/reklam bizde kalır. */
    private enterBrowserFullscreen(): void {
        const changed = (): boolean => this.dispatchEvent(new Event('fullscreenchange', { bubbles: true, composed: true }));
        void import('./plugins/browser-fullscreen').then(({ enterBrowserFullscreen }) => {
            if (this.browserFullscreen || !this.isConnected) return;
            this.browserFullscreen = enterBrowserFullscreen(this, this.videoEl, () => {
                this.browserFullscreen = null;
                changed();
            });
            changed();
        });
    }

    private exitFullscreenCompat(): void {
        if (this.browserFullscreen) {
            this.browserFullscreen();
            return;
        }
        if (this.iosVideo.webkitDisplayingFullscreen) {
            this.iosVideo.webkitExitFullscreen?.();
            return;
        }
        const doc = document as unknown as { webkitExitFullscreen?: () => void };
        if (document.exitFullscreen) void document.exitFullscreen();
        else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
    }

    private isFullscreenActive(): boolean {
        const doc = document as unknown as { webkitFullscreenElement?: Element | null };
        return (
            document.fullscreenElement === this ||
            doc.webkitFullscreenElement === this ||
            !!this.iosVideo.webkitDisplayingFullscreen ||
            !!this.browserFullscreen
        );
    }

    /** Dil değişince (ya da dil dosyası inince) tüm görünür metinler + yazı yönü. */
    private refreshAllLabels(): void {
        this.root.querySelector('.hp-root')?.setAttribute('dir', isRtl(this.i18n.lang) ? 'rtl' : 'ltr');
        this.centerPlayButton.setAttribute('aria-label', this.i18n.play);
        this.syncHostLabel();
        this.controlBar.refreshLabels();
        // Menüye yazılmış "Kapalı" / "Otomatik" yeni dilde yeniden yazılsın (dil dosyası sonradan inebilir).
        if (this.selectCaption) this.rebuildCaptions(this.activeCaptionLabel);
        if (this.hlsQualitiesShown) this.onHlsLevelsChanged(this.lastHlsLevels, this.lastHlsActive);
        this.captionRenderer.refreshLabels(this.i18n);
        if (this.captionTrackActive) this.controlBar.settingsMenu.setCaptionAppearance(this.buildCaptionAppearance());
        this.errorScreen.refreshLabels();
        this.playlistRunner?.refreshLabels();
        this.hopeStory?.refreshLabels();
        this.countdownScreen?.refreshLabels();
        this.ageGate?.refreshLabels();
        this.geoChecker?.refreshLabels();
        this.redirectScreen?.refreshLabels();
        this.transcript?.refreshLabels();
        this.interactive?.refreshLabels();
        this.multiview?.refreshLabels();
        this.share?.refreshLabels();
        this.review?.refreshLabels();
        this.reconnect?.refreshLabels();
        this.audioDescription?.refreshLabels();
        this.engagement?.refreshLabels();
        this.pluginHost?.refreshLabels();
        this.accessibility?.refreshLabels();
        this.playbackHistory?.refreshLabels();
        this.qrResume?.refreshLabels();
        this.pauseAd?.refreshLabels();
        this.castController?.refreshLabels();
        this.dubbing?.refreshLabels();
        this.onStreamAudioTracks(this.streamAudio.tracks, this.streamAudio.active);
        this.statsPanel?.refreshLabels();
        this.debugPanel?.refreshLabels();
        this.liveWallClock?.refreshLabels();
        this.loopSection?.refreshLabels();
        this.audioStage?.refreshLabels();
        this.rewardedUnlock?.refreshLabels();
        this.markProgress?.refreshLabels();
        this.unregisterSticky?.refreshLabels?.();
    }

    /** Çift dokunma hareketleri: options.tapGestures; verilmediyse mobil düzende ±10 sn (sarma butonları gizli). */
    private tapSync: Promise<void> = Promise.resolve();
    private syncTapGestures(): Promise<void> {
        // Seçenek uygulaması ve düzen değişimi aynı anda çağırabilir — sırayla, iki kez kurulmasın.
        this.tapSync = this.tapSync.then(() => this.applyTapGestures()).catch(() => {});
        return this.tapSync;
    }
    private async applyTapGestures(): Promise<void> {
        const o = this._options;
        const want = o.tapGestures ?? this.controlBar.isMobileLayout;
        const gestures = want === true ? (await import('./plugins/tap-gestures')).DEFAULT_TAP_GESTURES : want || [];
        if (gestures.length && !this.tapGestures) {
            const { installTapGestures } = await import('./plugins/tap-gestures');
            this.tapGestures = installTapGestures(
                {
                    areaEl: this.videoArea,
                    seekBy: (delta) => {
                        if (this.controlBar.seekBar.el.style.pointerEvents === 'none') return; // DAI reklam arası
                        seekBy(this.videoEl, delta);
                        this.seekFeedback.show(delta);
                        // Çift dokunuşla sarma: kısa titreşim (Android).
                        haptic();
                    },
                    togglePlay: () => (this.videoEl.paused ? void this.videoEl.play().catch(() => {}) : this.videoEl.pause()),
                    toggleFullscreen: () => (this.isFullscreenActive() ? this.exitFullscreenCompat() : this.requestFullscreenCompat()),
                    toggleMute: () => {
                        this.videoEl.muted = !this.videoEl.muted;
                    },
                },
                []
            );
        }
        this.tapGestures?.setGestures(gestures);
        // Mobil varsayılanında tek dokunuş yalnızca kontrolleri açar / kapar — beklemeden uygulanır.
        if (this.tapGestures) this.tapGestures.immediateSingle = o.tapGestures === undefined && o.tapToPlay !== true;
    }

    /** Kapsayıcı rolü + adı; sayfa kendi rol / adını verdiyse dokunulmaz. */
    private syncHostLabel(): void {
        if (!this.isConnected) return;
        if (!this.hasAttribute('role')) this.setAttribute('role', 'group');
        const current = this.getAttribute('aria-label');
        if (current !== null && current !== this.ownHostLabel) return;
        this.ownHostLabel = this.audioMode ? this.i18n.audioPlayer : this.i18n.videoPlayer;
        this.setAttribute('aria-label', this.ownHostLabel);
    }

    /** Ekran okuyucu duyuruları ayrı parçada: player'a odaklanınca / üstüne gelinince iner (duyurular yalnızca kullanıcı eyleminde). */
    private wireA11y(): void {
        this.syncHostLabel();
        if (this.announcements || this.a11yAbort) return;
        const ac = new AbortController();
        this.a11yAbort = ac;
        const load = (): void => void this.loadAnnouncements();
        for (const ev of ['focusin', 'pointerover', 'pointerdown', 'keydown']) this.addEventListener(ev, load, { capture: true, once: true, signal: ac.signal });
    }

    private announcing: Promise<Announcements | null> | null = null;
    private loadAnnouncements(): Promise<Announcements | null> {
        this.a11yAbort?.abort();
        this.a11yAbort = null;
        this.announcing ??= import('./controls/announce').then(({ installAnnouncements }) => {
            if (!this.isConnected) return (this.announcing = null);
            this.announcements = installAnnouncements({ host: this, root: this.root, video: this.videoEl, i18n: this.i18n, mount: this.videoArea, isAdPlaying: () => this.isAdPlaying() });
            return this.announcements;
        });
        return this.announcing;
    }

    private syncShortcuts(): void {
        const k = (a: Parameters<KeyboardController['keysFor']>[0]): string[] => this.keyboard.keysFor(a);
        this.controlBar.setShortcuts({ play: k('togglePlay'), captions: k('toggleCaptions'), pip: k('togglePip'), fullscreen: k('toggleFullscreen'), mute: k('toggleMute') });
    }

    /** HLS yayınının bildirdiği bölüm dosyası (kaynak değişince sıfırlanır). */
    private streamChapters: string | null = null;
    private chaptersSrc: string | null = null;
    private chaptersAbort: AbortController | null = null;
    private segmentsFromChapters = false;
    /** options.chapters ya da yayın bölümleri → seek bar bölümleri (options.segments yoksa). */
    private async syncChapters(): Promise<void> {
        const o = this._options;
        const src = o.segments?.length || o.chapters === false ? null : (o.chapters ?? this.streamChapters);
        if (src === this.chaptersSrc) return;
        this.chaptersSrc = src;
        this.chaptersAbort?.abort();
        this.chaptersAbort = null;
        if (this.segmentsFromChapters) {
            this.segmentsFromChapters = false;
            this.segments?.destroy();
            this.segments = null;
        }
        if (!src) return;
        const ac = new AbortController();
        this.chaptersAbort = ac;
        try {
            const { installSegments, loadChapters } = await import('./plugins/segments');
            const items = await loadChapters(src, this.i18n.lang, ac.signal);
            if (ac.signal.aborted || !items.length) return;
            if (this.segments) return; // bu arada options.segments geldi
            this.segments = installSegments({ videoEl: this.videoEl, seekBar: this.controlBar.seekBar }, items);
            this.segmentsFromChapters = true;
        } catch (e) {
            if (!ac.signal.aborted) this.log.add({ source: 'player', message: `Chapters could not be loaded: ${(e as Error).message}`, details: { src } });
        }
    }

    /** Klavyeyle konuma atlandı (Home / End / rakamlar) — yeni konumu duyur. */
    private announcePosition(time: number): void {
        void this.loadAnnouncements().then((a) => a?.say(this.i18n.srSeeked(durationText(time, this.i18n.lang)), 200));
    }

    /** Telefonda yatay video tam ekrana girince ekranı yatay kilitle, çıkınca bırak (options.orientationLock). */
    private orientationLocked = false;
    private lockOrientation(on: boolean): void {
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        if (!o?.lock) return;
        if (!on) {
            if (this.orientationLocked) {
                this.orientationLocked = false;
                try {
                    o.unlock();
                } catch {
                    /* desteklenmiyor */
                }
            }
            return;
        }
        const v = this.videoEl;
        if (this._options.orientationLock === false || !matchMedia('(pointer: coarse)').matches || this.audioMode || v.videoWidth <= v.videoHeight) return;
        o.lock('landscape').then(
            () => (this.orientationLocked = true),
            () => {}
        );
    }

    private readonly onFullscreenChange = (e?: Event): void => {
        const active = this.isFullscreenActive();
        this.controlBar.setFullscreenState(active);
        if (active !== this.lastFullscreen) {
            this.lastFullscreen = active;
            const mode = this.browserFullscreen ? 'browser' : this.iosVideo.webkitDisplayingFullscreen || e?.type === 'webkitendfullscreen' ? 'ios' : 'native';
            this.dispatchEvent(new CustomEvent('hp:fullscreen', { detail: { state: active ? 'enter' : 'exit', mode } }));
            this.lockOrientation(active && mode !== 'ios');
        }
        if (e?.type === 'webkitbeginfullscreen') this.showCaptionsNatively();
        else if (e?.type === 'webkitendfullscreen') this.syncCaptionsFromNative();
    };

    /**
     * iPhone native tam ekranında bizim altyazı katmanımız görünmez — seçili izi 'showing' yapıp iOS'un çizmesine bırakırız.
     */
    private showCaptionsNatively(): void {
        for (const { track } of this.subtitleTracks) if (track.mode === 'hidden') track.mode = 'showing';
    }

    /**
     * Native tam ekrandan dönüş: iOS menüsünde seçilen iz 'showing' kalır ve kendi katmanımızla çift altyazı çizilir.
     * Seçimi bizim tarafa aktarıp izi tekrar 'hidden' yaparız (hiçbiri showing değilse kullanıcı kapatmıştır).
     */
    private syncCaptionsFromNative(): void {
        if (!this.selectCaption) return;
        const showing = this.subtitleTracks.find(({ track }) => track.mode === 'showing');
        this.selectCaption(showing?.label ?? null);
    }

    // ── Oynatma durumuna göre merkez buton + otomatik gizlenme ──

    // Değer: 'hidden' (tamamen gizle — countdown/geo) ya da 'reduced' (yalnızca oynat/duraklat + ses — ads).
    private readonly chromeBlockers = new Map<string, 'hidden' | 'reduced'>();
    private get isChromeBlocked(): boolean {
        return this.chromeBlockers.size > 0;
    }
    private get isChromeFullyHidden(): boolean {
        for (const mode of this.chromeBlockers.values()) if (mode === 'hidden') return true;
        return false;
    }

    private readonly onPlay = (): void => {
        // Sürükleme bitince kaldığı yerden devam: izleyicinin oynatması değil (hp:play yok).
        if (this.hasAttribute('data-scrubbing')) return;
        // Oynat'a tıklayıp fareyi kıpırdatmayan kullanıcı için de imleç sayacı başlasın.
        if (this.matches(':hover')) this.scheduleCursorHide();
        if (!this.isChromeBlocked) {
            this.centerPlayButton.style.opacity = '0';
            this.centerPlayButton.style.pointerEvents = 'none';
            this.scheduleAutoHide();
            if (this.recentUserInput()) replayAnim(this.flashEl);
        }
        this.dispatchEvent(new CustomEvent('hp:play'));
    };

    private readonly onPause = (): void => {
        // İlerleme çubuğu sürüklenirken video durur: izleyicinin duraklatması değil (hp:pause, büyük oynat butonu yok).
        if (this.hasAttribute('data-scrubbing')) return;
        // Oynarken kurulan gizleme zamanlayıcısını iptal et — yoksa duraklatınca kontroller birazdan kayboluyordu.
        if (this.hideTimer) clearTimeout(this.hideTimer);
        this.showCursor();
        if (!this.isChromeBlocked) {
            this.centerPlayButton.style.opacity = '1';
            this.centerPlayButton.style.pointerEvents = 'auto';
            if (this.recentUserInput()) replayAnim(this.centerPlayButton);
            this.showChrome();
        }
        this.dispatchEvent(new CustomEvent('hp:pause'));
    };

    private readonly onEnded = (): void => {
        this.dispatchEvent(new CustomEvent('hp:ended'));
    };

    private lastRate = 1;
    private readonly onRateChange = (): void => {
        const v = this.videoEl;
        if (v.playbackRate === this.lastRate) return;
        this.lastRate = v.playbackRate;
        this.dispatchEvent(new CustomEvent('hp:ratechange', { detail: { rate: v.playbackRate } }));
    };

    private readonly onPointerDownFocus = (): void => {
        // preventScroll: player ekrana tam sığmıyorken focus() sayfayı kaydırıyordu — basılan butonun altından
        // kayan sayfa yüzünden bırakma başka bir kontrole (ör. seek bar) düşüyor, tıklama kayboluyordu.
        this.focus({ preventScroll: true });
        // AdDisplayContainer.initialize() bir kullanıcı jestinde çağrılmalı (IMA) — player'a ilk dokunuşta.
        this.adsController?.initializeDisplayContainerOnce();
    };

    private readonly onVideoPressStart = (e: MouseEvent | TouchEvent): void => {
        // İki parmak (yakınlaştırma) dokunuş sayılmaz.
        if ('touches' in e && e.touches.length > 1) {
            this.tapCandidate = false;
            return;
        }
        this.tapCandidate = true;
        const point = 'touches' in e ? e.touches[0] : e;
        if (!point) return;
        this.tapStartX = point.clientX;
        this.tapStartY = point.clientY;
    };

    private readonly onVideoPressEnd = (e: MouseEvent | TouchEvent): void => {
        if (!this.tapCandidate) return;
        this.tapCandidate = false;
        if (this.isChromeBlocked) return;
        if (this.gestureControls?.isCurrentlyHolding()) return;

        const isTouch = 'changedTouches' in e;
        // Dokunmadan hemen sonra gelen uyumluluk mouse olayları — dokunuş zaten işlendi.
        if (!isTouch && Date.now() - this.lastTouchEndAt < 800) return;
        if (isTouch) this.lastTouchEndAt = Date.now();
        const point = isTouch ? e.changedTouches[0] : e;
        if (point) {
            const moved = Math.hypot(point.clientX - this.tapStartX, point.clientY - this.tapStartY);
            if (moved > TAP_MAX_MOVE_PX) {
                // Dokunuş değil kaydırma — dokunmatikte kontrolleri göster (pointermove artık açmıyor).
                if (isTouch && !this.isChromeBlocked) this.scheduleAutoHide();
                return;
            }
        }
        const pointer = isTouch ? 'touch' : (this.lastPointerType as 'mouse' | 'pen');
        const singleTap = (): void =>
            this.onBackgroundTap(pointer, () => {
                if (this.videoEl.paused) void this.videoEl.play().catch(() => {});
                else this.videoEl.pause();
            });
        // Bu bölgede çift dokunma hareketi varsa tek dokunuş, ikinci dokunuş gelmezse uygulanır.
        if (point && this.tapGestures?.handleTap(point.clientX, pointer === 'pen' ? 'pen' : pointer, singleTap)) return;
        singleTap();
    };

    /**
     * Dar player'da kontrol çubuğu (alt satır + seek bar) yüksekliğin yarısını kaplıyor ve seek bar ortadaki play
     * butonunun içinden geçiyordu — butonun ortasına dokunmak videoyu sarıyordu. Buton seek bar'ın üstündeki boş
     * alanın ortasına alınır, sığmazsa küçülür (en az 40px).
     */
    private layoutCenterPlay(): void {
        const area = this.videoArea;
        const areaRect = area.getBoundingClientRect();
        const seekRect = this.controlBar.seekBar.el.getBoundingClientRect();
        const reset = (): void => {
            area.removeAttribute('data-center-play-shifted');
            area.style.removeProperty('--hp-center-play-size');
            area.style.removeProperty('--hp-center-play-shift');
            area.style.removeProperty('--hp-center-play-shift-x');
        };
        if (!areaRect.height || !seekRect.height || !area.hasAttribute('data-compact')) return reset();
        const fullSize = 64;
        // Kompaktta seek bar en altta — boş alanın sınırı buton satırı.
        const freeBottom = this.controlBar.bottomRow.getBoundingClientRect().top - areaRect.top - 8;
        // Ortada zaten sığıyorsa dokunma.
        if (areaRect.height / 2 + fullSize / 2 <= freeBottom) return reset();
        const size = Math.max(40, Math.min(56, freeBottom - 12));
        // Seek bar'ın hemen üstü — görsel merkeze olabildiğince yakın (en tepeye yapışmasın).
        const centerY = Math.max(size / 2 + 6, freeBottom - size / 2);
        const shift = Math.round(centerY - areaRect.height / 2);
        // En dar ekranda (≈320px) buton üst bara (ayarlar/PiP) değebiliyor — o zaman üst barın soluna kaydır.
        let shiftX = 0;
        const top = this.controlBar.topEl.getBoundingClientRect();
        if (top.width > 0 && centerY - size / 2 < top.bottom - areaRect.top) {
            const maxCenterX = top.left - areaRect.left - 8 - size / 2;
            if (areaRect.width / 2 > maxCenterX) shiftX = Math.round(Math.max(size / 2 + 8, maxCenterX) - areaRect.width / 2);
        }
        area.setAttribute('data-center-play-shifted', '');
        area.style.setProperty('--hp-center-play-shift-x', `${shiftX}px`);
        area.style.setProperty('--hp-center-play-size', `${size}px`);
        area.style.setProperty('--hp-center-play-shift', `${shift}px`);
    }

    /** Dar player'da dokunmatikte oynat/duraklat yerine kontrolleri göster/gizle (options.tapToPlay). */
    private tapTogglesPlay(pointer: string): boolean {
        if (this.tapToPlay !== 'auto') return this.tapToPlay;
        if (pointer === 'mouse') return true;
        return !this.videoArea.hasAttribute('data-compact') || this.isFullscreenActive();
    }

    /** Videonun boş alanına tek dokunuş/tık: ya `togglePlay` ya da (dar player'da) kontrolleri aç/kapa. */
    private onBackgroundTap(pointer: string, togglePlay: () => void): void {
        if (this.tapTogglesPlay(pointer)) {
            togglePlay();
            return;
        }
        // YouTube mobil gibi: kontroller açık ve video oynuyorsa gizle, değilse göster (gizleme sayacıyla).
        if (this.chromeVisible && !this.videoEl.paused) {
            if (this.hideTimer) clearTimeout(this.hideTimer);
            this.setChromeOpacity('0');
        } else {
            this.scheduleAutoHide();
        }
    }

    private readonly onVideoPressCancel = (): void => {
        this.tapCandidate = false;
    };

    private showChrome(): void {
        this.setChromeOpacity('1');
    }

    /** Açık panel (klip seçici, notlar…) varken kontroller otomatik gizlenmez. */
    private readonly chromeHolds = new Set<string>();
    private holdChrome(key: string, hold: boolean): void {
        if (hold) {
            this.chromeHolds.add(key);
            if (this.hideTimer) clearTimeout(this.hideTimer);
            this.hideTimer = null;
            if (!this.isChromeBlocked) this.showChrome();
        } else if (this.chromeHolds.delete(key)) {
            this.scheduleAutoHide();
        }
    }

    /** Chrome görünürlüğünün tek giriş noktası — altyazı da haberdar olur (kontroller gizlenince en alta iner). */
    private setChromeOpacity(value: '0' | '1'): void {
        this.chromeEl.style.opacity = value;
        const changed = this.chromeVisible !== (value === '1');
        this.chromeVisible = value === '1';
        if (changed) this.dispatchEvent(new CustomEvent('hp:controls', { detail: { visible: this.chromeVisible } }));
        // Kontrollerin üstüne binmemek için yer değiştiren katmanlar (ör. sponsor logosu) kontroller gizliyken köşeye döner.
        // Host'a değil video alanına: constructor'da da çağrılıyor ve createElement ile oluşturulan custom element
        // constructor'da kendine attribute ekleyemez (NotSupportedError).
        this.videoArea?.toggleAttribute('data-chrome-hidden', !this.chromeVisible);
        // captionRenderer constructor'da chrome'dan SONRA kuruluyor — o ana kadarki çağrılar için güvenli.
        this.captionRenderer?.setChromeVisible(this.chromeVisible);
        // Gizli seek bar her karede çizilmez.
        this.controlBar?.seekBar.setShown(this.chromeVisible);
        this.updateMiniProgress();
    }

    /** İnce ilerleme çizgisi: yalnızca kontroller gizliyken; reklam/giriş ekranı (chrome bloklu) sırasında değil. */
    private updateMiniProgress(): void {
        this.miniProgress?.setVisible(!this.chromeVisible && !this.isChromeBlocked);
    }

    /**
     * Plugin (ads/countdown/geo) chrome'u kendi key'iyle gizler; unblockChrome aynı key'le açar.
     * 'reduced' (ads): yalnızca oynat/duraklat + ses kalır. Merkez buton her modda gizli.
     */
    blockChrome(key: string, mode: 'hidden' | 'reduced' = 'hidden'): void {
        const adStart = key === 'ads' && !this.chromeBlockers.has('ads');
        this.chromeBlockers.set(key, mode);
        if (adStart) this.onAdPhase();
        this.updateMiniProgress();
        if (this.hideTimer) clearTimeout(this.hideTimer);
        this.centerPlayButton.style.opacity = '0';
        this.centerPlayButton.style.pointerEvents = 'none';
        if (this.isChromeFullyHidden) {
            this.setChromeOpacity('0');
            this.chromeEl.style.pointerEvents = 'none';
        } else {
            // pointerEvents'e inline dokunma — CSS'teki pointer-events-none'ı ezip reklamın "Reklamı Geç" butonunu kapatırdı.
            this.setChromeOpacity('1');
        }
        this.controlBar.setAdMode(this.chromeBlockers.get('ads') === 'reduced');
    }

    /** Bloklayan plugin işini bitirince çağırır — başka bir blocker hâlâ aktifse chrome açılmaz. */
    unblockChrome(key: string): void {
        const adEnd = key === 'ads' && this.chromeBlockers.has('ads');
        this.chromeBlockers.delete(key);
        if (adEnd) this.onAdPhase();
        this.updateMiniProgress();
        this.controlBar.setAdMode(this.chromeBlockers.get('ads') === 'reduced');
        if (this.isChromeBlocked) {
            if (this.isChromeFullyHidden) {
                this.setChromeOpacity('0');
                this.chromeEl.style.pointerEvents = 'none';
            } else {
                // bkz. blockChrome'daki not — pointerEvents'a KASITLI dokunulmuyor.
                this.setChromeOpacity('1');
                this.chromeEl.style.pointerEvents = '';
            }
            return;
        }

        this.chromeEl.style.pointerEvents = '';
        if (this.videoEl.paused) {
            this.centerPlayButton.style.opacity = '1';
            this.centerPlayButton.style.pointerEvents = 'auto';
            this.showChrome();
        } else {
            this.scheduleAutoHide();
        }
    }

    /** DAI reklam arası boyunca kullanıcı reklamın İÇİNE seek edemesin diye (sunucu taraflı eklenen reklamlar seekable aralığın parçası). */
    disableSeeking(): void {
        this.controlBar.setSeekingEnabled(false);
        this.controlBar.seekBar.el.style.pointerEvents = 'none';
        this.controlBar.seekBar.el.style.opacity = '0.5';
    }

    enableSeeking(): void {
        this.controlBar.setSeekingEnabled(true);
        this.controlBar.seekBar.el.style.pointerEvents = '';
        this.controlBar.seekBar.el.style.opacity = '';
    }

    private readonly onPointerMove = (e: PointerEvent): void => {
        // Dokunmatikte pointermove kontrolleri AÇMAZ, yalnızca açıksa süresini uzatır: Android'de (ör. Honor/Magic OS)
        // parmak dokunurken 1-2px kayıp pointermove üretiyor — kontroller açılıp hemen ardından gelen dokunuş
        // ("açıksa gizle") onları kapatıyor, toolbar yanıp sönüyordu. Dokunmada aç/kapa kararı onBackgroundTap'te.
        if (e.pointerType !== 'mouse') {
            if (this.chromeVisible) this.scheduleAutoHide();
            return;
        }
        // chromeEl pointer-events-none; olay yolunda yalnızca imleç bir kontrolün (pointer-events-auto) üzerindeyse görünür.
        this.pointerOverControls = e.composedPath().includes(this.chromeEl);
        this.scheduleAutoHide();
        if (e.pointerType === 'mouse') this.scheduleCursorHide();
    };

    private readonly onPointerLeave = (e: PointerEvent): void => {
        if (e.pointerType !== 'mouse') return;
        this.pointerOverControls = false;
        this.scheduleAutoHide();
        this.showCursor();
    };

    /** Fare kıpırdadı: imleci göster, hareketsiz kalırsa gizlemek için sayacı yeniden kur (tailwind.css `:host([data-cursor-hidden])`). */
    private scheduleCursorHide(): void {
        this.showCursor();
        if (this.cursorHideDelayMs === null) return;
        this.cursorTimer = setTimeout(() => {
            this.cursorTimer = null;
            // Duraklatılmışken, menü açıkken ya da imleç bir kontrolün üzerindeyken gizleme (YouTube gibi).
            if (this.videoEl.paused || this.pointerOverControls || this.controlBar.settingsMenu.isOpen) return;
            this.setAttribute('data-cursor-hidden', '');
        }, this.cursorHideDelayMs);
    }

    private showCursor(): void {
        if (this.cursorTimer) clearTimeout(this.cursorTimer);
        this.cursorTimer = null;
        this.removeAttribute('data-cursor-hidden');
    }

    /** options.audio: sahneyi kurar, günceller (konum / boyut / devir canlı değişebilir) ya da kaldırır. */
    private async applyAudioMode(options: HopePlayerOptions): Promise<void> {
        const audio = options.audio ? (options.audio === true ? {} : options.audio) : null;
        this.audioMode = !!audio;
        this.toggleAttribute('data-audio', !!audio);
        this.syncHostLabel();
        this.controlBar.setAudioMode(!!audio);
        this.toggleAttribute('data-audio-compact', audio?.layout === 'compact');
        if (!audio) {
            this.controlBar.setAudioBar(null);
            this.audioStage?.destroy();
            this.audioStage = null;
            return;
        }
        // Ses modunda kontroller hiç gizlenmez.
        if (this.hideTimer) clearTimeout(this.hideTimer);
        this.hideTimer = null;
        if (!this.isChromeBlocked) this.showChrome();
        if (!this.audioStage) {
            const { installAudioStage } = await import('./plugins/audio');
            if (!this.audioMode) return; // import sırasında ses modu kapatıldı
            this.audioStage ??= installAudioStage(
                {
                    videoEl: this.videoEl,
                    layerEl: this.root.querySelector<HTMLDivElement>('.media-layer')!,
                    poster: () => this._options.poster ?? this.getAttribute('poster') ?? undefined,
                    togglePlay: () => (this.videoEl.paused ? void this.play().catch(() => {}) : this.videoEl.pause()),
                    play: () => void this.play().catch(() => {}),
                    i18n: this.i18n,
                    setBarMeta: (meta) => this.controlBar.setAudioBar(meta),
                },
                audio
            );
        } else {
            this.audioStage.update(audio);
        }
    }

    /** Ads plugin'ini bir kez kurar; erken (paralel) başlatılan kurulum varsa onu bekler. */
    private installAdsOnce(options: HopePlayerOptions): Promise<void> {
        if (!options.ads || this.adsController) return Promise.resolve();
        if (!this.adsInstall) {
            const adsOptions: AdsOptions = options.ads === true ? {} : options.ads;
            this.adsInstall = (async () => {
                // Reklamsız entegrasyonlarda bu import hiç tetiklenmez — bkz. plan:
                // "eklenmeyen plugin yük bindirmemeli" (dinamik import = ayrı chunk).
                await privacyReady();
                if (!getPrivacy().ads) {
                    // Gizlilik: reklam onayı yok — içerik reklamsız başlar; onay gelirse onPrivacyChanged kurar.
                    this.prerollGate.release(true);
                    this.adsInstall = null;
                    return;
                }
                const { installAds } = await import('./plugins/ads');
                this.adsController = await installAds(
                    {
                        videoEl: this.videoEl,
                        hostEl: this,
                        adLayerEl: this.adLayerEl,
                        hideChrome: () => this.blockChrome('ads', 'reduced'),
                        showChrome: () => this.unblockChrome('ads'),
                        // IMA'nın KENDİ UI'ı üzerinden (ör. reklam video'suna
                        // tıklama) duraklatılır/devam ettirilirse toolbar'ımızın
                        // ikonu da senkron kalsın diye.
                        onAdPlayStateChange: () => this.controlBar.refreshAdPlayState(),
                        locale: this.localeCode,
                        prerollGate: this.prerollGate,
                        log: (entry) => this.log.add({ source: 'ads', ...entry }),
                        onAdProgress: (info) => this.controlBar.setAdInfo(info),
                        // Sürekli oynatma (vconp): playlist / story bir sonraki içeriği kendiliğinden başlatıyorsa.
                        isContinuousPlayback: () => {
                            const o = this._options;
                            const auto = (v: unknown) => !!v && (v as { autoplayNext?: boolean }).autoplayNext !== false;
                            return auto(o.playlist) || auto(o.story);
                        },
                        audioPoster: (() => {
                            if (!options.audio) return undefined;
                            const a = options.audio === true ? {} : options.audio;
                            return a.adPoster ? new URL(a.adPoster, document.baseURI).href : undefined;
                        })(),
                        transformTag: (url, type) => this.adTagTransform(url, type),
                        labels: () => this.i18n,
                        isAtLiveEdge: () => this.isAtLiveEdge(),
                        seekToLiveEdge: () => this.seekToLiveEdge(),
                        surface: {
                            videoEl: this.videoEl,
                            containerEl: this.videoArea,
                            enterFullscreen: () => this.requestFullscreenCompat(),
                            labels: () => this.i18n,
                        },
                    },
                    adsOptions
                );
            })().catch((err) => {
                // Plugin parçası yüklenemedi — içerik reklamsız oynar, bekleyen oynatma isteği başlar.
                this.prerollGate.release(true);
                this.adsInstall = null;
                this.dispatchEvent(new CustomEvent('hp:aderror', { detail: { message: String(err) } }));
            });
        }
        return this.adsInstall;
    }

    /** Preroll beklemesi başladı / bitti: halka döner, toolbar görünür kalır, oynat butonu "duraklat" görünür. */
    private onPrerollWaitChange(waiting: boolean): void {
        this.controlBar.setPendingPlay(waiting);
        this.controlBar.setLoading('preroll', waiting);
        if (this.isChromeBlocked) return;
        // Bekleme sırasında merkez "oynat" butonu görünmesin (video teknik olarak duraklatılmış durumda).
        const showCenter = !waiting && this.videoEl.paused;
        this.centerPlayButton.style.opacity = showCenter ? '1' : '0';
        this.centerPlayButton.style.pointerEvents = showCenter ? 'auto' : 'none';
    }

    /** Preroll beklenirken basılan oynat/duraklat (buton, Space/K) beklemeyi iptal eder. */
    private cancelPrerollWait(): boolean {
        if (!this.prerollGate.isWaiting) return false;
        this.prerollGate.cancelIntent();
        return true;
    }

    /** Yükleme halkası açılınca kontroller görünür kalır ve gizlenmez; kapanınca normal otomatik gizleme sürer. */
    private onLoadingChange(loading: boolean): void {
        this.loadingActive = loading;
        if (loading) {
            if (this.hideTimer) clearTimeout(this.hideTimer);
            this.hideTimer = null;
            if (!this.isChromeFullyHidden) this.showChrome();
        } else if (!this.videoEl.paused && !this.isChromeBlocked) {
            this.scheduleAutoHide();
        }
    }

    private readonly scheduleAutoHide = (): void => {
        this.showChrome();
        if (this.hideTimer) clearTimeout(this.hideTimer);
        if (this.videoEl.paused || this.loadingActive) return;
        // Ses modunda kontroller hep görünür.
        if (this.audioMode) return;
        this.hideTimer = setTimeout(() => {
            // Duraklatılmışken, yüklenirken, fare kontrollerin üzerindeyken ya da ayarlar menüsü açıkken gizleme.
            if (this.audioMode || this.videoEl.paused || this.loadingActive || this.pointerOverControls || this.controlBar.settingsMenu.isOpen || this.chromeHolds.size) return;
            this.setChromeOpacity('0');
        }, this.lastPointerType === 'mouse' ? this.autoHideDelayMs : Math.max(this.autoHideDelayMs, TOUCH_AUTO_HIDE_DELAY_MS));
    };
}
