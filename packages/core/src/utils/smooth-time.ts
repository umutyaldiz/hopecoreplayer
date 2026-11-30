type FrameVideo = HTMLMediaElement & {
    requestVideoFrameCallback?(cb: (now: number, meta: { mediaTime: number }) => void): number;
    cancelVideoFrameCallback?(handle: number): void;
};

/**
 * Seek bar için oynarken her ekran karesinde akıcı ve görüntüyle uyumlu konum.
 * - Ekrana çizilen kare izlenir (requestVideoFrameCallback): Safari sarmadan sonra saati başlatıp kareleri ~0.4 sn
 *   geç çiziyordu — saati izleyen imleç görüntüden öne kayıp sonra bekliyordu. Sarmadan sonra ilk yeni kareye kadar
 *   imleç sarılan yerde durur.
 * - Kareler (ya da Firefox'ta currentTime) adım adım gelir: aradaki ekran karelerinde en fazla bir kare süresi tahmin.
 * - Kare bilgisi yoksa (ses, görünmeyen video) currentTime ile aynı tahmin; duraklatma / sarma anında gerçek değer.
 */
export class SmoothTime {
    private readonly video: FrameVideo;
    private frameMedia = -1;
    private frameAt = 0;
    private frameStep = 0.05;
    private holdBase = -1;
    private holdUntil = 0;
    private media = -1;
    private at = 0;
    private last = -1;
    private tick = 0;
    private clockStep = 0.05;
    private handle = 0;

    /** Sürmekte olan sarmanın hedefi — sarma bitene kadar imleç bunda durur (ara değerler geri çekmesin). */
    private seekTo = -1;
    private readonly frames: boolean;
    private readonly abort = new AbortController();

    constructor(video: HTMLMediaElement) {
        this.video = video as FrameVideo;
        this.frames = typeof this.video.requestVideoFrameCallback === 'function';
        const o = { signal: this.abort.signal };
        video.addEventListener('seeking', this.onSeeking, o);
        if (!this.frames) return;
        this.handle = this.video.requestVideoFrameCallback!(this.onFrame);
        video.addEventListener('play', this.onPlay, o);
    }

    private readonly onFrame = (now: number, meta: { mediaTime: number }): void => {
        // Beklerken sarılan yerden uzak kare: sarmadan önceki konumun geç çizilen karesi (Safari) — yok say.
        if (this.frameMedia < 0 && this.holdBase >= 0 && Math.abs(meta.mediaTime - this.holdBase) > 0.5) {
            this.handle = this.video.requestVideoFrameCallback!(this.onFrame);
            return;
        }
        const step = meta.mediaTime - this.frameMedia;
        if (this.frameMedia >= 0 && step > 0 && step < 0.2) this.frameStep = step;
        this.frameMedia = meta.mediaTime;
        this.frameAt = now;
        this.handle = this.video.requestVideoFrameCallback!(this.onFrame);
    };

    /** Sarma ve oynatma başlangıcı: ilk yeni kareye kadar (en fazla 1 sn) olduğu yerde dur. Görüntüsüz (ses) içerikte değil. */
    private readonly hold = (): void => {
        // Geri gitme koruması yeni konumdan başlar (sarılan yerin biraz öncesine ait ilk kare imleci geri çekmesin).
        this.last = this.video.currentTime;
        if (!this.frames || typeof this.video.requestVideoFrameCallback !== 'function' || !(this.video as HTMLVideoElement).videoWidth) return;
        this.frameMedia = -1;
        this.holdBase = this.video.currentTime;
        this.holdUntil = performance.now() + 1500;
    };
    private readonly onSeeking = (): void => {
        this.seekTo = this.video.currentTime;
        this.hold();
    };
    private readonly onPlay = this.hold;

    get(): number {
        const v = this.video;
        const t = v.currentTime;
        if (v.seeking && this.seekTo >= 0) return this.seekTo;
        if (v.paused || v.seeking || v.ended || v.readyState < 2 || !(v.playbackRate > 0)) {
            this.media = -1;
            return t;
        }
        const now = performance.now();
        // Saat: currentTime adım adım gelebilir (Firefox, kare başına) — en fazla bir adım tahmin. Saat bir adımdan uzun
        // süre değişmediyse gerçekten durmuştur (Safari sarma / başlangıç takılması): tahmin yok.
        if (t !== this.media) {
            const step = t - this.media;
            if (this.media >= 0 && step > 0 && step < 0.2) this.clockStep = step;
            this.media = t;
            this.at = now;
        }
        const since = ((now - this.at) / 1000) * v.playbackRate;
        const clock = t + (since <= this.clockStep * 1.5 ? Math.min(since, this.clockStep) : 0);
        // Sınırlar: ekrandaki kare (Safari kareleri düzensiz aralıklarla çizer — imleç bunu taklit etmez, yalnızca
        // görüntünün 1.5 kareden fazla önüne / 1 kareden fazla gerisine düşmez). Görüntü durduysa imleç de bekler.
        // Uzun süre kare gelmezse (gizli video, PiP) saat.
        const age = (now - this.frameAt) / 1000;
        const fresh = this.frameMedia >= 0 && age < 1.5;
        const flowing = age <= this.frameStep * 2.5;
        const holding = !fresh && this.frameMedia < 0 && this.holdBase >= 0 && now < this.holdUntil;
        const hi = holding ? Math.min(clock, this.holdBase) : fresh ? Math.min(clock, this.frameMedia + (flowing ? this.frameStep * 1.5 : 0)) : clock;
        const lo = holding ? hi : Math.min(hi, fresh ? this.frameMedia - this.frameStep : t - 0.1);
        // Sabit hız: son konum + geçen süre × oynatma hızı, sınırlara kırpılır.
        let s = this.last >= 0 ? this.last + (Math.min(100, now - this.tick) / 1000) * v.playbackRate : hi;
        if (Math.abs(s - t) > 1) s = hi;
        s = Math.max(lo, Math.min(hi, s));
        // Küçük geri adım yutulur; büyük fark (sarma, döngü) olduğu gibi gösterilir.
        if (this.last >= 0 && s < this.last && this.last - s < 0.15) s = this.last;
        this.last = s;
        this.tick = now;
        return s;
    }

    destroy(): void {
        this.video.cancelVideoFrameCallback?.(this.handle);
        this.abort.abort();
    }
}
