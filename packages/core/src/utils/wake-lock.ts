type Sentinel = { release(): Promise<void>; released: boolean };
type WakeLockApi = { request(type: 'screen'): Promise<Sentinel> };

/**
 * Video (ya da reklam) oynarken ekran kararmaz. Sessiz döngü (arka plan videosu) ve yalnızca ses kilit almaz.
 * Sekme gizlenince tarayıcı kilidi bırakır; geri gelince yeniden alınır.
 */
export function keepScreenAwake(host: HTMLElement, video: HTMLVideoElement, signal: AbortSignal, enabled: () => boolean): void {
    const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    if (!api) return;
    let lock: Sentinel | null = null;
    let pending = false;
    let ad = false;

    const wanted = (): boolean =>
        enabled() &&
        document.visibilityState === 'visible' &&
        (ad || (!video.paused && !video.ended && video.videoWidth > 0 && !(video.muted && video.loop)));

    const sync = (): void => {
        if (wanted()) {
            if ((lock && !lock.released) || pending) return;
            pending = true;
            api.request('screen')
                .then((l) => {
                    lock = l;
                    // İstek sürerken durduysa hemen bırak.
                    if (!wanted() || signal.aborted) void release();
                })
                .catch(() => {})
                .finally(() => (pending = false));
        } else void release();
    };
    const release = async (): Promise<void> => {
        const l = lock;
        lock = null;
        if (l && !l.released) await l.release().catch(() => {});
    };

    for (const ev of ['playing', 'pause', 'ended', 'emptied', 'volumechange']) video.addEventListener(ev, sync, { signal });
    host.addEventListener('hp:adstart', () => ((ad = true), sync()), { signal });
    host.addEventListener('hp:adend', () => ((ad = false), sync()), { signal });
    document.addEventListener('visibilitychange', sync, { signal });
    signal.addEventListener('abort', () => void release(), { once: true });
    sync();
}
