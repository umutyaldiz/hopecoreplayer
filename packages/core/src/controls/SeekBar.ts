import { durationText } from '../utils/duration-text';
import type { HopeLocaleStrings } from '../i18n/types';
import { formatTime } from '../utils/format-time';
import { vodSeekTarget } from '../utils/seek-by';
import { haptic } from '../utils/anim';
import { SmoothTime } from '../utils/smooth-time';

/**
 * Div tabanlı scrubber (role="slider"). Çizim transform ile (layout tetiklemez), oynarken rAF döngüsü.
 * Chapter modunda zaman ↔ piksel eşlemesi parçaların ölçülmüş geometrisinden.
 */
export interface SeekBarChapterRange {
    /** 0–1 arası oran. */
    start: number;
    end: number;
    /** Bu bölümün oynatılmış dolgusunun rengi — verilmezse tema accent'i. */
    color?: string;
}

interface ChapterState extends SeekBarChapterRange {
    el: HTMLDivElement;
    bufferedEl: HTMLDivElement;
    hoverEl: HTMLDivElement;
    playedEl: HTMLDivElement;
    /** seek bar'ın sol kenarına göre px — measureChapters() dolduruyor. */
    left: number;
    width: number;
}

/** Canlıda geri sarılabilir pencere bundan kısaysa (sn) yayın DVR'sız sayılır — seek bar pasif. */
const MIN_LIVE_WINDOW_SEC = 10;
/** Canlıda seek bar'ın en sağına tıklanınca canlı ucun bu kadar gerisine gidilir (sn). */
const LIVE_EDGE_SAFETY_SEC = 1;
/**
 * Canlı hedef konumdan bu kadar (sn) gerideyse izleyici hâlâ "canlıda" sayılır: thumb sağ uçta, rozet kırmızı. Ağ
 * dalgalanmasıyla oynatma hedefin birkaç saniye gerisine düşebilir — her seferinde "geride" görünmesin.
 */
export const LIVE_EDGE_TOLERANCE_SEC = 15;

export class SeekBar {
    readonly el: HTMLDivElement;
    private readonly trackEl: HTMLDivElement;
    private chaptersEl: HTMLDivElement | null = null;
    private chapters: ChapterState[] = [];
    /** İmlecin üstündeki zaman (varsayılan, plugin gerektirmez) — kendi zamanını gösteren plugin'ler `suppressHoverTime` ile gizler. */
    private readonly hoverTimeEl: HTMLDivElement;
    private readonly hoverTimeSuppressors = new Set<string>();
    private readonly playedEl: HTMLDivElement;
    private readonly bufferedEl: HTMLDivElement;
    /** Üzerine gelme / sürükleme dolgusu: baştan imlecin olduğu yere kadar (YouTube gibi). */
    private readonly hoverFillEl: HTMLDivElement;
    private readonly thumbEl: HTMLDivElement;
    private readonly video: HTMLVideoElement;
    private readonly smooth: SmoothTime;
    private readonly labels: HopeLocaleStrings;
    private dragging = false;
    private readonly markerEls: HTMLDivElement[] = [];
    private trackWidth = 0;
    private readonly resizeObserver: ResizeObserver;
    private readonly abort = new AbortController();
    private rafId: number | null = null;

    constructor(video: HTMLVideoElement, labels: HopeLocaleStrings) {
        this.video = video;
        this.smooth = new SmoothTime(video);
        this.labels = labels;

        this.el = document.createElement('div');
        this.el.setAttribute('part', 'seek-bar');
        // Tıklama alanı (--hp-seek-hit-h) görünür track'ten büyük.
        this.el.className =
            'hp-seekbar hp:relative hp:h-[var(--hp-seek-hit-h)] hp:flex hp:items-center hp:cursor-pointer hp:group hp:touch-none';
        this.el.setAttribute('role', 'slider');
        this.el.setAttribute('tabindex', '0');
        this.el.setAttribute('aria-label', labels.seekBar);
        this.el.setAttribute('aria-valuemin', '0');
        // Süre bilinmeden (yükleme / hata) de geçerli slider.
        this.el.setAttribute('aria-valuemax', '0');
        this.el.setAttribute('aria-valuenow', '0');

        const track = document.createElement('div');
        track.className =
            'hp-seek-track hp:absolute hp:inset-x-0 hp:h-[var(--hp-seek-track-h)] hp:rounded-full hp:bg-on-surface/25 ' +
            'hp:group-hover:h-[var(--hp-seek-track-h-hover)] hp:transition-[height] hp:duration-150';
        this.el.appendChild(track);
        this.trackEl = track;

        this.bufferedEl = document.createElement('div');
        this.bufferedEl.className = 'hp-seek-buffer hp:absolute hp:inset-0 hp:rounded-full hp:bg-on-surface/40';
        this.bufferedEl.style.transformOrigin = 'left';
        this.bufferedEl.style.willChange = 'transform';
        track.appendChild(this.bufferedEl);

        this.hoverFillEl = document.createElement('div');
        this.hoverFillEl.className = 'hp-seek-hover-fill';
        track.appendChild(this.hoverFillEl);

        this.playedEl = document.createElement('div');
        this.playedEl.className = 'hp-seek-played hp:absolute hp:inset-0 hp:rounded-full hp:bg-accent';
        this.playedEl.style.transformOrigin = 'left';
        this.playedEl.style.willChange = 'transform';
        track.appendChild(this.playedEl);

        // Boyut/ölçek tailwind.css'te (.hp-seek-thumb): her zaman görünür ve küçük, seek bar hover'ında büyür.
        this.thumbEl = document.createElement('div');
        this.thumbEl.className = 'hp-seek-thumb';
        this.thumbEl.setAttribute('part', 'seek-thumb');
        this.el.appendChild(this.thumbEl);

        // İmlecin altındaki küçük nokta — nereye tıklanacağını gösterir.

        this.hoverTimeEl = document.createElement('div');
        this.hoverTimeEl.className = 'hp-seek-time';
        this.hoverTimeEl.setAttribute('part', 'seek-time');
        this.el.appendChild(this.hoverTimeEl);

        this.el.addEventListener('pointerdown', this.onPointerDown);
        this.el.addEventListener('pointermove', this.onHoverMove);
        this.el.addEventListener('pointerleave', this.onHoverLeave);
        this.el.addEventListener('keydown', this.onKeyDown);
        const o = { signal: this.abort.signal };
        video.addEventListener('play', this.startLoop, o);
        video.addEventListener('pause', this.stopLoop, o);
        video.addEventListener('ended', this.stopLoop, o);
        video.addEventListener('seeked', this.onSeeked, o);
        // rAF döngüsü yalnızca OYNARKEN çalışır — duraklıyken/scrub ederken
        // (ör. seek sonrası henüz play tetiklenmeden) konum hâlâ güncel
        // kalsın diye timeupdate/progress/loadedmetadata da dinleniyor.
        video.addEventListener('timeupdate', this.render, o);
        video.addEventListener('progress', this.render, o);
        video.addEventListener('loadedmetadata', this.render, o);
        if (!video.paused) this.startLoop();

        this.resizeObserver = new ResizeObserver(() => {
            this.trackWidth = this.layoutWidth();
            this.measureChapters();
            this.render();
        });
        this.resizeObserver.observe(this.el);
        this.trackWidth = this.layoutWidth();
    }

    /** Canlıda hover zamanını başka bir bileşen gösteriyor mu (live-wall-clock tooltip'i) — üst üste binmesin. */
    liveHoverHandled = false;
    /**
     * Canlıda oynatıcının hedef konumu (hls.js `liveSyncPosition` — yayını bilerek uçtan ~3 segment geride oynatır).
     * Seek bar'ın sağ ucu burasıdır; verilmezse seekable sonu.
     */
    liveTarget: (() => number | null) | null = null;

    /**
     * Seek bar'ın temsil ettiği zaman aralığı: VOD'da 0 → süre; canlıda (duration Infinity) yayının izin verdiği
     * geri sarma penceresi (seekable başı → canlı hedef konum). Pencere çok kısaysa (DVR yok) ya da süre bilinmiyorsa null.
     */
    private timeline(): { start: number; end: number; live: boolean } | null {
        const duration = this.video.duration;
        if (Number.isFinite(duration) && duration > 0) return { start: 0, end: duration, live: false };
        if (duration !== Infinity) return null;
        const { seekable } = this.video;
        if (!seekable.length) return null;
        const start = seekable.start(0);
        const seekableEnd = seekable.end(seekable.length - 1);
        // Sağ uç = oynatıcının canlı hedefi: tam uç (seekable sonu) kullanılsaydı canlıda izlerken bile thumb hep
        // birkaç segment geride dururdu.
        const target = this.liveTarget?.();
        const end = target != null && target > start && target <= seekableEnd ? target : seekableEnd;
        return end - start >= MIN_LIVE_WINDOW_SEC ? { start, end, live: true } : null;
    }

    /** Canlıda izleyici canlı konumda mı — kontrol çubuğundaki "● CANLI" rozetiyle aynı ölçü. */
    private atLiveEdge(tl: { end: number }): boolean {
        return tl.end - this.video.currentTime <= LIVE_EDGE_TOLERANCE_SEC;
    }

    /** Kendi zamanını gösteren plugin'ler (sprite/segments) varsayılan hover zamanını gizler — keyed set. */
    suppressHoverTime(key: string, suppressed: boolean): void {
        if (suppressed) this.hoverTimeSuppressors.add(key);
        else this.hoverTimeSuppressors.delete(key);
        if (suppressed) this.hoverTimeEl.removeAttribute('data-visible');
    }

    private readonly onHoverMove = (e: PointerEvent): void => {
        const tl = this.timeline();
        const ratio = this.ratioAtClientX(e.clientX);

        // Baştan imlece kadar dolgu; geri sarılamayan canlıda konum yok.
        this.paintHoverFill(tl ? ratio : null);

        if (this.hoverTimeSuppressors.size || !tl || (tl.live && this.liveHoverHandled)) {
            this.hoverTimeEl.removeAttribute('data-visible');
            return;
        }
        // İşaretin üzerindeyken onun tam zamanı (piksel yuvarlaması 0:00 göstermesin).
        const marker = this.markerAt(e.clientX);
        const at = marker ? Number(marker.dataset.ratio) : ratio;
        const time = tl.start + at * (tl.end - tl.start);
        // Canlıda mutlak zaman anlamsız — canlı uçtan ne kadar geride ("-1:24").
        const timeText = tl.live ? `-${formatTime(tl.end - time)}` : formatTime(time);
        const label = marker?.dataset.label ?? null;
        if (label) {
            const l = document.createElement('span');
            l.className = 'hp-seek-time-label';
            l.textContent = label;
            this.hoverTimeEl.replaceChildren(l, ` · ${timeText}`);
        } else {
            this.hoverTimeEl.textContent = timeText;
        }
        this.hoverTimeEl.setAttribute('data-visible', '');
        // İmleci ortala, seek bar kenarlarından taşma.
        const w = this.hoverTimeEl.offsetWidth;
        const x = Math.min(Math.max(this.layoutXAtClientX(e.clientX) - w / 2, 0), Math.max(this.trackWidth - w, 0));
        this.hoverTimeEl.style.transform = `translateX(${x}px)`;
    };

    /** Baştan `ratio`'ya kadar açık dolgu; null gizler. Bölümlü çizgide her bölüm kendi payına göre. */
    private paintHoverFill(ratio: number | null): void {
        this.el.toggleAttribute('data-hover-fill', ratio !== null);
        if (ratio === null) return;
        if (this.chapters.length) {
            for (const c of this.chapters) {
                const span = c.end - c.start;
                const local = span > 0 ? Math.min(1, Math.max(0, (ratio - c.start) / span)) : 0;
                c.hoverEl.style.transform = `scaleX(${local.toFixed(4)})`;
            }
        } else {
            this.hoverFillEl.style.transform = `scaleX(${Math.min(1, Math.max(0, ratio)).toFixed(4)})`;
        }
    }

    private readonly onHoverLeave = (): void => {
        if (!this.dragging) this.paintHoverFill(null);
        for (const m of this.markerEls) m.removeAttribute('data-hover');
        this.hoverTimeEl.removeAttribute('data-visible');
    };

    private ratioFromEvent(e: PointerEvent): number {
        return this.ratioAtClientX(e.clientX);
    }

    /** Ekran x koordinatını 0–1 zaman oranına çevirir — chapter modunda parça boşluklarını hesaba katar (segments plugin'inin hover popup'ı da bunu kullanıyor). */
    ratioAtClientX(clientX: number): number {
        const x = this.layoutXAtClientX(clientX);
        if (!this.chapters.length) return this.trackWidth > 0 ? Math.min(1, Math.max(0, x / this.trackWidth)) : 0;

        for (let i = 0; i < this.chapters.length; i++) {
            const c = this.chapters[i]!;
            const next = this.chapters[i + 1];
            // Parçanın kendisi + ardından gelen boşluk bu parçaya ait sayılıyor.
            const zoneEnd = next ? next.left : Infinity;
            if (x < zoneEnd || !next) {
                const local = c.width > 0 ? Math.min(1, Math.max(0, (x - c.left) / c.width)) : 0;
                return c.start + local * (c.end - c.start);
            }
        }
        return 1;
    }

    /** 0–1 zaman oranının seek bar üzerindeki px konumu (thumb için). */
    private xAtRatio(ratio: number): number {
        if (!this.chapters.length) return ratio * this.trackWidth;
        const c = this.chapters.find((ch) => ratio < ch.end) ?? this.chapters[this.chapters.length - 1]!;
        const span = c.end - c.start;
        const local = span > 0 ? Math.min(1, Math.max(0, (ratio - c.start) / span)) : 0;
        return c.left + local * c.width;
    }

    /** Track'i sıralı, 0→1'i kesintisiz kapsayan oran aralıklarına göre ayrı parçalara böler. */
    setChapters(ranges: SeekBarChapterRange[]): HTMLDivElement[] {
        this.clearChapters();
        if (!ranges.length) return [];

        const container = document.createElement('div');
        container.className = 'hp-chapters';
        this.chapters = ranges.map((r) => {
            const el = document.createElement('div');
            el.className = 'hp-chapter';
            el.setAttribute('part', 'segment-band');
            el.style.flex = `${Math.max(r.end - r.start, 0)} 1 0px`;

            const bufferedEl = document.createElement('div');
            bufferedEl.className = 'hp-chapter-fill hp-chapter-buffered';
            const hoverEl = document.createElement('div');
            hoverEl.className = 'hp-chapter-fill hp-chapter-hover';
            const playedEl = document.createElement('div');
            playedEl.className = 'hp-chapter-fill hp-chapter-played';
            if (r.color) playedEl.style.background = r.color;
            el.append(bufferedEl, hoverEl, playedEl);
            container.appendChild(el);
            return { ...r, el, bufferedEl, hoverEl, playedEl, left: 0, width: 0 };
        });

        // Tek track gizleniyor, parçalar onun yerini alıyor (thumb/marker'lar üstte kalsın diye track'ten hemen sonra).
        this.trackEl.style.display = 'none';
        this.trackEl.after(container);
        this.chaptersEl = container;
        this.measureChapters();
        this.render();
        return this.chapters.map((c) => c.el);
    }

    clearChapters(): void {
        this.chaptersEl?.remove();
        this.chaptersEl = null;
        this.chapters = [];
        this.trackEl.style.display = '';
        this.render();
    }

    /**
     * Seek bar'ın DÜZEN genişliği (px). getBoundingClientRect() ata elementlerin CSS transform'undan etkilenir: player
     * ölçekli bir giriş animasyonuyla (ör. scale(0.985)) gösterilirken ölçülürse genişlik küçük kalıyor, animasyon
     * bitince düzen boyutu değişmediği için ResizeObserver tekrar tetiklenmiyor ve thumb dolu kısmın gerisinde kalıyordu.
     */
    /** Ekran x koordinatının seek bar içindeki DÜZEN px'i (ata transform'u ölçekliyorsa ona göre düzeltilmiş). */
    private layoutXAtClientX(clientX: number): number {
        const rect = this.el.getBoundingClientRect();
        return rect.width > 0 ? ((clientX - rect.left) * this.trackWidth) / rect.width : 0;
    }

    private layoutWidth(): number {
        return parseFloat(getComputedStyle(this.el).width) || this.el.offsetWidth;
    }

    private measureChapters(): void {
        if (!this.chapters.length) return;
        const bar = this.el.getBoundingClientRect();
        // Ekran px'ini düzen px'ine çevir (ata transform'u varsa) — thumb `translate` düzen px'inde konumlanıyor.
        const k = bar.width > 0 ? this.trackWidth / bar.width : 1;
        for (const c of this.chapters) {
            const r = c.el.getBoundingClientRect();
            c.left = (r.left - bar.left) * k;
            c.width = r.width * k;
        }
    }

    /** Sürüklerken thumb'ın gösterdiği konum (video sarmayı henüz bitirmemiş olabilir); null = videonun konumu. */
    private scrubTime: number | null = null;
    /** Sarma sürerken gelen son hedef — o sarma bitince uygulanır. */
    private pendingSeek: number | null = null;
    private readonly onSeeked = (): void => {
        if (this.pendingSeek === null) return this.render();
        const t = this.pendingSeek;
        this.pendingSeek = null;
        this.video.currentTime = t;
    };

    /** Bırakınca thumb'ı tutmanın son anı (ms) — video oturmasa da en geç o zaman bırakılır. */
    private holdUntil = 0;
    /** Bırakıldıktan sonra video hedefe oturdu mu (sarma bitti, devam edecekse oynuyor ve hedefe ulaştı). */
    private holdSettled(hold: number): boolean {
        if (performance.now() > this.holdUntil) return true;
        if (this.video.seeking || this.pendingSeek !== null) return false;
        if (this.resuming || (this.holdResume && this.video.paused)) return false;
        return !this.holdResume || this.video.currentTime >= hold - 0.05;
    }
    /** Bırakılan sürükleme oynatmayı sürdürecek mi (thumb tutma kararı için). */
    private holdResume = false;

    /** Sürüklerken video durur (parmak beklerken ilerlemesin); bırakınca oynuyorduysa devam eder. */
    private resumeAfterScrub = false;

    /** Sürükleme sürüyor mu — bu sıradaki duraklatma izleyicinin duraklatması sayılmaz (olay / ikon değişmez). */
    get scrubbing(): boolean {
        return this.dragging || this.resuming;
    }
    /** Bırakıldı, oynatma yeniden başlıyor — `play` olayı gelene kadar (o da sürüklemenin parçası). */
    private resuming = false;

    private readonly onPointerDown = (e: PointerEvent): void => {
        if (this.dragging) return;
        this.dragging = true;
        this.el.setAttribute('data-dragging', '');
        this.el.setPointerCapture(e.pointerId);
        this.resumeAfterScrub = !this.video.paused;
        // İşaret duraklatmadan önce: pause olayını dinleyenler bunun sürükleme olduğunu bilsin.
        this.notifyScrub();
        if (this.resumeAfterScrub) this.video.pause();
        this.markJump();
        this.seekToRatio(this.ratioFromEvent(e));
        this.el.addEventListener('pointermove', this.onPointerMove);
        this.el.addEventListener('pointerup', this.onPointerUp);
        this.el.addEventListener('pointercancel', this.onPointerUp);
        this.el.addEventListener('lostpointercapture', this.onPointerUp);
    };

    private readonly onPointerMove = (e: PointerEvent): void => {
        if (!this.dragging) return;
        // Sürüklemede imleç parmağı anında izler — tıklamanın yumuşak geçişi kalkar.
        this.endJump();
        this.seekToRatio(this.ratioFromEvent(e));
    };

    /** Sıçramalar (tıklama, klavye, atlama butonları) 100 ms'lik geçişle — oynarken / sürüklerken geçiş yok. */
    private jumpTimer: ReturnType<typeof setTimeout> | null = null;
    private prevShown = -1;
    private markJump(): void {
        if (this.jumpTimer) clearTimeout(this.jumpTimer);
        this.el.setAttribute('data-jump', '');
        this.jumpTimer = setTimeout(() => this.endJump(), 160);
    }
    private endJump(): void {
        if (this.jumpTimer) clearTimeout(this.jumpTimer);
        this.jumpTimer = null;
        this.el.removeAttribute('data-jump');
    }

    /** Bırakma, iptal (ör. iOS sistem hareketi) ya da yakalamanın kaybı — sürükleme biter, oynatma sürer. */
    private readonly onPointerUp = (e: PointerEvent): void => {
        if (!this.dragging) return;
        this.el.removeEventListener('pointermove', this.onPointerMove);
        this.el.removeEventListener('pointerup', this.onPointerUp);
        this.el.removeEventListener('pointercancel', this.onPointerUp);
        this.el.removeEventListener('lostpointercapture', this.onPointerUp);
        if (this.el.hasPointerCapture(e.pointerId)) this.el.releasePointerCapture(e.pointerId);
        const resume = this.resumeAfterScrub;
        this.resumeAfterScrub = false;
        this.dragging = false;
        // Parmakla bırakınca kısa titreşim (Android) — iptal edilen dokunuşta değil.
        if (e.type === 'pointerup' && e.pointerType === 'touch') haptic();
        this.el.removeAttribute('data-dragging');
        // Dokunmatikte üzerine gelme yok: parmak kalkınca dolgu da kalkar (fareyle imleç hâlâ üstündeyse kalır).
        if (e.pointerType !== 'mouse') this.paintHoverFill(null);
        if (this.pendingSeek !== null && !this.video.seeking) this.onSeeked();
        // Thumb bırakılan yerde kalır; video oraya oturunca (render) kendi konumuna döner — geri / ileri kayma yok.
        this.holdResume = resume;
        this.holdUntil = performance.now() + 1500;
        this.render();
        if (!resume) return this.notifyScrub();
        // play olayı ayrı bir görevde gelir: o ana kadar "sürükleme sürüyor" sayılır (hp:play gönderilmez).
        this.resuming = true;
        const done = (): void => {
            this.video.removeEventListener('play', done);
            if (!this.resuming) return;
            this.resuming = false;
            this.notifyScrub();
        };
        this.video.addEventListener('play', done);
        void this.video.play().catch(done);
        setTimeout(done, 1000);
    };

    /** Sürükleme başladı / bitti (player `data-scrubbing` işaretini buna göre koyar). */
    onScrubChange: ((scrubbing: boolean) => void) | null = null;
    private lastScrub = false;
    private notifyScrub(): void {
        const now = this.scrubbing;
        if (now === this.lastScrub) return;
        this.lastScrub = now;
        this.onScrubChange?.(now);
    }

    /** Odaktayken ←/→ sarma süresi (sn) — player'ın klavye kısayoluyla aynı (options.keyboardSeekStep). */
    keyboardStep = 5;
    /** Odaktayken ok tuşuyla sarıldığında (sn, negatif = geri) — sarma bildirimi için. */
    onKeyboardSeek: ((delta: number) => void) | null = null;

    private readonly onKeyDown = (e: KeyboardEvent): void => {
        const tl = this.timeline();
        if (!tl) return;
        if (!this.dragging) this.scrubTime = null;

        if (e.key === 'ArrowRight') {
            this.video.currentTime = vodSeekTarget(this.video, Math.min(tl.end, this.video.currentTime + this.keyboardStep));
            this.onKeyboardSeek?.(this.keyboardStep);
            e.preventDefault();
        } else if (e.key === 'ArrowLeft') {
            this.video.currentTime = Math.max(tl.start, this.video.currentTime - this.keyboardStep);
            this.onKeyboardSeek?.(-this.keyboardStep);
            e.preventDefault();
        }
    };

    private seekToRatio(ratio: number): void {
        const tl = this.timeline();
        if (!tl) return;
        const time = tl.start + ratio * (tl.end - tl.start);
        // Canlıda tam uca değil biraz gerisine — en son segmentin sonuna seek edince oynatma takılabiliyor.
        const target = tl.live ? Math.min(time, tl.end - LIVE_EDGE_SAFETY_SEC) : vodSeekTarget(this.video, time);
        // Sürüklerken önceki sarma bitmeden yenisi gelirse bekletilir, bitince en sonuncusu uygulanır (WebKit ara
        // sarmaları yutuyordu; mobilde de her harekette çözme yapmaz). Thumb beklemeden parmağı izler.
        this.scrubTime = this.dragging ? target : null;
        if (this.dragging && this.video.seeking) this.pendingSeek = target;
        else this.video.currentTime = target;
        // video'nun kendi 'timeupdate'i asenkron/gecikmeli olabilir —
        // sürüklerken parmak/imleçle thumb arasında gecikme hissi
        // bırakmamak için konumu HEMEN, burada çiziyoruz.
        this.render();
    }

    /** Kontroller görünür mü — gizliyken kare döngüsü durur (konum timeupdate ile güncel kalır). */
    private shown = true;
    get isShown(): boolean {
        return this.shown;
    }
    private hideTimer: ReturnType<typeof setTimeout> | null = null;
    setShown(shown: boolean): void {
        if (shown === this.shown) return;
        this.shown = shown;
        if (this.hideTimer) clearTimeout(this.hideTimer);
        this.hideTimer = null;
        if (!shown) {
            // Kontroller 200 ms'de söner — o sürede de her karede çiz (yoksa çubuk sönerken sıçrıyordu).
            this.hideTimer = setTimeout(() => {
                this.hideTimer = null;
                if (this.shown || this.rafId === null) return;
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }, 300);
            return;
        }
        this.render();
        if (!this.video.paused) this.startLoop();
    }

    /** Son yazılan stil / nitelik değerleri — aynısı tekrar yazılmaz (her karede gereksiz stil hesabı olmasın). */
    private readonly written = new WeakMap<HTMLElement, Record<string, string>>();
    private put(el: HTMLElement, prop: 'transform' | 'translate', value: string): void {
        let w = this.written.get(el);
        if (!w) this.written.set(el, (w = {}));
        if (w[prop] === value) return;
        w[prop] = value;
        el.style[prop] = value;
    }
    private attr(name: string, value: string): void {
        if (this.el.getAttribute(name) !== value) this.el.setAttribute(name, value);
    }

    private readonly startLoop = (): void => {
        if (this.rafId !== null || !this.shown) return;
        const tick = (): void => {
            this.render();
            this.rafId = requestAnimationFrame(tick);
        };
        this.rafId = requestAnimationFrame(tick);
    };

    private readonly stopLoop = (): void => {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this.render();
    };

    private readonly render = (): void => {
        const tl = this.timeline();
        // Zaman aralığı yoksa (geri sarılamayan canlı / henüz metadata yok) thumb gizlenir — CSS `.hp-seekbar[data-no-duration]`.
        this.el.toggleAttribute('data-no-duration', !tl);
        this.el.toggleAttribute('data-live', !!tl?.live);
        if (!tl) {
            this.hoverTimeEl.removeAttribute('data-visible');
            this.put(this.playedEl, 'transform', 'scaleX(0)');
            this.put(this.thumbEl, 'translate', '-50% 0');
            this.put(this.bufferedEl, 'transform', 'scaleX(0)');
            return;
        }
        const span = tl.end - tl.start;
        const toRatio = (t: number): number => Math.min(1, Math.max(0, (t - tl.start) / span));

        // Canlıda, canlı konumdayken thumb sağ uçta — rozet "canlı" derken seek bar "geride" göstermesin.
        if (this.scrubTime !== null && !this.dragging && this.holdSettled(this.scrubTime)) this.scrubTime = null;
        const shown = this.scrubTime ?? this.smooth.get();
        // Yalnızca gerçek sarmada (klavye, ±10 sn) — ilk çizim / canlı pencere değişimi kaymasın.
        if (this.prevShown >= 0 && !this.dragging && this.video.seeking && Math.abs(shown - this.prevShown) > 0.5) this.markJump();
        this.prevShown = shown;
        const playedRatio = tl.live && this.atLiveEdge(tl) && this.scrubTime === null ? 1 : toRatio(shown);
        // `translate` (transform DEĞİL): CSS'teki `scale` transform'u da ölçekleyip konumu kaydırırdı.
        this.put(this.thumbEl, 'translate', `calc(${this.xAtRatio(playedRatio).toFixed(2)}px - 50%) 0`);

        let bufferedEnd = 0;
        for (let i = 0; i < this.video.buffered.length; i++) {
            if (this.video.buffered.start(i) <= this.video.currentTime) {
                bufferedEnd = Math.max(bufferedEnd, this.video.buffered.end(i));
            }
        }
        const bufferedRatio = toRatio(bufferedEnd);

        if (this.chapters.length) {
            // Her parça kendi yerel oranıyla dolar: önceki parçalar tam, sonrakiler boş.
            for (const c of this.chapters) {
                const span = c.end - c.start;
                const local = (r: number): number => (span > 0 ? Math.min(1, Math.max(0, (r - c.start) / span)) : 0);
                this.put(c.playedEl, 'transform', `scaleX(${local(playedRatio).toFixed(4)})`);
                this.put(c.bufferedEl, 'transform', `scaleX(${local(bufferedRatio).toFixed(4)})`);
            }
        } else {
            this.put(this.playedEl, 'transform', `scaleX(${playedRatio.toFixed(4)})`);
            this.put(this.bufferedEl, 'transform', `scaleX(${bufferedRatio.toFixed(4)})`);
        }

        // Geçilen işaretler soluklaşır.
        for (const m of this.markerEls) m.toggleAttribute('data-passed', Number(m.dataset.ratio) <= playedRatio);

        this.attr('aria-valuemin', String(Math.floor(tl.start)));
        this.attr('aria-valuemax', String(Math.floor(tl.end)));
        this.attr('aria-valuenow', String(Math.floor(this.video.currentTime)));
        this.attr('aria-valuetext', this.valueText(tl));
    };

    private valueKey = '';
    private valueTextCache = '';
    /** "1 dakika 5 saniye / 10 dakika"; canlıda "CANLI" ya da uçtan geride kalan süre. */
    private valueText(tl: { start: number; end: number; live: boolean }): string {
        const now = Math.floor(this.scrubTime ?? this.video.currentTime);
        const lang = this.labels.lang;
        const key = `${now}|${Math.floor(tl.end)}|${tl.live}|${lang}`;
        if (key === this.valueKey) return this.valueTextCache;
        this.valueKey = key;
        if (tl.live) this.valueTextCache = this.atLiveEdge(tl) ? this.labels.live : `${this.labels.live} -${durationText(tl.end - now, lang)}`;
        else this.valueTextCache = this.labels.seekValueText(durationText(now, lang), durationText(tl.end, lang));
        return this.valueTextCache;
    }

    /** 0–1 arası oranda, çizginin ortasına bir işaret noktası ekler (markers, etkileşimli öğeler, A-B döngü). */
    addMarker(ratio: number, extraClass = '', label?: string): HTMLDivElement {
        const r = Math.min(1, Math.max(0, ratio));
        const marker = document.createElement('div');
        marker.className = `hp-seek-marker ${extraClass}`.trim();
        marker.setAttribute('part', 'seek-marker');
        marker.dataset.ratio = String(r);
        if (label) marker.dataset.label = label;
        marker.style.left = `${r * 100}%`;
        this.el.appendChild(marker);
        // Eklentilerin kaldırdığı işaretler listeden düşer.
        for (let i = this.markerEls.length - 1; i >= 0; i--) if (this.markerEls[i]?.parentNode !== this.el) this.markerEls.splice(i, 1);
        this.markerEls.push(marker);
        this.render();
        return marker;
    }

    /** İmlecin yakınındaki (±8 px) etiketli işaretin metni — önizleme balonları "Etiket · 0:42" gösterir. */
    markerLabelAt(clientX: number): string | null {
        return this.markerAt(clientX)?.dataset.label ?? null;
    }

    private markerAt(clientX: number): HTMLDivElement | null {
        const x = this.layoutXAtClientX(clientX);
        let best: HTMLDivElement | null = null;
        let bestDist = Infinity;
        for (const m of this.markerEls) {
            if (!m.dataset.label || !m.isConnected) continue;
            const d = Math.abs(this.xAtRatio(Number(m.dataset.ratio)) - x);
            // Varsayılan ±8 px; geniş işaretlerde (ısı haritası tepesi) dilimin yarısı.
            const hit = Math.max(8, Number(m.dataset.hitRatio ?? 0) * this.trackWidth);
            if (d <= hit && d < bestDist) {
                best = m;
                bestDist = d;
            }
        }
        for (const m of this.markerEls) m.toggleAttribute('data-hover', m === best);
        return best;
    }

    clearMarkers(): void {
        this.markerEls.forEach((m) => m.remove());
        this.markerEls.length = 0;
    }

    refreshLabels(): void {
        this.el.setAttribute('aria-label', this.labels.seekBar);
        this.valueKey = '';
    }

    /** Sayfadan ayrılınca çizim döngüsü durur (oynayınca yeniden başlar). */
    disconnect(): void {
        this.stopLoop();
    }

    destroy(): void {
        if (this.rafId !== null) cancelAnimationFrame(this.rafId);
        if (this.hideTimer) clearTimeout(this.hideTimer);
        if (this.jumpTimer) clearTimeout(this.jumpTimer);
        this.smooth.destroy();
        this.resizeObserver.disconnect();
        this.abort.abort();
        this.clearMarkers();
        this.chaptersEl?.remove();
    }
}
