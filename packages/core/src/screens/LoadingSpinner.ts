/** Kısa takılmalarda (ör. buffer'lı yere sarma) hiç görünmez. */
const SHOW_DELAY_MS = 350;
/** Göründüyse en az bu kadar kalır — açılıp hemen kapanarak yanıp sönmesin. */
const MIN_VISIBLE_MS = 400;
/** CSS solma süresiyle aynı. */
const FADE_MS = 180;

/** video 'waiting' olayında (gecikmeyle, yumuşak) görünür, 'playing'/'canplay'/'pause'da kaybolur. */
export class LoadingSpinner {
    readonly el: HTMLDivElement;
    private readonly abort = new AbortController();
    private showTimer: ReturnType<typeof setTimeout> | null = null;
    private hideTimer: ReturnType<typeof setTimeout> | null = null;
    /** Görünür olmaya başladığı an (opaklık verildiğinde) — en az görünme süresi buradan sayılır. */
    private shownAt = 0;
    /** Gecikme doldu, gösterge açılıyor ya da açık. */
    private showing = false;

    constructor(video: HTMLVideoElement) {
        this.el = document.createElement('div');
        this.el.className =
            'hp-loading-spinner hp:absolute hp:inset-0 hp:flex hp:items-center hp:justify-center hp:pointer-events-none hp:hidden hp:transition-opacity hp:duration-[180ms]';
        this.el.style.opacity = '0';
        this.el.innerHTML =
            '<div class="hp:w-10 hp:h-10 hp:border-[3px] hp:border-on-surface/30 hp:border-t-accent hp:rounded-full hp:animate-spin"></div>';

        const o = { signal: this.abort.signal };
        video.addEventListener('waiting', this.show, o);
        video.addEventListener('playing', this.hide, o);
        video.addEventListener('canplay', this.hide, o);
        video.addEventListener('pause', this.hide, o);
    }

    /** Görünür mü (solarken de sayılır). */
    get visible(): boolean {
        return this.showing;
    }

    private readonly show = (): void => {
        if (this.hideTimer) {
            // Kapanmak üzereyken yeniden beklemeye girdi: açık kalsın.
            clearTimeout(this.hideTimer);
            this.hideTimer = null;
            this.el.style.opacity = '1';
            return;
        }
        if (this.showTimer || this.showing) return;
        this.showTimer = setTimeout(() => {
            this.showTimer = null;
            this.showing = true;
            this.el.classList.remove('hp:hidden');
            // Bir kare sonra: display değişimiyle aynı karede opacity geçişi başlamaz; süre de gerçekten görününce başlar.
            requestAnimationFrame(() => {
                if (!this.showing) return;
                this.shownAt = performance.now();
                this.el.style.opacity = '1';
            });
        }, SHOW_DELAY_MS);
    };

    private readonly hide = (): void => {
        if (this.showTimer) {
            clearTimeout(this.showTimer);
            this.showTimer = null;
        }
        if (!this.showing || this.hideTimer) return;
        if (!this.shownAt) {
            // Henüz görünmeden veri geldi: hiç gösterme.
            this.showing = false;
            this.el.classList.add('hp:hidden');
            return;
        }
        const wait = Math.max(0, MIN_VISIBLE_MS - (performance.now() - this.shownAt));
        this.hideTimer = setTimeout(() => {
            this.el.style.opacity = '0';
            this.hideTimer = setTimeout(() => {
                this.hideTimer = null;
                this.shownAt = 0;
                this.showing = false;
                // Görünmezken dönme animasyonu da durur.
                this.el.classList.add('hp:hidden');
            }, FADE_MS);
        }, wait);
    };

    destroy(): void {
        if (this.showTimer) clearTimeout(this.showTimer);
        if (this.hideTimer) clearTimeout(this.hideTimer);
        this.abort.abort();
    }
}
