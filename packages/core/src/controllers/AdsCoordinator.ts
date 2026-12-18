import type { ControlBar } from '../controls/ControlBar';
import type { ErrorLog } from '../debug/ErrorLog';
import type { SourceManager } from '../hls/SourceManager';
import type { HopeLocaleStrings } from '../i18n/types';
import type { AdsController } from '../plugins/ads';
import { DEFAULT_PREROLL_TIMEOUT_MS, expectsPreroll, type PrerollGate } from '../plugins/ads/PrerollGate';
import { preconnectAdHosts } from '../plugins/ads/preconnect';
import type { AdTriggers } from '../plugins/ad-triggers';
import type { DaiController } from '../plugins/dai';
import type { PauseAd } from '../plugins/pause-ad';
import type { SponsorshipLayer } from '../plugins/sponsorship';
import type { SsaiController } from '../plugins/ssai';
import type { Scte35Tracker } from '../scte35';
import type { AdsOptions, HopePlayerOptions, Scte35Signal, SsaiOptions } from '../types';
import { getPrivacy, privacyReady } from '../utils/privacy';
import { type FeatureRegistry, featureKey } from './FeatureSlot';
import type { FullscreenController } from './FullscreenController';

export interface AdsContext {
    host: HTMLElement;
    video: HTMLVideoElement;
    videoArea: HTMLElement;
    adLayer: HTMLElement;
    /** Preroll kapısı — videonun ilk play / pause dinleyicisi olmalı, bu yüzden player en başta kurar. */
    gate: PrerollGate;
    i18n: HopeLocaleStrings;
    sources: SourceManager;
    fullscreen: FullscreenController;
    features: FeatureRegistry;
    log: ErrorLog;
    options(): HopePlayerOptions;
    locale(): string;
    controlBar(): ControlBar;
    /** Kontroller bir eklenti tarafından kapalı (geri sayım, yaş kapısı…). */
    chromeBlocked(): boolean;
    blockChrome(): void;
    unblockChrome(): void;
    isAdPlaying(): boolean;
    casting(): boolean;
    contentKey(): string;
    transformTag(url: string, type: 'preroll' | 'midroll' | 'postroll'): Promise<string>;
    isAtLiveEdge(): boolean;
    seekToLiveEdge(): void;
    disableSeeking(): void;
    enableSeeking(): void;
}

/** Sürekli oynatma (vconp): playlist / story bir sonraki içeriği kendiliğinden başlatıyorsa. */
export function continuousPlayback(o: HopePlayerOptions): boolean {
    const auto = (v: unknown): boolean => !!v && (v as { autoplayNext?: boolean }).autoplayNext !== false;
    return auto(o.playlist) || auto(o.story);
}

/** Reklamların tek sahibi: IMA, preroll kapısı, duraklatma reklamı, tetikleyiciler, sponsorluk, DAI ve SCTE-35. */
export class AdsCoordinator {
    /** Preroll gelene kadar oynatmayı tutan kapı. */
    readonly gate: PrerollGate;
    /** Kurulu IMA eklentisi (reklamsız / onaysızken null). */
    ima: AdsController | null = null;
    private installing: Promise<void> | null = null;
    private dai: DaiController | null = null;
    private readonly pauseAd;
    private readonly triggers;
    private readonly sponsorship;
    private scte35: Scte35Tracker | null = null;
    private scte35Queue: Scte35Signal[] | null = null;
    private ssai: SsaiController | null = null;
    private ssaiLoad: Promise<SsaiController | null> | null = null;
    private readonly scte35Sink = (s: Scte35Signal): void => {
        if (this.scte35) this.scte35.push(s);
        else this.scte35Queue?.push(s);
    };

    constructor(private readonly ctx: AdsContext) {
        this.gate = ctx.gate;
        this.pauseAd = ctx.features.slot<PauseAd>();
        this.triggers = ctx.features.slot<AdTriggers>();
        this.sponsorship = ctx.features.slot<SponsorshipLayer>();
    }

    /** Kaynak yüklenmeden önce: kapı kurulur, reklam sunucularına bağlanılır, IMA kaynakla paralel iner. */
    prepare(options: HopePlayerOptions): void {
        if (!options.ads || this.ima) return;
        const adsOptions: AdsOptions = options.ads === true ? {} : options.ads;
        // Kapı kaynak yüklenmeden / autoplay denenmeden önce kurulur — içerik preroll'dan önce oynamasın.
        if (expectsPreroll(adsOptions) && !this.gate.isArmed) this.gate.arm(adsOptions.prerollTimeoutMs ?? DEFAULT_PREROLL_TIMEOUT_MS);
        preconnectAdHosts();
        // Geri sayım / yaş kapısı varken reklam sonra istenir.
        if (!options.countdownScreen && !options.ageGate) void this.install(options);
    }

    /** IMA eklentisini bir kez kurar; erken (paralel) başlatılan kurulum varsa onu bekler. */
    install(options: HopePlayerOptions): Promise<void> {
        if (!options.ads || this.ima) return Promise.resolve();
        if (!this.installing) {
            const adsOptions: AdsOptions = options.ads === true ? {} : options.ads;
            this.installing = this.load(options, adsOptions).catch((err) => {
                // Parça yüklenemedi — içerik reklamsız oynar, bekleyen oynatma isteği başlar.
                this.gate.release(true);
                this.installing = null;
                this.ctx.host.dispatchEvent(new CustomEvent('hp:aderror', { detail: { message: String(err) } }));
            });
        }
        return this.installing;
    }

    private async load(options: HopePlayerOptions, adsOptions: AdsOptions): Promise<void> {
        const c = this.ctx;
        await privacyReady();
        if (!getPrivacy().ads) {
            // Reklam onayı yok — içerik reklamsız başlar; onay gelirse onPrivacy kurar.
            this.gate.release(true);
            this.installing = null;
            return;
        }
        const { installAds } = await import('../plugins/ads');
        const audio = options.audio ? (options.audio === true ? {} : options.audio) : null;
        this.ima = await installAds(
            {
                videoEl: c.video,
                hostEl: c.host,
                adLayerEl: c.adLayer,
                hideChrome: () => c.blockChrome(),
                showChrome: () => c.unblockChrome(),
                // IMA'nın kendi UI'ından duraklatma / devam: kontrol çubuğu ikonu senkron kalsın.
                onAdPlayStateChange: () => c.controlBar().refreshAdPlayState(),
                locale: c.locale(),
                prerollGate: this.gate,
                log: (entry) => c.log.add({ source: 'ads', ...entry }),
                onAdProgress: (info) => c.controlBar().setAdInfo(info),
                isContinuousPlayback: () => continuousPlayback(c.options()),
                audioPoster: audio?.adPoster ? new URL(audio.adPoster, document.baseURI).href : undefined,
                transformTag: (url, type) => c.transformTag(url, type),
                labels: () => c.i18n,
                isAtLiveEdge: () => c.isAtLiveEdge(),
                seekToLiveEdge: () => c.seekToLiveEdge(),
                surface: { videoEl: c.video, containerEl: c.videoArea, enterFullscreen: () => c.fullscreen.enter(), labels: () => c.i18n },
            },
            adsOptions
        );
    }

    /** Kaynak başladıktan sonra: IMA, sponsorluk ve tetikleyiciler. */
    async apply(options: HopePlayerOptions): Promise<void> {
        await this.install(options);
        await this.applySponsorship(options);
        await this.applyTriggers(options);
    }

    /** Eklentilerden sonra: duraklatma reklamı ve DAI. */
    async applyLate(options: HopePlayerOptions): Promise<void> {
        const c = this.ctx;
        await this.pauseAd.keyed(
            options.pauseAd?.adUnitPath && getPrivacy().ads ? featureKey(options.pauseAd) : '',
            () => import('../plugins/pause-ad'),
            (m) => m.installPauseAd({ videoEl: c.video, hostEl: c.host, videoArea: c.videoArea, i18n: c.i18n, isBlocked: () => c.chromeBlocked() }, options.pauseAd!)
        );
        if (options.dai && !this.dai) {
            const { installDai } = await import('../plugins/dai');
            this.dai = await installDai(
                {
                    videoEl: c.video,
                    hostEl: c.host,
                    adUiEl: c.adLayer,
                    loadStreamUrl: (url, type) => c.sources.load(url, type),
                    engines: () => ({ hls: c.sources.hlsInstance, dash: c.sources.dashPlayer }),
                    disableSeeking: () => c.disableSeeking(),
                    enableSeeking: () => c.enableSeeking(),
                },
                options.dai
            );
        }
    }

    private async applyTriggers(options: HopePlayerOptions): Promise<void> {
        const c = this.ctx;
        const opts = getPrivacy().ads ? options.adTriggers : undefined;
        await this.triggers.persistent(
            !!(opts?.endpoint || opts?.config),
            () => import('../plugins/ad-triggers'),
            ({ installAdTriggers }) =>
                installAdTriggers(
                    {
                        hostEl: c.host,
                        videoEl: c.video,
                        overlayEl: c.videoArea,
                        i18n: c.i18n,
                        log: (entry) => c.log.add({ source: 'ads', ...entry }),
                        isBlocked: () => c.chromeBlocked() || c.isAdPlaying() || c.casting(),
                        isFullscreen: () => c.fullscreen.active,
                        isNativeFullscreen: () => c.fullscreen.nativeActive,
                        contentKey: () => c.contentKey(),
                    },
                    opts!
                ),
            (f) => f.update(opts!)
        );
    }

    private async applySponsorship(options: HopePlayerOptions): Promise<void> {
        const c = this.ctx;
        const opts = options.sponsorship;
        await this.sponsorship.persistent(
            !!opts?.endpoint,
            () => import('../plugins/sponsorship'),
            ({ installSponsorship }) =>
                installSponsorship({ hostEl: c.host, videoEl: c.video, overlayEl: c.videoArea, i18n: c.i18n, log: (entry) => c.log.add({ source: 'player', ...entry }) }, opts!),
            (f) => f.update(opts!)
        );
    }

    /** Reklam onayı değişti: geri çekilince sayfa içi reklamlar kalkar, verilince kurulur. */
    onPrivacy(ads: boolean, connected: boolean): void {
        const o = this.ctx.options();
        if (!ads) {
            this.pauseAd.destroy();
            this.triggers.destroy();
        } else if (connected) {
            if (o.ads && !this.ima) void this.install(o);
            void this.applyTriggers(o);
        }
    }

    /** `scte35` / `ads.live.scte35`: sinyal okuma açılır; parça inene kadar gelen sinyaller sırada bekler. */
    applyScte35(on: boolean): void {
        this.ctx.sources.setScte35(on ? this.scte35Sink : null);
        if (!on) {
            this.scte35?.destroy();
            this.scte35 = null;
            this.scte35Queue = null;
            return;
        }
        if (this.scte35 || this.scte35Queue) return;
        this.scte35Queue = [];
        void import('../scte35').then(({ Scte35Tracker }) => {
            if (!this.scte35Queue) return;
            const tracker = new Scte35Tracker(this.ctx.host);
            this.scte35 = tracker;
            for (const s of this.scte35Queue) tracker.push(s);
            this.scte35Queue = null;
        });
    }

    /** `ssai`: yayına gömülü reklam ve HLS Interstitials — parça hls.js ile birlikte iner. */
    applySsai(value: boolean | SsaiOptions | undefined): void {
        const opts = value ? (value === true ? {} : value) : null;
        if (!opts) {
            this.ctx.sources.setSsai(null);
            this.dropSsai();
            return;
        }
        this.ssai?.update(opts);
        const c = this.ctx;
        this.ssaiLoad ??= import('../plugins/ssai').then(({ installSsai }) => {
            if (!this.ssaiLoad) return null;
            this.ssai = installSsai(
                {
                    host: c.host,
                    video: c.video,
                    videoArea: c.videoArea,
                    i18n: c.i18n,
                    blockChrome: () => c.blockChrome(),
                    unblockChrome: () => c.unblockChrome(),
                    setAdInfo: (info) => c.controlBar().setAdInfo(info),
                    disableSeeking: () => c.disableSeeking(),
                    enableSeeking: () => c.enableSeeking(),
                    log: (entry) => c.log.add({ source: 'ads', ...entry }),
                },
                opts
            );
            return this.ssai;
        });
        const load = this.ssaiLoad;
        c.sources.setSsai(() => load.then((ssai) => (ssai ? (hls, events) => ssai.attachHls(hls as Parameters<SsaiController['attachHls']>[0], events) : null)));
    }

    /** SSAI reklamı oynuyorsa toolbar düğmelerinin hedefi. */
    ssaiPlayback(): SsaiController | null {
        return this.ssai?.active ? this.ssai : null;
    }

    private dropSsai(): void {
        this.ssai?.destroy();
        this.ssai = null;
        this.ssaiLoad = null;
    }

    /** Yeni kaynak: önceki yayının açık reklam arası unutulur. */
    onSourceLoad(): void {
        this.scte35?.reset();
        this.ssai?.reset();
    }

    /** Preroll bekleniyorsa oynatma isteği kapıda tutulur. */
    interceptPlay(): boolean {
        return this.gate.interceptPlay();
    }

    /** Preroll beklenirken basılan oynat / duraklat beklemeyi iptal eder. */
    cancelWait(): boolean {
        if (!this.gate.isWaiting) return false;
        this.gate.cancelIntent();
        return true;
    }

    /** İçerik TV'de: yerel reklam durur, bekleyen preroll bırakılır. */
    setRemote(remote: boolean): void {
        this.ima?.setRemote(remote);
        if (remote) this.gate.release(false);
    }

    /** Açık tetikleyici reklamını kapat. */
    closeTrigger(): void {
        this.triggers.instance?.close('user');
    }

    /** Sayfadan çıkınca: IMA ve DAI kalkar, kapı açılır (geri eklenince baştan kurulur). */
    teardown(): void {
        this.ima?.destroy();
        this.ima = null;
        this.installing = null;
        this.dai?.destroy();
        this.dai = null;
        this.dropSsai();
        this.gate.release(false);
    }
}
