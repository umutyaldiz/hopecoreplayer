import type { HopePlayerEventMap } from '../types';

/** `player.state` anlık görüntüsü: salt okunur, her değişimde yeni nesne. */
export interface HopePlayerState {
    /** Yüklü kaynak; yüklenmeden null. */
    src: string | null;
    /** Oynatma yolu; yüklenmeden null. */
    format: 'hls' | 'dash' | 'native' | null;
    paused: boolean;
    ended: boolean;
    /** Veri bekleniyor (takılma). */
    buffering: boolean;
    seeking: boolean;
    /** Konum (sn); oynarken en sık 250 ms'de bir güncellenir. */
    currentTime: number;
    /** Süre (sn); canlıda Infinity, yüklenmeden NaN. */
    duration: number;
    /** Konumu kapsayan buffer aralığının sonu (sn). */
    bufferedEnd: number;
    volume: number;
    muted: boolean;
    playbackRate: number;
    live: boolean;
    /** Canlı yayının ucunda (canlı değilse false). */
    atLiveEdge: boolean;
    fullscreen: boolean;
    pip: boolean;
    /** İçerik TV'de (Chromecast / AirPlay). */
    casting: boolean;
    /** Oynayan reklam; yoksa null. */
    ad: { type: 'preroll' | 'midroll' | 'postroll' | 'outstream'; linear: boolean } | null;
    quality: { label: string; auto: boolean; height: number | null; bitrate: number | null } | null;
    subtitle: { label: string; srclang?: string } | null;
    chapter: { index: number; title?: string; start?: number; end?: number } | null;
    /** İzleyicinin gördüğü hata; yeni kaynak ya da oynatma ile temizlenir. */
    error: { message: string; code?: number } | null;
}

export type HopePlayerStateListener = (state: Readonly<HopePlayerState>, prev: Readonly<HopePlayerState>) => void;

/** `player.state`: anlık durum + değişim aboneliği. */
export interface HopePlayerStateStore {
    get(): Readonly<HopePlayerState>;
    /** Değişimlerde çağrılır (aynı görevdeki değişimler tek çağrıda); dönen fonksiyon aboneliği bırakır. */
    subscribe(listener: HopePlayerStateListener): () => void;
}

type Detail<K extends keyof HopePlayerEventMap> = HopePlayerEventMap[K] extends CustomEvent<infer D> ? D : never;

const fromVideo = (v: HTMLVideoElement) => ({
    paused: v.paused,
    ended: v.ended,
    currentTime: v.currentTime,
    duration: v.duration,
    volume: v.volume,
    muted: v.muted,
    playbackRate: v.playbackRate,
});

/** Durumu yalnızca `hp:*` olaylarından kurar — olaylarla hiç çelişmez. */
export class PlayerState implements HopePlayerStateStore {
    private state: Readonly<HopePlayerState>;
    private notified: Readonly<HopePlayerState>;
    private readonly listeners = new Set<HopePlayerStateListener>();
    private queued = false;

    constructor(host: HTMLElement, video: HTMLVideoElement) {
        this.state = this.notified = Object.freeze({
            ...fromVideo(video),
            src: null,
            format: null,
            buffering: false,
            seeking: false,
            bufferedEnd: 0,
            live: false,
            atLiveEdge: false,
            fullscreen: false,
            pip: false,
            casting: false,
            ad: null,
            quality: null,
            subtitle: null,
            chapter: null,
            error: null,
        });
        const on = <K extends keyof HopePlayerEventMap>(name: K, patch: (d: Detail<K>) => Partial<HopePlayerState>): void =>
            host.addEventListener(name, (e) => this.set(patch((e as CustomEvent).detail)));
        // Sayfaya (yeniden) eklenince medya alanları videodan tazelenir.
        on('hp:ready', () => fromVideo(video));
        on('hp:play', () => ({ paused: false, ended: false, error: null }));
        on('hp:pause', () => ({ paused: true }));
        on('hp:ended', () => ({ paused: true, ended: true }));
        on('hp:timeupdate', (d) => ({ currentTime: d.currentTime, duration: d.duration, bufferedEnd: d.buffered }));
        on('hp:volumechange', (d) => ({ volume: d.volume, muted: d.muted }));
        on('hp:ratechange', (d) => ({ playbackRate: d.rate }));
        on('hp:seeking', (d) => ({ seeking: true, currentTime: d.to }));
        on('hp:seeked', (d) => ({ seeking: false, currentTime: d.to, ended: false }));
        on('hp:buffering', (d) => ({ buffering: d.buffering }));
        on('hp:loadedmetadata', (d) => ({ duration: d.duration, live: d.live }));
        on('hp:sourcechange', (d) => ({ src: d.src, format: d.format, ended: false, seeking: false, error: null, chapter: null, live: false, atLiveEdge: false }));
        on('hp:live', (d) => ({ atLiveEdge: d.atLiveEdge }));
        on('hp:fullscreen', (d) => ({ fullscreen: d.state === 'enter' }));
        on('hp:pip', (d) => ({ pip: d.state === 'enter' }));
        on('hp:cast', (d) => (d.state === 'connected' ? { casting: true } : d.state === 'disconnected' ? { casting: false } : {}));
        on('hp:adstart', (d) => ({ ad: { type: d.type, linear: d.linear !== false } }));
        on('hp:adend', () => ({ ad: null }));
        on('hp:qualitychange', (d) => ({ quality: d }));
        on('hp:subtitlechange', (d) => ({ subtitle: d.label ? (d as HopePlayerState['subtitle']) : null }));
        on('hp:chapterchange', (d) => ({ chapter: d.index < 0 ? null : d }));
        on('hp:error', (d) => ({ error: d }));
    }

    get(): Readonly<HopePlayerState> {
        return this.state;
    }

    subscribe(listener: HopePlayerStateListener): () => void {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    }

    private set(patch: Partial<HopePlayerState>): void {
        const cur = this.state as HopePlayerState;
        const changed = (Object.keys(patch) as (keyof HopePlayerState)[]).some((k) => !Object.is(cur[k], patch[k]));
        if (!changed) return;
        this.state = Object.freeze({ ...cur, ...patch });
        if (this.queued) return;
        this.queued = true;
        queueMicrotask(() => this.flush());
    }

    private flush(): void {
        this.queued = false;
        const prev = this.notified;
        this.notified = this.state;
        for (const fn of [...this.listeners]) {
            try {
                fn(this.state, prev);
            } catch (err) {
                console.error(err);
            }
        }
    }
}
