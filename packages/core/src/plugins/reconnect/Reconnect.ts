import type { ReconnectOptions } from '../../types';
import type { HopeLocaleStrings } from '../../i18n/types';
import { adoptStyle } from '../../utils/plugin-style';
import { showToast } from '../shared/toast';
import css from './reconnect.css?inline';

export interface ReconnectContext {
    hostEl: HTMLElement;
    videoEl: HTMLVideoElement;
    overlayEl: HTMLElement;
    i18n: HopeLocaleStrings;
    isLive(): boolean;
    /** Reklam oynarken donma sayılmaz. */
    adActive(): boolean;
    /** Kaynağı yeniden yükler (VOD'da `resumeAt` konumuna). */
    reload(resumeAt: number): Promise<void> | void;
    /** Vazgeçildi — normal hata ekranı. */
    showError(): void;
}

const WIFI_ICON =
    '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="hp-rc-w3" d="M6 18a26 26 0 0 1 36 0"/><path class="hp-rc-w2" d="M12 25a17.5 17.5 0 0 1 24 0"/><path class="hp-rc-w1" d="M18 32a9 9 0 0 1 12 0"/><circle cx="24" cy="38" r="2.6" fill="currentColor" stroke="none"/><path class="hp-rc-slash" d="M10 8l28 34"/></svg>';

type State = 'idle' | 'waiting' | 'trying' | 'offline';

/**
 * Bağlantı koptu ekranı: ağ hatası, çevrimdışı ya da canlıda uzun donma → artan aralıklarla otomatik yeniden bağlanma.
 * Bağlantı gelince hemen denenir; canlıda canlı uçtan, VOD'da kalınan yerden devam edilir.
 */
export class Reconnect {
    private readonly el: HTMLDivElement;
    private readonly titleEl: HTMLElement;
    private readonly textEl: HTMLElement;
    private readonly ringEl: HTMLElement;
    private readonly nowBtn: HTMLButtonElement;
    private state: State = 'idle';
    private attempt = 0;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private tick: ReturnType<typeof setInterval> | null = null;
    private stallTimer: ReturnType<typeof setTimeout> | null = null;
    private verifyTimer: ReturnType<typeof setTimeout> | null = null;
    private lostAt = 0;
    private resumeAt = 0;
    private wasPlaying = false;
    private playing = false;
    private gaveUp = false;
    private dueAt = 0;
    /** Çevrimdışı ama tampondan oynuyor — ekran tampon bitince açılır. */
    private offlineSoft = false;

    constructor(
        private readonly ctx: ReconnectContext,
        private options: ReconnectOptions
    ) {
        adoptStyle(ctx.overlayEl, 'reconnect', css);
        const el = document.createElement('div');
        el.className = 'hp-reconnect';
        el.setAttribute('part', 'reconnect');
        el.setAttribute('role', 'alert');
        el.setAttribute('aria-live', 'assertive');
        const card = document.createElement('div');
        card.className = 'hp-reconnect-card';
        const icon = document.createElement('div');
        icon.className = 'hp-reconnect-icon';
        icon.innerHTML = WIFI_ICON;
        this.ringEl = document.createElement('div');
        this.ringEl.className = 'hp-reconnect-ring';
        icon.prepend(this.ringEl);
        this.titleEl = document.createElement('p');
        this.titleEl.className = 'hp-reconnect-title';
        this.textEl = document.createElement('p');
        this.textEl.className = 'hp-reconnect-text';
        this.nowBtn = document.createElement('button');
        this.nowBtn.type = 'button';
        this.nowBtn.className = 'hp-reconnect-now';
        this.nowBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.tryNow();
        });
        card.append(icon, this.titleEl, this.textEl, this.nowBtn);
        el.append(card);
        for (const ev of ['pointerdown', 'click', 'dblclick'] as const) el.addEventListener(ev, (e) => e.stopPropagation());
        ctx.overlayEl.appendChild(el);
        this.el = el;

        const v = ctx.videoEl;
        v.addEventListener('playing', this.onPlaying);
        v.addEventListener('pause', this.onPause);
        v.addEventListener('waiting', this.onWaiting);
        v.addEventListener('timeupdate', this.onProgress);
        v.addEventListener('canplay', this.onCanPlay);
        addEventListener('offline', this.onOffline);
        addEventListener('online', this.onOnline);
    }

    setOptions(o: ReconnectOptions): void {
        this.options = o;
    }

    get active(): boolean {
        return this.state !== 'idle';
    }

    private applies(): boolean {
        return this.ctx.isLive() || this.options.vod === true;
    }

    /** Hata ekranı açılmadan önce sorulur: true → bu hata burada ele alındı. */
    handle(code: number): boolean {
        if (this.gaveUp) return false;
        if (this.active) {
            if (this.state === 'trying') this.schedule();
            return true;
        }
        const offline = navigator.onLine === false;
        if (code !== 2 && !offline) return false;
        if (!this.applies() && !this.wasLiveHint) return false;
        this.lose(offline ? 'offline' : 'error');
        return true;
    }

    /** Hata anında duration NaN olabilir — son bilinen canlı durumu. */
    private wasLiveHint = false;

    private readonly onPlaying = (): void => {
        this.playing = true;
        this.wasLiveHint = this.ctx.isLive();
        this.clearStall();
        if (navigator.onLine === false) return;
        if (this.active) this.restore();
        this.gaveUp = false;
    };

    /** Duraklatılmışken kopan bağlantı: oynamadan da yüklenince tamam. */
    private readonly onCanPlay = (): void => {
        if (this.state === 'trying' && !this.wasPlaying) this.restore();
    };

    private readonly onPause = (): void => {
        this.playing = false;
        this.clearStall();
    };

    private readonly onProgress = (): void => {
        const v = this.ctx.videoEl;
        if (!this.active && Number.isFinite(v.currentTime)) this.resumeAt = v.currentTime;
        if (this.ctx.isLive()) this.wasLiveHint = true;
    };

    private readonly onWaiting = (): void => {
        if (!this.active && this.offlineSoft && navigator.onLine === false) return this.lose('offline');
        const secs = this.options.stallTimeout ?? 15;
        if (!secs || this.active || !this.ctx.isLive() || this.ctx.videoEl.paused || this.ctx.adActive()) return;
        this.clearStall();
        this.stallTimer = setTimeout(() => {
            this.stallTimer = null;
            const v = this.ctx.videoEl;
            if (!this.active && !v.paused && v.readyState < 3 && !this.ctx.adActive()) this.lose('stall');
        }, secs * 1000);
    };

    private clearStall(): void {
        if (this.stallTimer) clearTimeout(this.stallTimer);
        this.stallTimer = null;
    }

    private readonly onOffline = (): void => {
        if (this.gaveUp || !(this.applies() || this.wasLiveHint)) return;
        if (!this.active) {
            if (!this.playing && this.ctx.videoEl.paused) return;
            // Tamponda veri varsa oynamaya devam et, yalnızca bildir.
            if (this.bufferAhead() > 1) {
                this.offlineSoft = true;
                showToast(this.ctx.overlayEl, this.ctx.i18n.reconnectOffline, 3000);
                return;
            }
            this.lose('offline');
        } else this.setOffline();
    };

    private bufferAhead(): number {
        const v = this.ctx.videoEl;
        const b = v.buffered;
        for (let i = 0; i < b.length; i++) if (b.start(i) <= v.currentTime + 0.1 && b.end(i) > v.currentTime) return b.end(i) - v.currentTime;
        return 0;
    }

    private readonly onOnline = (): void => {
        this.offlineSoft = false;
        if (!this.active) return;
        // Akış kendiliğinden toparlanabilir — kısa bekleyip yine de yeniden yükle.
        this.clearTimer();
        this.show('trying');
        this.verifyTimer = setTimeout(() => {
            this.verifyTimer = null;
            if (this.active) this.tryNow();
        }, 1200);
    };

    private emit(state: 'lost' | 'retry' | 'offline' | 'restored' | 'failed', extra: Record<string, unknown> = {}): void {
        this.ctx.hostEl.dispatchEvent(new CustomEvent('hp:reconnect', { detail: { state, attempt: this.attempt, ...extra } }));
    }

    private lose(reason: 'error' | 'offline' | 'stall'): void {
        this.offlineSoft = false;
        this.attempt = 0;
        this.lostAt = Date.now();
        this.wasPlaying = this.playing || !this.ctx.videoEl.paused || reason !== 'error';
        this.clearStall();
        this.emit('lost', { reason });
        if (navigator.onLine === false) this.setOffline();
        else this.schedule();
    }

    private setOffline(): void {
        this.clearTimer();
        this.show('offline');
        this.emit('offline');
    }

    private delay(): number {
        const first = Math.max(0.5, this.options.initialDelay ?? 2);
        const max = Math.max(first, this.options.maxDelay ?? 30);
        const d = Math.min(max, first * 2 ** Math.max(0, this.attempt - 1));
        return d * (0.85 + Math.random() * 0.3);
    }

    private schedule(): void {
        this.clearTimer();
        if (navigator.onLine === false) return this.setOffline();
        if (this.attempt >= Math.max(1, this.options.maxAttempts ?? 20)) return this.fail();
        const d = this.delay();
        this.dueAt = Date.now() + d * 1000;
        this.show('waiting');
        this.emit('retry', { delay: Math.round(d * 1000) });
        this.timer = setTimeout(() => this.tryNow(), d * 1000);
        this.tick = setInterval(() => this.renderText(), 250);
    }

    private tryNow(): void {
        if (!this.active) return;
        this.clearTimer();
        if (navigator.onLine === false) return this.setOffline();
        this.attempt++;
        this.show('trying');
        const v = this.ctx.videoEl;
        const resume = this.ctx.isLive() || this.wasLiveHint ? 0 : this.resumeAt;
        void Promise.resolve(this.ctx.reload(resume))
            .then(() => {
                if (this.wasPlaying && this.active) void v.play().catch(() => {});
            })
            .catch(() => {});
        // Yanıt yoksa sonraki deneme
        this.timer = setTimeout(() => this.active && this.state === 'trying' && this.schedule(), 10000);
    }

    private restore(): void {
        const downtime = Date.now() - this.lostAt;
        this.clearTimer();
        this.state = 'idle';
        this.el.removeAttribute('data-visible');
        const live = this.ctx.isLive() || this.wasLiveHint;
        showToast(this.ctx.overlayEl, live ? this.ctx.i18n.reconnectRestoredLive : this.ctx.i18n.reconnectRestored, 2200);
        this.emit('restored', { downtime });
        this.attempt = 0;
    }

    private fail(): void {
        this.clearTimer();
        this.state = 'idle';
        this.el.removeAttribute('data-visible');
        this.gaveUp = true;
        this.emit('failed');
        this.ctx.showError();
    }

    private show(state: Exclude<State, 'idle'>): void {
        this.state = state;
        this.el.dataset.state = state;
        this.el.setAttribute('data-visible', '');
        this.renderText();
    }

    private renderText(): void {
        const t = this.ctx.i18n;
        const s = this.state;
        const live = this.ctx.isLive() || this.wasLiveHint;
        this.titleEl.textContent = s === 'offline' ? t.reconnectOffline : live ? t.reconnectLiveTitle : t.reconnectTitle;
        const secs = Math.max(1, Math.ceil((this.dueAt - Date.now()) / 1000));
        if (s === 'offline') this.textEl.textContent = live ? t.reconnectOfflineLive : t.reconnectOfflineText;
        else if (s === 'trying') this.textEl.textContent = live ? t.reconnectTryingLive : t.reconnectTrying;
        else this.textEl.textContent = live ? t.reconnectWaitLive(secs) : t.reconnectWait(secs);
        this.nowBtn.textContent = t.reconnectNow;
        this.nowBtn.hidden = s === 'trying' || s === 'offline';
    }

    refreshLabels(): void {
        if (this.active) this.renderText();
    }

    private clearTimer(): void {
        if (this.timer) clearTimeout(this.timer);
        if (this.tick) clearInterval(this.tick);
        if (this.verifyTimer) clearTimeout(this.verifyTimer);
        this.timer = this.tick = this.verifyTimer = null;
    }

    /** Kaynak değişti — eski durumu bırak. */
    reset(): void {
        this.clearTimer();
        this.clearStall();
        this.state = 'idle';
        this.gaveUp = false;
        this.offlineSoft = false;
        this.wasLiveHint = false;
        this.resumeAt = 0;
        this.el.removeAttribute('data-visible');
    }

    destroy(): void {
        this.reset();
        const v = this.ctx.videoEl;
        v.removeEventListener('playing', this.onPlaying);
        v.removeEventListener('pause', this.onPause);
        v.removeEventListener('waiting', this.onWaiting);
        v.removeEventListener('timeupdate', this.onProgress);
        v.removeEventListener('canplay', this.onCanPlay);
        removeEventListener('offline', this.onOffline);
        removeEventListener('online', this.onOnline);
        this.el.remove();
    }
}
