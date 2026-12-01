import type { EmbedSource } from './parse';

export { parseEmbed, type EmbedSource } from './parse';

/** Gömülü oynatıcının (YouTube / Vimeo) ortak sürücüsü. */
interface Driver {
    play(): void;
    pause(): void;
    seek(t: number): void;
    setVolume(v: number): void;
    setMuted(m: boolean): void;
    setRate(r: number): void;
    destroy(): void;
}

/** Oynatıcının bildirdiği durum; video elemanının özellikleri buradan okunur. */
interface State {
    paused: boolean;
    ended: boolean;
    seeking: boolean;
    time: number;
    timeAt: number;
    duration: number;
    volume: number;
    muted: boolean;
    rate: number;
    readyState: number;
    loaded: number;
    error: { code: number; message: string } | null;
}

const scripts = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
    let p = scripts.get(src);
    if (!p) {
        p = new Promise<void>((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.async = true;
            s.onload = () => resolve();
            s.onerror = () => reject(new Error(`script ${src}`));
            document.head.appendChild(s);
        });
        scripts.set(src, p);
        p.catch(() => scripts.delete(src));
    }
    return p;
}

const ranges = (end: number): TimeRanges => ({ length: end > 0 ? 1 : 0, start: () => 0, end: () => end }) as TimeRanges;

/**
 * YouTube / Vimeo'yu player'ın kendi kontrolleriyle oynatır: iframe video elemanının arkasına konur, video elemanının
 * oynatma özellikleri (currentTime, play, paused…) iframe'e yönlendirilir ve olayları yayınlanır. Dönen fonksiyon geri alır.
 */
export function attachEmbed(video: HTMLVideoElement, source: EmbedSource): () => void {
    const host = document.createElement('div');
    host.className = 'hp-embed';
    host.setAttribute('part', 'embed');
    const mount = document.createElement('div');
    host.appendChild(mount);
    video.before(host);
    video.setAttribute('data-embed', source.provider);

    const st: State = {
        paused: true,
        ended: false,
        seeking: false,
        time: source.start ?? 0,
        timeAt: performance.now(),
        duration: NaN,
        volume: video.volume,
        muted: video.muted,
        rate: 1,
        readyState: 0,
        loaded: 0,
        error: null,
    };
    let driver: Driver | null = null;
    let destroyed = false;
    /** Hazır olmadan gelen istekler (autoplay, başlangıç sarması). */
    let wantPlay = false;
    let ticker: ReturnType<typeof setInterval> | null = null;
    const emit = (type: string): void => void video.dispatchEvent(new Event(type));
    const now = (): number => (st.paused || st.seeking || st.readyState < 3 ? st.time : st.time + ((performance.now() - st.timeAt) / 1000) * st.rate);
    const setTime = (t: number): void => {
        st.time = t;
        st.timeAt = performance.now();
    };

    const props: PropertyDescriptorMap = {
        currentTime: {
            get: now,
            set: (t: number) => {
                const target = Math.max(0, Number.isFinite(st.duration) ? Math.min(t, st.duration) : t);
                setTime(target);
                st.ended = false;
                st.seeking = true;
                emit('seeking');
                driver?.seek(target);
                emit('timeupdate');
            },
        },
        duration: { get: () => st.duration },
        paused: { get: () => st.paused },
        ended: { get: () => st.ended },
        seeking: { get: () => st.seeking },
        readyState: { get: () => st.readyState },
        networkState: { get: () => (st.readyState ? 1 : 2) },
        error: { get: () => st.error },
        currentSrc: { get: () => source.url },
        // Gerçek çözünürlük bilinmiyor — 0: kalite rozeti çıkmaz.
        videoWidth: { value: 0 },
        videoHeight: { value: 0 },
        buffered: { get: () => ranges(st.loaded * (st.duration || 0)) },
        seekable: { get: () => ranges(st.duration || 0) },
        // Kare geri çağrısı yok — seek bar saatle ilerler.
        requestVideoFrameCallback: { value: undefined },
        volume: {
            get: () => st.volume,
            set: (v: number) => {
                st.volume = Math.min(1, Math.max(0, v));
                driver?.setVolume(st.volume);
                emit('volumechange');
            },
        },
        muted: {
            get: () => st.muted,
            set: (m: boolean) => {
                if (st.muted === !!m) return;
                st.muted = !!m;
                driver?.setMuted(st.muted);
                emit('volumechange');
            },
        },
        playbackRate: {
            get: () => st.rate,
            set: (r: number) => {
                setTime(now());
                st.rate = r;
                driver?.setRate(r);
                emit('ratechange');
            },
        },
        play: {
            value: () => {
                if (st.error) return Promise.reject(new DOMException('embed error', 'NotSupportedError'));
                if (st.ended) setTime(0);
                st.ended = false;
                if (st.paused) {
                    st.paused = false;
                    emit('play');
                }
                if (driver) driver.play();
                else wantPlay = true;
                return Promise.resolve();
            },
        },
        pause: {
            value: () => {
                wantPlay = false;
                if (st.paused) return;
                setTime(now());
                st.paused = true;
                driver?.pause();
                emit('pause');
            },
        },
        load: { value: () => {} },
        canPlayType: { value: () => '' },
    };
    Object.defineProperties(video, Object.fromEntries(Object.entries(props).map(([k, d]) => [k, { ...d, configurable: true }])));

    /** Sürücünün bildirdiği olaylar. */
    const on = {
        ready(duration: number): void {
            if (!driver) return; // hazır olmadan kaldırıldı
            if (Number.isFinite(duration) && duration > 0) st.duration = duration;
            st.readyState = 4;
            driver!.setVolume(st.volume);
            driver!.setMuted(st.muted);
            if (st.rate !== 1) driver!.setRate(st.rate);
            if (st.time > 0) driver!.seek(st.time);
            for (const e of ['loadstart', 'durationchange', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough']) emit(e);
            if (wantPlay || !st.paused) {
                wantPlay = false;
                driver!.play();
            }
        },
        playing(t: number): void {
            setTime(t);
            st.seeking && ((st.seeking = false), emit('seeked'));
            if (st.paused) {
                st.paused = false;
                emit('play');
            }
            st.readyState = 4;
            video.setAttribute('data-embed-started', '');
            emit('playing');
            startTicker();
        },
        paused(t: number): void {
            setTime(t);
            st.seeking && ((st.seeking = false), emit('seeked'));
            stopTicker();
            if (!st.paused) {
                st.paused = true;
                emit('pause');
            }
            emit('timeupdate');
        },
        buffering(t: number): void {
            setTime(t);
            st.readyState = 2;
            emit('waiting');
        },
        ended(): void {
            stopTicker();
            setTime(st.duration || st.time);
            st.paused = true;
            st.ended = true;
            emit('timeupdate');
            emit('pause');
            emit('ended');
        },
        time(t: number, duration?: number): void {
            if (duration && duration !== st.duration && Number.isFinite(duration)) {
                st.duration = duration;
                emit('durationchange');
            }
            if (st.seeking && Math.abs(t - st.time) < 1.5) {
                st.seeking = false;
                emit('seeked');
            }
            if (!st.seeking) setTime(t);
            emit('timeupdate');
        },
        progress(fraction: number): void {
            st.loaded = Math.min(1, Math.max(0, fraction));
            emit('progress');
        },
        volume(v: number, m: boolean): void {
            if (Math.abs(v - st.volume) < 0.01 && m === st.muted) return;
            st.volume = v;
            st.muted = m;
            emit('volumechange');
        },
        rate(r: number): void {
            if (r === st.rate) return;
            setTime(now());
            st.rate = r;
            emit('ratechange');
        },
        /** Durduran olmayan sorun — player'ın hata kaydına. */
        warn(message: string): void {
            video.dispatchEvent(new CustomEvent('hp-internal:embed-warning', { detail: message }));
        },
        error(message: string): void {
            stopTicker();
            st.error = { code: 4, message };
            emit('error');
        },
    };
    type On = typeof on;

    let poll: (() => void) | null = null;
    const startTicker = (): void => {
        if (ticker || !poll) return;
        ticker = setInterval(poll, 250);
    };
    const stopTicker = (): void => {
        if (ticker) clearInterval(ticker);
        ticker = null;
    };

    const create = source.provider === 'youtube' ? youtube : vimeo;
    create(mount, source, on, (d, p) => {
        if (destroyed) return d.destroy();
        driver = d;
        poll = p;
    }).catch((e: Error) => !destroyed && on.error(e.message));

    return () => {
        destroyed = true;
        stopTicker();
        driver?.destroy();
        host.remove();
        video.removeAttribute('data-embed');
        video.removeAttribute('data-embed-started');
        for (const k of Object.keys(props)) delete (video as unknown as Record<string, unknown>)[k];
    };

    // ── Sağlayıcılar ──

    async function youtube(el: HTMLElement, src: EmbedSource, ev: On, ready: (d: Driver, poll: () => void) => void): Promise<void> {
        type YTPlayer = {
            playVideo(): void;
            pauseVideo(): void;
            seekTo(t: number, allow: boolean): void;
            setVolume(v: number): void;
            mute(): void;
            unMute(): void;
            setPlaybackRate(r: number): void;
            getCurrentTime(): number;
            getDuration(): number;
            getVideoLoadedFraction(): number;
            getVolume(): number;
            isMuted(): boolean;
            destroy(): void;
        };
        type YTNamespace = { Player: new (el: HTMLElement, o: object) => YTPlayer };
        const w = window as unknown as { YT?: YTNamespace & { loaded?: number }; onYouTubeIframeAPIReady?: () => void };
        if (!w.YT?.Player) {
            await new Promise<void>((resolve, reject) => {
                const prev = w.onYouTubeIframeAPIReady;
                w.onYouTubeIframeAPIReady = () => {
                    prev?.();
                    resolve();
                };
                loadScript('https://www.youtube.com/iframe_api').catch(reject);
            });
        }
        let p: YTPlayer | null = null;
        const poll = (): void => {
            if (!p) return;
            ev.time(p.getCurrentTime(), p.getDuration());
            ev.progress(p.getVideoLoadedFraction());
            ev.volume(p.getVolume() / 100, p.isMuted());
        };
        p = new w.YT!.Player(el, {
            host: 'https://www.youtube-nocookie.com',
            videoId: src.id,
            width: '100%',
            height: '100%',
            playerVars: { controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, rel: 0, start: Math.floor(src.start ?? 0), origin: location.origin },
            events: {
                onReady: () => {
                    ready(
                        {
                            play: () => p!.playVideo(),
                            pause: () => p!.pauseVideo(),
                            seek: (t) => p!.seekTo(t, true),
                            setVolume: (v) => p!.setVolume(Math.round(v * 100)),
                            setMuted: (m) => (m ? p!.mute() : p!.unMute()),
                            setRate: (r) => p!.setPlaybackRate(r),
                            destroy: () => p!.destroy(),
                        },
                        poll
                    );
                    ev.ready(p!.getDuration());
                },
                onStateChange: (e: { data: number }) => {
                    const t = p!.getCurrentTime();
                    if (e.data === 1) ev.playing(t);
                    else if (e.data === 2) ev.paused(t);
                    else if (e.data === 3) ev.buffering(t);
                    else if (e.data === 0) ev.ended();
                    poll();
                },
                onPlaybackRateChange: (e: { data: number }) => ev.rate(e.data),
                onError: (e: { data: number }) => ev.error(`YouTube error ${e.data}`),
            },
        });
    }

    async function vimeo(el: HTMLElement, src: EmbedSource, ev: On, ready: (d: Driver, poll: () => void) => void): Promise<void> {
        type VimeoPlayer = {
            on(e: string, cb: (d: Record<string, number>) => void): void;
            play(): Promise<void>;
            pause(): Promise<void>;
            setCurrentTime(t: number): Promise<number>;
            setVolume(v: number): Promise<number>;
            setMuted(m: boolean): Promise<boolean>;
            setPlaybackRate(r: number): Promise<number>;
            getDuration(): Promise<number>;
            getCurrentTime(): Promise<number>;
            destroy(): Promise<void>;
            ready(): Promise<void>;
        };
        const w = window as unknown as { Vimeo?: { Player: new (el: HTMLIFrameElement) => VimeoPlayer } };
        if (!w.Vimeo?.Player) await loadScript('https://player.vimeo.com/api/player.js');
        const iframe = document.createElement('iframe');
        // muted: iOS sesli başlatmayı ancak iframe'e dokunulunca izin verir — sessiz başlangıç adreste de bildirilir.
        const q = new URLSearchParams({ controls: '0', dnt: '1', playsinline: '1', autopause: '0', title: '0', byline: '0', portrait: '0', keyboard: '0', muted: st.muted ? '1' : '0' });
        if (src.hash) q.set('h', src.hash);
        iframe.src = `https://player.vimeo.com/video/${encodeURIComponent(src.id)}?${q}${src.start ? `#t=${Math.floor(src.start)}s` : ''}`;
        iframe.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
        iframe.title = 'Vimeo';
        el.replaceWith(iframe);
        const p = new w.Vimeo!.Player(iframe);
        const quiet = (x: Promise<unknown>): void => void x.catch(() => {});
        const slow = setTimeout(() => ev.warn('Vimeo: player not ready after 15 s'), 15000);
        await p.ready().finally(() => clearTimeout(slow));
        const duration = await p.getDuration();
        p.on('play', (d) => ev.playing(d.seconds ?? 0));
        p.on('pause', (d) => ev.paused(d.seconds ?? 0));
        p.on('ended', () => ev.ended());
        p.on('timeupdate', (d) => ev.time(d.seconds!, d.duration));
        p.on('progress', (d) => ev.progress(d.percent ?? 0));
        p.on('bufferstart', () => void p.getCurrentTime().then((t) => ev.buffering(t)));
        p.on('bufferend', () => void p.getCurrentTime().then((t) => ev.playing(t)));
        p.on('seeked', (d) => ev.time(d.seconds!, d.duration));
        p.on('volumechange', (d) => ev.volume(d.volume!, d.volume === 0));
        p.on('playbackratechange', (d) => ev.rate(d.playbackRate!));
        p.on('error', () => ev.error('Vimeo error'));
        ready(
            {
                play: () =>
                    void p.play().catch((e: { name?: string }) => {
                        // Sesli başlatma engellendi (iOS): sessiz dene; o da olmazsa duraklatılmış görün.
                        if (e?.name === 'NotAllowedError' && !st.muted) {
                            ev.volume(st.volume, true);
                            ev.warn('Vimeo: playback with sound was blocked, started muted');
                            void p
                                .setMuted(true)
                                .then(() => p.play())
                                .catch((e2: { name?: string }) => {
                                    ev.paused(st.time);
                                    ev.warn(`Vimeo: playback blocked (${e2?.name ?? e2})`);
                                });
                            return;
                        }
                        ev.paused(st.time);
                        ev.warn(`Vimeo: playback blocked (${e?.name ?? e})`);
                    }),
                pause: () => quiet(p.pause()),
                seek: (t) => quiet(p.setCurrentTime(t)),
                setVolume: (v) => quiet(p.setVolume(v)),
                setMuted: (m) => quiet(p.setMuted(m)),
                setRate: (r) => quiet(p.setPlaybackRate(r)),
                destroy: () => quiet(p.destroy()),
            },
            () => {}
        );
        ev.ready(duration);
    }
}
