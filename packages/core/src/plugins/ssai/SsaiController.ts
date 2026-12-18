// Yayından gelen reklam: gömülü (SVTA DATERANGE), HLS Interstitials ve SCTE-35 araları — arayüz, takip, tıklama, atlama.
import type { HopeLocaleStrings } from '../../i18n/types';
import type { SsaiAdInfo, SsaiOptions, SsaiPod, SsaiSignalSource, SsaiSlot, SsaiTrackingDetail } from '../../types';
import { adoptStyle } from '../../utils/plugin-style';
import { getPrivacy } from '../../utils/privacy';
import { isSafeUrl } from '../../utils/safe-url';
import { markLinearAd } from '../shared/adOverlays';
import { decodeSignal, podsFromSignal, SVTA_CLASS, SVTA_KEY, slotFromSignal, slotsFromSignal, trackingFromSignal } from './signaling';
import css from './ssai.css?inline';
import { type BeaconSink, Tracker } from './Tracker';

export interface SsaiContext {
    host: HTMLElement;
    video: HTMLVideoElement;
    videoArea: HTMLElement;
    i18n: HopeLocaleStrings;
    blockChrome(): void;
    unblockChrome(): void;
    setAdInfo(info: { remaining: number; position: number; total: number } | null): void;
    disableSeeking(): void;
    enableSeeking(): void;
    log(entry: { message: string; details?: Record<string, string | number | boolean | undefined> }): void;
}

/** hls.js (yalnızca kullanılan alanlar). */
interface HlsDateRange {
    id: string;
    class: string;
    startTime: number;
    duration: number | null;
    isInterstitial: boolean;
    attr: Record<string, unknown>;
}
interface HlsAssetItem {
    duration: number | null;
    startOffset: number;
}
interface HlsAssetPlayer {
    currentTime: number;
    duration: number;
    remaining: number;
}
interface HlsInterstitial {
    identifier: string;
    dateRange: HlsDateRange;
    duration: number;
    cue: { pre: boolean; post: boolean };
    assetList: unknown[];
    restrictions: { skip: boolean; jump: boolean };
}
type Handler = (event: string, data: never) => void;
export interface HlsLike {
    on(event: string, cb: Handler): void;
    off(event: string, cb: Handler): void;
    interstitialsManager?: { skip(): void } | null;
}

type BreakType = 'preroll' | 'midroll' | 'postroll';

interface SlotState {
    index: number;
    slot: SsaiSlot | null;
    tracker: Tracker;
    info: SsaiAdInfo;
    /** Gömülüde reklamın medya zamanı; interstitial'da 0 (asset zamanı). */
    start: number;
    skipped: boolean;
    /** Asset oynatılamadı: tamamlandı sayılmaz. */
    failed?: boolean;
}

interface Break {
    source: SsaiAdInfo['source'];
    /** Bu aranın anahtarı (gömülüde DATERANGE ID + pod sırası). */
    key: string;
    id: string;
    type: BreakType;
    pod: SsaiPod | null;
    podTracker: Tracker;
    /** Medya zamanı: aranın başı / sonu (interstitial'da kullanılmaz). */
    start: number;
    end: number | null;
    total: number;
    slot: SlotState | null;
    skipped: boolean;
    /** Son oynayan reklam (pod olayları bunu taşır). */
    last?: SsaiAdInfo;
    event?: HlsInterstitial;
    player?: HlsAssetPlayer | null;
    assetOffset?: number;
}

/** Çeyrek takip olayı → `hp:adprogress` yüzdesi. */
const QUARTILE: Record<string, 25 | 50 | 75> = { firstQuartile: 25, midpoint: 50, thirdQuartile: 75 };
/** Gömülü reklamın sonuna bu kadar kala bitti sayılır (timeupdate aralığı). */
const END_SLACK = 0.35;

const num = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v) : Number.NaN;
    return Number.isFinite(n) && n >= 0 ? n : null;
};

export class SsaiController {
    private current: Break | null = null;
    private hls: HlsLike | null = null;
    /** Gömülü reklam araları: DATERANGE ID → bağlandığı medya zamanı + pod'lar. */
    private readonly stitched = new Map<string, { anchor: number; pods: SsaiPod[] }>();
    /** DVR'da geri dönülünce aynı reklamın takibi yeniden gönderilmesin. */
    private readonly trackers = new Map<string, Tracker>();
    /** X-ASSET-LIST yanıtları (interstitial kimliğine göre). */
    private readonly assetLists = new Map<string, Record<string, unknown>>();
    private readonly abort = new AbortController();
    private readonly ui: HTMLElement;
    private readonly learnBtn: HTMLButtonElement;
    private readonly skipBtn: HTMLButtonElement;
    private wasMuted = false;
    private pausedByUser = false;
    /** İzleyici oynatmak istiyor: interstitial medyayı değiştirirken iptal olan play() yeniden denenir. */
    private wantPlay = false;
    /** Interstitial bitti, ana yayın yeniden bağlanıyor. */
    private resuming = false;

    constructor(
        private readonly ctx: SsaiContext,
        private options: SsaiOptions
    ) {
        adoptStyle(ctx.videoArea, 'ssai', css);
        this.ui = document.createElement('div');
        this.ui.className = 'hp-ssai';
        this.ui.setAttribute('part', 'ssai');
        this.ui.hidden = true;
        this.learnBtn = this.button('hp-ssai-learn', this.onLearnMore);
        this.skipBtn = this.button('hp-ssai-skip', this.onSkip);
        ctx.videoArea.appendChild(this.ui);

        const signal = this.abort.signal;
        const v = ctx.video;
        v.addEventListener('timeupdate', this.tick, { signal });
        v.addEventListener('seeked', this.tick, { signal });
        v.addEventListener('pause', this.onPause, { signal });
        v.addEventListener('play', this.onPlay, { signal });
        v.addEventListener('volumechange', this.onVolume, { signal });
        v.addEventListener('canplay', this.onCanPlay, { signal });
        v.addEventListener('playing', () => (this.resuming = false), { signal });
        ctx.host.addEventListener('hp:adbreakstart', this.onScte35Start as EventListener, { signal });
        ctx.host.addEventListener('hp:adbreakend', this.onScte35End, { signal });
        ctx.host.addEventListener('hp:fullscreen', this.onFullscreen as EventListener, { signal });
    }

    /** Reklam arası açık mı (toolbar düğmeleri buraya yönlenir). */
    get active(): boolean {
        return !!this.current;
    }

    update(options: SsaiOptions): void {
        this.options = options;
    }

    /** Yeni hls.js: DATERANGE'lar ve interstitial olayları dinlenir; dönen fonksiyon bırakır. */
    attachHls(hls: HlsLike, Events: Record<string, string>): () => void {
        this.hls = hls;
        const on: Array<[string | undefined, Handler]> = [
            [Events.LEVEL_LOADED, this.onLevel as Handler],
            [Events.LEVEL_UPDATED, this.onLevel as Handler],
            [Events.INTERSTITIAL_STARTED, this.onInterstitialStarted as Handler],
            [Events.ASSET_LIST_LOADED, this.onAssetList as Handler],
            [Events.INTERSTITIAL_ASSET_PLAYER_CREATED, this.onAssetPlayerCreated as Handler],
            [Events.INTERSTITIAL_ASSET_STARTED, this.onAssetStarted as Handler],
            [Events.INTERSTITIAL_ASSET_ENDED, this.onAssetEnded as Handler],
            [Events.INTERSTITIAL_ASSET_ERROR, this.onAssetError as Handler],
            [Events.INTERSTITIAL_ENDED, this.onInterstitialEnded as Handler],
        ];
        for (const [name, cb] of on) if (name) hls.on(name, cb);
        return () => {
            for (const [name, cb] of on) if (name) hls.off(name, cb);
            if (this.hls === hls) this.hls = null;
        };
    }

    /** Kaynak değişti: açık ara kapanır, işaretler unutulur. */
    reset(): void {
        this.endBreak(false);
        this.stitched.clear();
        this.trackers.clear();
        this.assetLists.clear();
    }

    destroy(): void {
        this.reset();
        this.abort.abort();
        this.ui.remove();
    }

    // ── Toolbar düğmeleri (reklam sırasında) ──
    toggleAdPlayPause(): void {
        const v = this.ctx.video;
        if (v.paused) void v.play().catch(() => {});
        else v.pause();
    }
    isAdPaused(): boolean {
        return this.ctx.video.paused;
    }
    getAdVolume(): number {
        return this.ctx.video.muted ? 0 : this.ctx.video.volume;
    }
    setAdVolume(volume: number): void {
        this.ctx.video.volume = volume;
        this.ctx.video.muted = volume === 0;
    }
    toggleAdMute(): void {
        this.ctx.video.muted = !this.ctx.video.muted;
    }

    // ── İşaretler ──
    private mapped(source: SsaiSignalSource): SsaiPod[] | null {
        const pod = this.options.mapSignal?.(source);
        if (pod === undefined) return null;
        return pod ? [pod] : [];
    }

    private attrsOf(dr: HlsDateRange): Record<string, unknown> {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(dr.attr ?? {})) if (typeof v === 'string' || typeof v === 'number') out[k] = v;
        return out;
    }

    private readonly onLevel = (_e: string, data: { details?: { dateRanges?: Record<string, HlsDateRange | undefined> } }): void => {
        for (const dr of Object.values(data.details?.dateRanges ?? {})) {
            if (!dr || dr.isInterstitial || this.stitched.has(dr.id) || !Number.isFinite(dr.startTime)) continue;
            const attrs = this.attrsOf(dr);
            const pods =
                this.mapped({ kind: 'daterange', id: dr.id, class: dr.class, attributes: attrs, duration: dr.duration }) ??
                (dr.class === SVTA_CLASS || attrs[SVTA_KEY] ? podsFromSignal(decodeSignal(attrs[SVTA_KEY]), dr.duration) : []);
            if (!pods.length) continue;
            this.stitched.set(dr.id, { anchor: dr.startTime, pods });
            for (const pod of pods) this.fetchRemoteSlots(pod);
        }
        this.tick();
    };

    // ── Zamanlama ──
    private readonly tick = (): void => {
        const t = this.ctx.video.currentTime;
        const b = this.current;
        if (b?.source === 'interstitial') return this.updateInterstitial();
        const hit = this.findStitched(t);
        if (hit) {
            if (b?.key !== hit.key) {
                this.endBreak(false);
                this.startBreak({ source: 'stitched', key: hit.key, id: hit.pod.id ?? hit.id, type: 'midroll', pod: hit.pod, start: hit.start, end: hit.start + hit.pod.duration });
            }
            return this.updateStitched(t);
        }
        if (b?.source === 'stitched') this.endBreak(t >= (b.end ?? 0) - END_SLACK);
        else if (b?.source === 'scte35') this.updateScte35(t);
    };

    private findStitched(t: number): { key: string; id: string; pod: SsaiPod; start: number } | null {
        for (const [id, { anchor, pods }] of this.stitched) {
            for (let i = 0; i < pods.length; i++) {
                const pod = pods[i]!;
                const start = anchor + (pod.start ?? 0);
                if (t >= start && t < start + pod.duration - END_SLACK / 2) return { key: `${id}#${i}`, id, pod, start };
            }
        }
        return null;
    }

    private updateStitched(t: number): void {
        const b = this.current!;
        const pod = b.pod!;
        const rel = t - b.start;
        const index = pod.slots.findIndex((s) => rel >= s.start && rel < s.start + s.duration);
        if (index !== (b.slot?.index ?? -1)) {
            const prev = b.slot;
            this.endSlot(!!prev && rel >= (prev.slot?.start ?? 0) + (prev.slot?.duration ?? 0) - END_SLACK);
            if (index >= 0) this.startSlot(index, b.start + pod.slots[index]!.start);
        }
        const s = b.slot;
        if (s?.slot) s.tracker.progress(t - s.start, s.slot.duration);
        b.podTracker.progress(rel, pod.duration);
        const end = s?.slot ? s.start + s.slot.duration : (b.end ?? t);
        this.ctx.setAdInfo({ remaining: Math.max(0, end - t), position: index + 1 || 1, total: b.total });
        this.renderSkip(s?.slot?.skipOffset ?? null, s ? t - s.start : 0, null);
    }

    private updateScte35(t: number): void {
        const b = this.current!;
        b.slot?.tracker.progress(t - b.start, b.end != null ? b.end - b.start : null);
        this.ctx.setAdInfo({ remaining: b.end != null ? Math.max(0, b.end - t) : -1, position: 1, total: 1 });
    }

    private updateInterstitial(): void {
        const b = this.current!;
        const s = b.slot;
        const p = b.player;
        if (!s || !p) return;
        const elapsed = Math.max(0, p.currentTime);
        const duration = s.slot?.duration ?? (Number.isFinite(p.duration) ? p.duration : null);
        s.tracker.progress(elapsed, duration);
        const inBreak = (b.assetOffset ?? 0) + elapsed;
        b.podTracker.progress(inBreak, b.pod?.duration ?? (b.event?.duration || null));
        const remaining = Number.isFinite(p.remaining) ? p.remaining : duration != null ? duration - elapsed : -1;
        this.ctx.setAdInfo({ remaining: Math.max(remaining, -1), position: s.index + 1, total: b.total });
        // Atlama: slot'un skipOffset'i ya da interstitial'ın X-SKIP-CONTROL-OFFSET / -DURATION'ı (aranın başına göre).
        const attrs = b.event ? this.attrsOf(b.event.dateRange) : {};
        if (b.event?.restrictions.skip) return this.renderSkip(null, 0, null);
        if (s.slot?.skipOffset != null) return this.renderSkip(s.slot.skipOffset, elapsed, null);
        const offset = num(attrs['X-SKIP-CONTROL-OFFSET']);
        const shown = num(attrs['X-SKIP-CONTROL-DURATION']);
        this.renderSkip(offset, inBreak, offset != null && shown != null ? offset + shown : null);
    }

    // ── Reklam arası / reklam ──
    private startBreak(init: Pick<Break, 'source' | 'key' | 'id' | 'type' | 'pod' | 'start' | 'end'> & { event?: HlsInterstitial; total?: number }): void {
        const b: Break = { ...init, total: init.total ?? (init.pod?.slots.length || 1), slot: null, skipped: false, podTracker: null as unknown as Tracker };
        b.podTracker = this.trackerFor(`${b.key}|pod`, 'pod', () => b.slot?.info ?? b.last ?? this.infoFor(b, 0), b.pod?.tracking ?? [], b.pod?.$remote?.tracking);
        this.current = b;
        this.wasMuted = this.ctx.video.muted;
        this.pausedByUser = false;
        this.ctx.blockChrome();
        markLinearAd(this.ctx.host, this.ctx.videoArea, true);
        if (this.options.lockSeek !== false) this.ctx.disableSeeking();
        this.ui.hidden = false;
        b.podTracker.fire('podStart');
        this.ctx.host.dispatchEvent(new CustomEvent('hp:adstart', { detail: { type: b.type, linear: true, ssai: this.infoFor(b, 0) } }));
    }

    private endBreak(natural: boolean): void {
        const b = this.current;
        if (!b) return;
        const info = b.slot?.info ?? b.last ?? this.infoFor(b, 0);
        this.endSlot(natural);
        if (natural) b.podTracker.fire('complete');
        if (natural || b.skipped) b.podTracker.fire('podEnd');
        this.current = null;
        this.ui.hidden = true;
        this.learnBtn.hidden = this.skipBtn.hidden = true;
        this.ctx.setAdInfo(null);
        if (this.options.lockSeek !== false) this.ctx.enableSeeking();
        markLinearAd(this.ctx.host, this.ctx.videoArea, false);
        this.ctx.unblockChrome();
        this.ctx.host.dispatchEvent(new CustomEvent('hp:adend', { detail: { type: b.type, linear: true, ssai: info } }));
    }

    private infoFor(b: Break, index: number): SsaiAdInfo {
        const slot = b.pod?.slots[index] ?? null;
        const click = slot?.clickThrough;
        return {
            source: b.source,
            breakId: b.id,
            adId: slot?.id ?? `${b.id}-${index + 1}`,
            position: index + 1,
            total: b.total,
            duration: slot?.duration ?? null,
            identifiers: slot?.identifiers ?? [],
            clickThrough: isSafeUrl(click) ? new URL(click, document.baseURI).href : null,
        };
    }

    private startSlot(index: number, start: number): void {
        const b = this.current!;
        const slot = b.pod?.slots[index] ?? null;
        const info = this.infoFor(b, index);
        const tracker = this.trackerFor(`${b.key}|${slot?.id ?? index}`, 'slot', () => info, slot?.tracking ?? [], slot?.$remote?.tracking);
        b.slot = { index, slot, tracker, info, start, skipped: false };
        b.last = info;
        tracker.fire('impression');
        tracker.fire('creativeView');
        tracker.fire('start');
        this.learnBtn.textContent = `${this.ctx.i18n.ssaiLearnMore} ↗`;
        this.learnBtn.hidden = !(info.clickThrough && this.options.clickThrough !== false);
        this.skipBtn.hidden = true;
    }

    private endSlot(natural: boolean): void {
        const b = this.current;
        const s = b?.slot;
        if (!b || !s) return;
        if (natural && !s.skipped && !s.failed) s.tracker.fire('complete');
        b.slot = null;
        this.learnBtn.hidden = this.skipBtn.hidden = true;
    }

    private trackerFor(key: string, level: 'slot' | 'pod', info: () => SsaiAdInfo, events: SsaiPod['tracking'], remote?: string): Tracker {
        let t = this.trackers.get(key);
        if (t) return t;
        t = new Tracker(level, info, this.sink, remote ? [] : (events ?? []));
        this.trackers.set(key, t);
        if (remote) {
            const tracker = t;
            void this.fetchJson(remote).then((data) => {
                const list = trackingFromSignal(data);
                if (list) tracker.setEvents(list);
            });
        }
        return t;
    }

    private fetchRemoteSlots(pod: SsaiPod): void {
        const url = pod.$remote?.slots;
        if (!url) return;
        void this.fetchJson(url).then((data) => {
            const slots = slotsFromSignal(data);
            if (slots) pod.slots = slots;
        });
    }

    private async fetchJson(url: string): Promise<unknown> {
        try {
            const res = await fetch(new URL(url, document.baseURI).href, { credentials: 'include' });
            if (res.ok) return await res.json();
            this.ctx.log({ message: 'ssai: remote fields could not be loaded', details: { url, status: res.status } });
        } catch (err) {
            this.ctx.log({ message: 'ssai: remote fields could not be loaded', details: { url, error: String(err) } });
        }
        return null;
    }

    private readonly sink: BeaconSink = {
        enabled: () => this.options.tracking !== false && getPrivacy().ads,
        rewrite: (url, detail) => {
            const r = this.options.beforeBeacon?.(url, detail);
            return r === false ? false : typeof r === 'string' ? r : url;
        },
        emit: (detail: SsaiTrackingDetail) => {
            // SCTE-35 arasında takip bilgisi yok: olay yayınlanmaz.
            if (detail.ad.source === 'scte35') return;
            const host = this.ctx.host;
            host.dispatchEvent(new CustomEvent('hp:adtracking', { detail }));
            const quartile = QUARTILE[detail.event];
            if (quartile && detail.level === 'slot') host.dispatchEvent(new CustomEvent('hp:adprogress', { detail: { type: this.current?.type ?? 'midroll', quartile, ssai: detail.ad } }));
        },
        contentTime: () => this.ctx.video.currentTime,
    };

    // ── HLS Interstitials ──
    private interstitialsOn(): boolean {
        return this.options.interstitials !== false;
    }

    private readonly onInterstitialStarted = (_e: string, data: { event: HlsInterstitial }): void => {
        if (!this.interstitialsOn()) return;
        const ev = data.event;
        this.endBreak(false);
        const attrs = this.attrsOf(ev.dateRange);
        const duration = ev.duration > 0 ? ev.duration : null;
        const pods = this.mapped({ kind: 'interstitial', id: ev.identifier, class: ev.dateRange.class, attributes: attrs, duration }) ?? podsFromSignal(decodeSignal(attrs[SVTA_KEY]), duration);
        let pod = pods[0] ?? null;
        // Asset listesi çoğu zaman aradan önce (önden yükleme) gelir.
        const list = this.assetLists.get(ev.identifier);
        if (list) pod = this.podFromAssetList(ev, list, pod) ?? pod;
        if (pod) this.fetchRemoteSlots(pod);
        const type: BreakType = ev.cue.pre ? 'preroll' : ev.cue.post ? 'postroll' : 'midroll';
        this.startBreak({ source: 'interstitial', key: ev.identifier, id: pod?.id ?? ev.identifier, type, pod, start: 0, end: null, event: ev, total: ev.assetList.length || pod?.slots.length || 1 });
    };

    /** X-ASSET-LIST yanıtı: kök SVTA pod'u, asset başına SVTA slot'u ya da `mapSignal`. */
    private podFromAssetList(ev: HlsInterstitial, list: Record<string, unknown>, base: SsaiPod | null): SsaiPod | null {
        const assets = Array.isArray(list.ASSETS) ? (list.ASSETS as Array<Record<string, unknown>>) : [];
        const duration = base?.duration ?? (ev.duration > 0 ? ev.duration : null);
        const mapped = this.mapped({ kind: 'asset-list', id: ev.identifier, class: ev.dateRange.class, attributes: list, assets, duration });
        if (mapped) return mapped[0] ?? null;
        const pod = podsFromSignal(decodeSignal(list[SVTA_KEY]), duration)[0] ?? base;
        const own = assets.map((a) => slotFromSignal(decodeSignal(a[SVTA_KEY])));
        if (!own.some(Boolean)) return pod;
        // Slot sırası asset sırasıyla aynı kalsın: işaretsiz asset'e boş slot.
        const slots = own.map((s, i) => s ?? pod?.slots[i] ?? { start: 0, duration: num(assets[i]?.DURATION) ?? 0 });
        const total = slots.reduce((sum, s) => sum + s.duration, 0);
        return { ...(pod ?? { duration: duration ?? total }), slots };
    }

    private readonly onAssetList = (_e: string, data: { event: HlsInterstitial; assetListResponse?: Record<string, unknown> | null }): void => {
        const list = data.assetListResponse;
        if (!list || typeof list !== 'object') return;
        const ev = data.event;
        this.assetLists.set(ev.identifier, list);
        const b = this.current;
        if (b?.source !== 'interstitial' || b.key !== ev.identifier) return;
        const pod = this.podFromAssetList(ev, list, b.pod);
        if (!pod || pod === b.pod) return;
        // Ara başladıktan sonra geldi: pod olayları geç de olsa gider.
        b.pod = pod;
        this.fetchRemoteSlots(pod);
        if (pod.tracking?.length) b.podTracker.setEvents(pod.tracking);
        if (pod.id) b.id = pod.id;
        const n = Array.isArray(list.ASSETS) ? list.ASSETS.length : 0;
        if (n) b.total = n;
    };

    private readonly onAssetPlayerCreated = (
        e: string,
        data: { event: HlsInterstitial & { baseUrl?: string; assetListUrl?: string }; asset?: { uri?: string }; assetListResponse?: Record<string, unknown> | null }
    ): void => {
        // hls.js 1.7 göreli asset adresini sayfaya göre çözüyor; playlist / asset listesi adresine göre düzelt (loadSource'tan önce).
        const asset = data.asset;
        const { baseUrl, assetListUrl } = data.event;
        if (asset?.uri && baseUrl && !/^[a-z][a-z\d+.-]*:/i.test(asset.uri)) {
            try {
                asset.uri = new URL(asset.uri, assetListUrl ? new URL(assetListUrl, baseUrl) : baseUrl).href;
            } catch {
                /* hls.js kendi hatasını verir */
            }
        }
        this.onAssetList(e, data);
    };

    private ours(ev: HlsInterstitial): Break | null {
        const b = this.current;
        return b?.source === 'interstitial' && b.key === ev.identifier ? b : null;
    }

    private readonly onAssetStarted = (_e: string, data: { event: HlsInterstitial; asset: HlsAssetItem; assetListIndex: number; player: HlsAssetPlayer }): void => {
        const b = this.ours(data.event);
        if (!b) return;
        this.endSlot(false);
        b.player = data.player;
        b.assetOffset = data.asset.startOffset ?? 0;
        b.total = Math.max(b.total, data.event.assetList.length);
        this.startSlot(data.assetListIndex, 0);
        this.updateInterstitial();
    };

    private readonly onAssetEnded = (_e: string, data: { event: HlsInterstitial }): void => {
        const b = this.ours(data.event);
        if (!b) return;
        this.endSlot(!b.slot?.skipped);
        b.player = null;
    };

    private readonly onAssetError = (_e: string, data: { event: HlsInterstitial; error?: Error }): void => {
        const b = this.ours(data.event);
        if (!b) return;
        // VAST 405: reklam oynatılamadı.
        if (b.slot) b.slot.failed = true;
        b.slot?.tracker.fire('error', 405);
        this.ctx.log({ message: 'ssai: interstitial asset error', details: { id: data.event.identifier, error: data.error?.message } });
    };

    private readonly onInterstitialEnded = (_e: string, data: { event: HlsInterstitial }): void => {
        const b = this.ours(data.event);
        if (!b) return;
        this.resuming = this.wantPlay;
        this.endBreak(!b.skipped);
    };

    // ── SCTE-35 araları (takipsiz) ──
    private readonly onScte35Start = (e: CustomEvent<{ id: string | null; duration: number | null; remaining: number | null }>): void => {
        // hp:adbreakstart dinleyicileri önce çalışsın: sıra adbreakstart → adstart.
        queueMicrotask(() => this.startScte35(e.detail));
    };

    private startScte35(detail: { id: string | null; duration: number | null; remaining: number | null }): void {
        if (!this.options.scte35Breaks || this.current) return;
        const t = this.ctx.video.currentTime;
        const left = detail.remaining ?? detail.duration;
        const id = detail.id ?? `scte35-${Math.round(t)}`;
        this.startBreak({ source: 'scte35', key: `scte35|${id}|${Math.round(t)}`, id, type: 'midroll', pod: null, start: t, end: left != null ? t + left : null });
        this.startSlot(0, t);
        this.updateScte35(t);
    }

    private readonly onScte35End = (): void => {
        if (this.current?.source === 'scte35') this.endBreak(true);
    };

    // ── İzleyici eylemleri ──
    private button(cls: string, onClick: () => void): HTMLButtonElement {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = cls;
        btn.hidden = true;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            onClick();
        });
        this.ui.appendChild(btn);
        return btn;
    }

    /** `offset`: atlanabileceği an; `until`: düğmenin kaybolduğu an (X-SKIP-CONTROL-DURATION). */
    private renderSkip(offset: number | null, elapsed: number, until: number | null): void {
        const show = this.options.skip !== false && offset != null && (until == null || elapsed < until);
        this.skipBtn.hidden = !show;
        if (!show) return;
        const wait = Math.ceil(offset - elapsed);
        const ready = wait <= 0;
        this.skipBtn.disabled = !ready;
        this.skipBtn.textContent = ready ? `${this.ctx.i18n.ssaiSkip} ⏭` : this.ctx.i18n.ssaiSkipIn(wait);
    }

    private readonly onSkip = (): void => {
        const b = this.current;
        const s = b?.slot;
        if (!b || !s || this.skipBtn.disabled) return;
        s.skipped = true;
        s.tracker.fire('skip');
        this.ctx.host.dispatchEvent(new CustomEvent('hp:adskip', { detail: { type: b.type, ssai: s.info } }));
        if (b.source === 'interstitial') {
            b.skipped = true;
            this.hls?.interstitialsManager?.skip();
            return;
        }
        // Gömülü reklam: yayında reklamın sonuna geçilir.
        if (s.slot) this.ctx.video.currentTime = s.start + s.slot.duration + 0.05;
    };

    private readonly onLearnMore = (): void => {
        const b = this.current;
        const s = b?.slot;
        if (!b || !s?.info.clickThrough) return;
        s.tracker.fire('clickTracking');
        this.ctx.host.dispatchEvent(new CustomEvent('hp:adclick', { detail: { type: b.type, ssai: s.info } }));
        this.ctx.video.pause();
        window.open(s.info.clickThrough, '_blank', 'noopener');
    };

    private readonly onPause = (): void => {
        const v = this.ctx.video;
        if (!v.ended) this.wantPlay = false;
        if (!this.current || v.ended || v.seeking) return;
        this.pausedByUser = true;
        this.current.slot?.tracker.fire('pause');
        this.current.podTracker.fire('pause');
    };

    private readonly onPlay = (): void => {
        this.wantPlay = true;
        if (!this.current) return;
        if (this.pausedByUser) {
            this.current.slot?.tracker.fire('resume');
            this.current.podTracker.fire('resume');
        }
        this.pausedByUser = false;
    };

    // Medya değişiminde play() iptal olur ve 'pause' gelmez: hls.js oynatmayı sürdürmezse biz sürdürürüz.
    private readonly onCanPlay = (): void => {
        const v = this.ctx.video;
        if (!this.wantPlay || !v.paused || v.ended || !(this.current?.source === 'interstitial' || this.resuming)) return;
        void v.play()?.catch(() => {});
    };

    private readonly onVolume = (): void => {
        const muted = this.ctx.video.muted || this.ctx.video.volume === 0;
        if (!this.current || muted === this.wasMuted) return;
        this.wasMuted = muted;
        this.current.slot?.tracker.fire(muted ? 'mute' : 'unmute');
        this.current.podTracker.fire(muted ? 'mute' : 'unmute');
    };

    private readonly onFullscreen = (e: CustomEvent<{ state: 'enter' | 'exit' }>): void => {
        const s = this.current?.slot;
        if (!s) return;
        const enter = e.detail.state === 'enter';
        s.tracker.fire(enter ? 'fullscreen' : 'exitFullscreen');
        s.tracker.fire(enter ? 'playerExpand' : 'playerCollapse');
    };
}
