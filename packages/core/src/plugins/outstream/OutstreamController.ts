import { loadImaSdk } from '../ads/loadImaSdk';
import { generateVastUrl, mergeCustParams } from '../ads/generateVastUrl';
import { markLinearAd } from '../shared/adOverlays';
import { createIcon } from '../../icons/Icon';
import { getPrivacy, privacyReady } from '../../utils/privacy';
import { privacyAdTag } from '../../utils/privacy-adtag';
import type { HopeLocaleStrings } from '../../i18n/types';
import type { OutstreamOptions } from '../../types';

export interface OutstreamContext {
    hostEl: HTMLElement;
    videoArea: HTMLElement;
    videoEl: HTMLVideoElement;
    adLayerEl: HTMLElement;
    locale: string;
    labels(): HopeLocaleStrings;
    /** Toolbar reklam moduna girer / çıkar (oynat-duraklat + ses + "Reklam · 0:07"). */
    setAdMode(on: boolean): void;
    /** Toolbar'daki reklam geri sayımı; null → gizle. */
    onAdProgress(info: { remaining: number; position: number; total: number } | null): void;
    /** Reklam duraklatıldı / devam etti: toolbar ikonu tazelensin. */
    onAdPlayStateChange(): void;
    log?(entry: { message: string; details?: Record<string, string | number | boolean | undefined> }): void;
}

type Phase = 'idle' | 'requesting' | 'ready' | 'playing' | 'done';
type OutstreamState = 'fill' | 'nofill' | 'start' | 'pause' | 'resume' | 'complete' | 'close';

/** Reklam alan ekrana bir ekran boyu yaklaşınca istenir. */
const REQUEST_MARGIN = '100% 0px 100% 0px';
const DEFAULT_CLOSE_AFTER = 5;
/** Kapanma animasyonu bitince reklam yöneticisi kaldırılır (son kare animasyonda görünsün). */
const COLLAPSE_MS = 500;
const PROGRESS_MS = 250;

/** '2:1' / '2 / 1' / 2 → CSS aspect-ratio; geçersizse null. */
function parseRatio(v: string | number | undefined): string | null {
    if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? String(v) : null;
    const m = v?.trim().match(/^(\d+(?:\.\d+)?)\s*(?:[:/]\s*(\d+(?:\.\d+)?))?$/);
    if (!m || Number(m[1]) <= 0 || (m[2] !== undefined && Number(m[2]) <= 0)) return null;
    return m[2] !== undefined ? `${m[1]} / ${m[2]}` : m[1]!;
}

/** İçerik videosu olmadan yalnızca reklam: görünür olunca açılır ve sessiz başlar, bitince kapanır. */
export class OutstreamController {
    private ima: typeof google.ima | null = null;
    private container: google.ima.AdDisplayContainer | null = null;
    private loader: google.ima.AdsLoader | null = null;
    private manager: google.ima.AdsManager | null = null;
    private phase: Phase = 'idle';
    private readonly tags: string[];
    private tagIndex = 0;
    private readonly threshold: number;
    private visible = false;
    /** Görünürlük yüzünden duraklatıldı (geri gelince devam). */
    private pausedByView = false;
    /** Kullanıcı toolbar'dan duraklattı (görünür olunca kendiliğinden başlamaz). */
    private pausedByUser = false;
    private adPaused = false;
    private volumeBeforeMute = 1;
    private started = false;
    private podPosition = 1;
    private podTotal = 1;
    private nearObserver: IntersectionObserver | null = null;
    private viewObserver: IntersectionObserver | null = null;
    private resizeObserver: ResizeObserver | null = null;
    private closeTimer: ReturnType<typeof setTimeout> | null = null;
    private teardownTimer: ReturnType<typeof setTimeout> | null = null;
    private progressTimer: ReturnType<typeof setInterval> | null = null;
    private readonly closeBtn: HTMLButtonElement;

    constructor(
        private readonly ctx: OutstreamContext,
        private readonly options: OutstreamOptions
    ) {
        const raw = Array.isArray(options.adTag) ? options.adTag : [options.adTag];
        this.tags = raw.filter((t): t is string => typeof t === 'string' && t.trim() !== '');
        this.threshold = Math.min(1, Math.max(0.05, options.threshold ?? 0.5));
        ctx.hostEl.setAttribute('data-outstream', options.reserve ? 'open' : 'closed');
        ctx.videoEl.muted = true;
        this.applyBox();

        // Toolbar'da karşılığı olmayan tek düğme: alanı kapatma.
        this.closeBtn = document.createElement('button');
        this.closeBtn.type = 'button';
        this.closeBtn.className = 'hp-chip hp-os-close';
        this.closeBtn.hidden = true;
        this.closeBtn.appendChild(createIcon('close'));
        this.closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.finish('close');
        });
        ctx.videoArea.appendChild(this.closeBtn);
        this.refreshLabels();

        if (!this.tags.length) {
            this.noFill('no ad tag');
            return;
        }
        if (typeof IntersectionObserver === 'undefined') {
            void this.request();
        } else {
            this.nearObserver = new IntersectionObserver(
                (entries) => {
                    if (!entries.some((e) => e.isIntersecting)) return;
                    this.nearObserver?.disconnect();
                    this.nearObserver = null;
                    void this.request();
                },
                { rootMargin: REQUEST_MARGIN }
            );
            this.nearObserver.observe(ctx.hostEl);
        }
        document.addEventListener('visibilitychange', this.onPageVisibility);
    }

    refreshLabels(): void {
        const close = this.ctx.labels().close;
        this.closeBtn.setAttribute('aria-label', close);
        this.closeBtn.title = close;
    }

    // ── Toolbar (reklam modu) ──

    toggleAdPlayPause(): void {
        if (!this.manager || this.phase !== 'playing') return;
        if (this.adPaused) {
            this.pausedByUser = false;
            this.pausedByView = false;
            this.manager.resume();
        } else {
            this.pausedByUser = true;
            this.manager.pause();
        }
        this.adPaused = !this.adPaused;
    }

    isAdPaused(): boolean {
        return this.adPaused;
    }

    getAdVolume(): number {
        return this.manager?.getVolume() ?? 0;
    }

    setAdVolume(volume: number): void {
        this.manager?.setVolume(Math.min(1, Math.max(0, volume)));
    }

    toggleAdMute(): void {
        if (!this.manager) return;
        const v = this.manager.getVolume();
        if (v > 0) {
            this.volumeBeforeMute = v;
            this.manager.setVolume(0);
        } else this.manager.setVolume(this.volumeBeforeMute > 0 ? this.volumeBeforeMute : 1);
    }

    destroy(): void {
        const wasAdMode = this.started && this.phase !== 'done';
        this.phase = 'done';
        this.nearObserver?.disconnect();
        this.viewObserver?.disconnect();
        this.resizeObserver?.disconnect();
        this.nearObserver = this.viewObserver = this.resizeObserver = null;
        document.removeEventListener('visibilitychange', this.onPageVisibility);
        this.clearTimers();
        if (wasAdMode) this.leaveAdMode();
        this.disposeIma();
        this.closeBtn.remove();
        const s = this.ctx.videoArea.style;
        s.removeProperty('aspect-ratio');
        s.removeProperty('height');
        s.removeProperty('background');
        this.ctx.hostEl.removeAttribute('data-outstream');
    }

    /** Alanın boyutu: `height` (tam genişlik, sabit yükseklik) ya da `aspectRatio`; video içinde ortalanır. */
    private applyBox(): void {
        const s = this.ctx.videoArea.style;
        const { height, aspectRatio, background } = this.options;
        const h = typeof height === 'number' ? (height > 0 ? `${height}px` : '') : (height ?? '').trim();
        if (h) {
            s.aspectRatio = 'auto';
            s.height = h;
        } else {
            const ratio = parseRatio(aspectRatio);
            if (ratio) s.aspectRatio = ratio;
        }
        if (background) s.background = background;
    }

    private emit(state: OutstreamState, reason?: string): void {
        this.ctx.hostEl.dispatchEvent(new CustomEvent('hp:outstream', { detail: reason ? { state, reason } : { state } }));
    }

    private async request(): Promise<void> {
        if (this.phase !== 'idle') return;
        this.phase = 'requesting';
        await privacyReady();
        if (this.phase !== 'requesting') return;
        if (!getPrivacy().ads) return this.noFill('privacy: no consent for ads');
        let ima: typeof google.ima;
        try {
            ima = await loadImaSdk();
        } catch (err) {
            return this.noFill(String(err));
        }
        if (this.phase !== 'requesting') return;
        this.ima = ima;
        // Her ayar ayrı: eski SDK'da olmayabilir.
        const set = (fn: () => void): void => {
            try {
                fn();
            } catch {
                /* eski SDK */
            }
        };
        set(() => ima.settings.setLocale(this.ctx.locale));
        set(() => ima.settings.setNumRedirects(15));
        set(() => ima.settings.setDisableCustomPlaybackForIOS10Plus(true));
        set(() => ima.settings.setVpaidMode(ima.ImaSdkSettings.VpaidMode.INSECURE));

        const layer = this.ctx.adLayerEl;
        layer.classList.remove('hp:hidden');
        layer.classList.add('hp:block');
        this.container = new ima.AdDisplayContainer(layer, this.ctx.videoEl);
        set(() => this.container!.initialize());
        this.loader = new ima.AdsLoader(this.container);
        this.loader.addEventListener(ima.AdsManagerLoadedEvent.Type.ADS_MANAGER_LOADED, this.onManagerLoaded);
        this.loader.addEventListener(ima.AdErrorEvent.Type.AD_ERROR, this.onLoadError);
        this.requestTag();
    }

    private size(): [number, number] {
        const area = this.ctx.videoArea;
        const w = area.clientWidth || this.ctx.hostEl.clientWidth || 640;
        return [w, area.clientHeight || Math.round((w * 9) / 16)];
    }

    private requestTag(): void {
        const ima = this.ima;
        const tag = this.tags[this.tagIndex];
        if (!ima || !this.loader || !tag) return this.noFill('no fill');
        let url = generateVastUrl(tag);
        url = mergeCustParams(url, this.options.custParams);
        url = privacyAdTag(url);
        const req = new ima.AdsRequest();
        req.adTagUrl = url;
        const [w, h] = this.size();
        req.linearAdSlotWidth = w;
        req.linearAdSlotHeight = h;
        req.vastLoadTimeout = this.options.vastLoadTimeoutMs ?? 10000;
        try {
            req.setAdWillAutoPlay?.(true);
            req.setAdWillPlayMuted?.(true);
            req.setContinuousPlayback?.(false);
        } catch {
            /* eski SDK */
        }
        try {
            this.loader.requestAds(req);
        } catch (err) {
            this.nextTag(String(err));
        }
    }

    /** Bu tag dolmadı: zincirdeki sonrakine geç. */
    private nextTag(message: string): void {
        this.ctx.log?.({ message: `outstream: ${message}`, details: { tag: this.tagIndex } });
        this.manager?.destroy();
        this.manager = null;
        if (this.phase === 'done') return;
        this.phase = 'requesting';
        this.tagIndex++;
        if (this.tagIndex < this.tags.length) this.requestTag();
        else this.noFill(message);
    }

    private readonly onLoadError = (e: google.ima.AdErrorEvent): void => {
        if (this.phase !== 'requesting') return;
        this.nextTag(e.getError?.().getMessage?.() ?? 'ad error');
    };

    private readonly onManagerLoaded = (e: google.ima.AdsManagerLoadedEvent): void => {
        const ima = this.ima;
        if (!ima || this.phase !== 'requesting') return;
        const m = e.getAdsManager(this.ctx.videoEl, {
            loadVideoTimeout: 10000,
            enablePreloading: true,
            // IMA'nın kendi UI'ı yerine toolbar'ın reklam modu.
            useStyledLinearAds: false,
        });
        this.manager = m;
        const T = ima.AdEvent.Type;
        m.addEventListener(T.STARTED, this.onStarted);
        m.addEventListener(T.ALL_ADS_COMPLETED, () => this.finish('complete'));
        m.addEventListener(T.CONTENT_RESUME_REQUESTED, () => {
            if (this.started) this.finish('complete');
        });
        m.addEventListener(T.PAUSED, () => this.setPaused(true));
        m.addEventListener(T.RESUMED, () => this.setPaused(false));
        m.addEventListener(ima.AdErrorEvent.Type.AD_ERROR, (err: google.ima.AdErrorEvent) => {
            const message = err.getError?.().getMessage?.() ?? 'ad error';
            // Oynamadan önce hata: sonraki tag; oynarken hata: alan kapanır.
            if (!this.started) this.nextTag(message);
            else this.finish('complete', message);
        });
        const [w, h] = this.size();
        try {
            m.init(w, h, ima.ViewMode.NORMAL);
            m.setVolume(0);
        } catch (err) {
            return this.nextTag(String(err));
        }
        this.phase = 'ready';
        this.expand();
        this.emit('fill');
        this.watchView();
        this.maybeStart();
    };

    private setPaused(paused: boolean): void {
        this.adPaused = paused;
        this.ctx.onAdPlayStateChange();
    }

    private expand(): void {
        this.ctx.hostEl.setAttribute('data-outstream', 'open');
        if (typeof ResizeObserver !== 'undefined' && !this.resizeObserver) {
            this.resizeObserver = new ResizeObserver(() => {
                const ima = this.ima;
                if (!ima || !this.manager) return;
                const [w, h] = this.size();
                try {
                    this.manager.resize(w, h, ima.ViewMode.NORMAL);
                } catch {
                    /* yönetici kalkmış olabilir */
                }
            });
            this.resizeObserver.observe(this.ctx.videoArea);
        }
    }

    private watchView(): void {
        if (typeof IntersectionObserver === 'undefined') {
            this.visible = true;
            return;
        }
        this.viewObserver = new IntersectionObserver(
            (entries) => {
                const e = entries[entries.length - 1]!;
                this.visible = e.isIntersecting && e.intersectionRatio >= this.threshold - 0.01;
                this.onVisibility();
            },
            { threshold: [0, this.threshold] }
        );
        this.viewObserver.observe(this.ctx.videoArea);
    }

    private readonly onPageVisibility = (): void => this.onVisibility();

    private onVisibility(): void {
        const shown = this.visible && document.visibilityState !== 'hidden';
        if (this.phase === 'ready') {
            if (shown) this.maybeStart();
            return;
        }
        if (this.phase !== 'playing' || !this.manager) return;
        if (!shown && !this.adPaused) {
            this.pausedByView = true;
            this.manager.pause();
            this.setPaused(true);
            this.emit('pause');
        } else if (shown && this.pausedByView && !this.pausedByUser) {
            this.pausedByView = false;
            this.manager.resume();
            this.setPaused(false);
            this.emit('resume');
        }
    }

    private maybeStart(): void {
        if (this.phase !== 'ready' || !this.manager || !this.visible || document.visibilityState === 'hidden') return;
        this.phase = 'playing';
        try {
            this.manager.start();
        } catch (err) {
            this.nextTag(String(err));
        }
    }

    private readonly onStarted = (e?: google.ima.AdEvent): void => {
        const pod = e?.getAd?.()?.getAdPodInfo?.();
        this.podPosition = pod?.getAdPosition() || 1;
        this.podTotal = pod?.getTotalAds() || 1;
        if (this.started) return;
        this.started = true;
        this.adPaused = false;
        markLinearAd(this.ctx.hostEl, this.ctx.adLayerEl, true);
        this.ctx.setAdMode(true);
        this.reportProgress();
        this.progressTimer = setInterval(this.reportProgress, PROGRESS_MS);
        this.ctx.hostEl.dispatchEvent(new CustomEvent('hp:adstart', { detail: { type: 'outstream', linear: true } }));
        this.emit('start');
        const after = this.options.closeAfter ?? DEFAULT_CLOSE_AFTER;
        if (after !== false) {
            this.closeTimer = setTimeout(() => (this.closeBtn.hidden = false), Math.max(0, after) * 1000);
        }
    };

    private readonly reportProgress = (): void => {
        let remaining = -1;
        try {
            remaining = this.manager?.getRemainingTime() ?? -1;
        } catch {
            /* yönetici kalkmış */
        }
        this.ctx.onAdProgress({ remaining, position: this.podPosition, total: this.podTotal });
    };

    private leaveAdMode(): void {
        this.ctx.onAdProgress(null);
        this.ctx.setAdMode(false);
        markLinearAd(this.ctx.hostEl, this.ctx.adLayerEl, false);
    }

    private noFill(reason: string): void {
        if (this.phase === 'done') return;
        this.phase = 'done';
        this.ctx.log?.({ message: `outstream no fill: ${reason}` });
        this.collapse();
        this.emit('nofill', reason);
    }

    private finish(state: 'complete' | 'close', reason?: string): void {
        if (this.phase === 'done') return;
        this.phase = 'done';
        if (this.started) {
            this.leaveAdMode();
            this.ctx.hostEl.dispatchEvent(new CustomEvent('hp:adend', { detail: { type: 'outstream', linear: true } }));
        }
        this.collapse();
        this.emit(state, reason);
    }

    private collapse(): void {
        this.clearTimers();
        this.viewObserver?.disconnect();
        this.viewObserver = null;
        this.nearObserver?.disconnect();
        this.nearObserver = null;
        this.closeBtn.hidden = true;
        this.ctx.hostEl.setAttribute('data-outstream', 'closed');
        this.teardownTimer = setTimeout(() => this.disposeIma(), COLLAPSE_MS);
    }

    private clearTimers(): void {
        if (this.closeTimer) clearTimeout(this.closeTimer);
        if (this.teardownTimer) clearTimeout(this.teardownTimer);
        if (this.progressTimer) clearInterval(this.progressTimer);
        this.closeTimer = this.teardownTimer = this.progressTimer = null;
    }

    private disposeIma(): void {
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        const destroy = (o: { destroy(): void } | null): void => {
            try {
                o?.destroy();
            } catch {
                /* zaten kalkmış */
            }
        };
        destroy(this.manager);
        destroy(this.loader);
        destroy(this.container);
        this.manager = this.loader = this.container = null;
        const layer = this.ctx.adLayerEl;
        layer.classList.add('hp:hidden');
        layer.classList.remove('hp:block');
    }
}
