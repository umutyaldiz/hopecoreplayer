import type { HopeReviewItem, HopeReviewPayload, HopeReviewResult, HopeReviewer, ReviewOptions } from '../../types';
import type { HopeLocaleStrings } from '../../i18n/types';
import { createIcon } from '../../icons/Icon';
import { formatTime } from '../../utils/format-time';
import { adoptStyle } from '../../utils/plugin-style';
import { storageGet, storageRemove, storageSet } from '../../utils/storage';
import { replayAnim } from '../../utils/anim';
import css from './review.css?inline';

export interface ReviewContext {
    hostEl: HTMLElement;
    videoEl: HTMLVideoElement;
    overlayEl: HTMLElement;
    i18n: HopeLocaleStrings;
    addButton(label: string, icon: string, onClick: () => void): { btn: HTMLButtonElement; icon: HTMLElement };
    isLive(): boolean;
    playerId(): string | undefined;
    locale(): string;
    quality(): { label: string | null; height: number | null };
    captions(): string | null;
    isFullscreen(): boolean;
    /** Bir karenin süresi (sn) — `frameRate` ya da ölçülen. */
    frameDuration(): number;
    version: string;
}

const REVIEW_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 5h16v11H9l-5 4z"/><path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M8 9h8M8 12.5h5"/></svg>';
const PIN_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2" fill="currentColor"/></svg>';
const LOCK_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>';
const CHECK_ICON =
    '<svg viewBox="0 0 48 48" aria-hidden="true"><circle class="hp-review-ok-ring" cx="24" cy="24" r="20" fill="none" stroke="currentColor" stroke-width="3"/><path class="hp-review-ok-tick" d="M15 24.5l6 6 12-13" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const MAX_LOCAL = 50;

/** https, aynı site ya da localhost değilse null (düz http'ye görüş gönderilmez). */
export function safeEndpoint(raw: string): URL | null {
    try {
        const u = new URL(raw, location.href);
        if (u.protocol === 'https:' || u.origin === location.origin || LOCAL_HOSTS.includes(u.hostname)) return u;
    } catch {
        /* geçersiz adres */
    }
    return null;
}

/** Kontrol karakterlerini atar, art arda boş satırları kısaltır. */
export function cleanText(s: string): string {
    return s
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** 3725.25 → "01:02:05.250". */
export function timecode(t: number): string {
    const ms = Math.round(Math.max(0, t) * 1000);
    const p = (n: number, w = 2): string => String(n).padStart(w, '0');
    return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
}

/** Adresten sorgu ve hash'i atar (imzalı adreslerdeki anahtar dışarı gitmesin). */
function plainUrl(src: string): string {
    if (!src) return '';
    if (/^(blob|data):/i.test(src)) return src.slice(0, src.indexOf(':') + 1);
    try {
        const u = new URL(src, location.href);
        return u.origin + u.pathname;
    } catch {
        return src.split(/[?#]/)[0] ?? '';
    }
}

function uuid(): string {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6]! & 0x0f) | 0x40;
    b[8] = (b[8]! & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

class ReviewError extends Error {
    constructor(
        message: string,
        readonly status = 0,
        readonly retryable = true
    ) {
        super(message);
    }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
}

function svg(markup: string, cls: string): HTMLSpanElement {
    const s = el('span', cls);
    s.innerHTML = markup;
    return s;
}

type View = 'form' | 'sent' | 'history';

/**
 * İnceleme modu: izleyici o an için görüşünü yazar (konu, puan, karede nokta, kare görüntüsü);
 * videonun o anki bilgileriyle birlikte sitenin kendi API'sine gönderilir. Sayaç ve "Gönderdiklerin" listesi.
 */
export class Review {
    private readonly button: HTMLButtonElement | null = null;
    private readonly badge: HTMLSpanElement | null = null;
    private readonly endpoint: URL | null;
    private panel: HTMLElement | null = null;
    private scrim: HTMLElement | null = null;
    private pinLayer: HTMLElement | null = null;
    private pinMark: HTMLElement | null = null;
    private resizeObs: ResizeObserver | null = null;
    private abort: AbortController | null = null;
    private wasPlaying = false;
    private view: View = 'form';
    private count = 0;
    private items: HopeReviewItem[] = [];
    private destroyed = false;

    // Açık panelin durumu
    private time = 0;
    private point: { x: number; y: number } | null = null;
    private frame: HTMLCanvasElement | null = null;
    private frameUrl: string | null = null;
    private attachFrame = false;
    private anonymous = false;
    private category: string | null = null;
    private rating: number | null = null;
    private pendingId: string | null = null;
    private busy = false;
    // An seçici (önizleme, zaman, kaydırıcı)
    private momentChip: HTMLElement | null = null;
    private momentLabel: HTMLElement | null = null;
    private momentRange: HTMLInputElement | null = null;
    private shotImg: HTMLImageElement | null = null;
    private shotPin: HTMLElement | null = null;
    private seeking = false;
    private nextSeek: number | null = null;

    constructor(
        private readonly ctx: ReviewContext,
        private options: ReviewOptions
    ) {
        adoptStyle(ctx.overlayEl, 'review', css);
        this.endpoint = options.endpoint ? safeEndpoint(options.endpoint) : null;
        if (options.endpoint && !this.endpoint && !options.submit) {
            console.warn('[hopecoreplayer] review.endpoint must be https or same-origin — reviews are disabled.');
            return;
        }
        if (!options.endpoint && !options.submit) console.warn('[hopecoreplayer] review needs `endpoint` or `submit`.');
        if (options.button !== false) {
            const { btn } = ctx.addButton(ctx.i18n.review, REVIEW_ICON, () => (this.panel ? this.close() : this.open()));
            btn.setAttribute('part', 'review-button');
            btn.setAttribute('aria-haspopup', 'dialog');
            btn.setAttribute('aria-expanded', 'false');
            const badge = el('span', 'hp-review-badge');
            badge.setAttribute('aria-hidden', 'true');
            badge.hidden = true;
            btn.appendChild(badge);
            this.button = btn;
            this.badge = badge;
        }
        this.loadLocal();
        void this.loadRemote();
    }

    get enabled(): boolean {
        return !!(this.options.submit || this.endpoint);
    }

    setOptions(o: ReviewOptions): void {
        this.options = o;
    }

    getCount(): number {
        return this.count;
    }

    refreshLabels(): void {
        this.button?.setAttribute('aria-label', this.ctx.i18n.review);
        if (this.panel) this.render();
    }

    destroy(): void {
        this.destroyed = true;
        this.close(false);
        this.button?.remove();
    }

    // ── Kimlikler ve kayıt ──────────────────────────────────────────
    private get i18n(): HopeLocaleStrings {
        return this.ctx.i18n;
    }

    private videoId(): string {
        return this.options.videoId || this.ctx.playerId() || plainUrl(this.ctx.videoEl.currentSrc) || 'video';
    }

    private reviewer(): HopeReviewer | null {
        const r = this.options.reviewer;
        const v = typeof r === 'function' ? r() : r;
        return v && (v.id || v.name || v.email) ? v : null;
    }

    private storeKey(): string {
        return `hp-review:${this.videoId()}:${this.reviewer()?.id ?? 'me'}`;
    }

    private draftKey(): string {
        return `hp-review-draft:${this.videoId()}`;
    }

    private loadLocal(): void {
        try {
            const list = JSON.parse(storageGet(this.storeKey()) ?? '[]') as HopeReviewItem[];
            this.items = Array.isArray(list) ? list.filter((i) => i && typeof i.id === 'string').slice(0, MAX_LOCAL) : [];
        } catch {
            this.items = [];
        }
        this.setCount(this.items.length);
    }

    private saveLocal(): void {
        storageSet(this.storeKey(), JSON.stringify(this.items.slice(0, MAX_LOCAL)));
    }

    private async loadRemote(): Promise<void> {
        const h = this.options.history;
        if (!h) return;
        try {
            const query = { videoId: this.videoId(), reviewer: this.reviewer() };
            let data: unknown;
            if (typeof h === 'function') data = await h(query);
            else {
                const u = safeEndpoint(h);
                if (!u) return;
                u.searchParams.set('videoId', query.videoId);
                if (query.reviewer?.id) u.searchParams.set('reviewerId', query.reviewer.id);
                const res = await fetch(u, { headers: { Accept: 'application/json', ...(await this.headers()) }, credentials: this.options.credentials ?? 'same-origin' });
                if (!res.ok) return;
                data = await res.json();
            }
            if (this.destroyed) return;
            const items = Array.isArray(data) ? data : (data as { items?: HopeReviewItem[] })?.items;
            const count = Array.isArray(data) ? data.length : (data as { count?: number })?.count;
            if (Array.isArray(items)) this.items = items.filter((i) => i && typeof i.id === 'string').slice(0, MAX_LOCAL);
            this.setCount(typeof count === 'number' && count >= 0 ? Math.floor(count) : this.items.length);
            if (this.panel) this.render();
        } catch {
            /* sunucu yanıt vermedi — yerel sayaç kalır */
        }
    }

    private setCount(n: number, bump = false): void {
        this.count = n;
        if (!this.badge) return;
        this.badge.textContent = n > 99 ? '99+' : String(n);
        this.badge.hidden = n === 0;
        if (bump) replayAnim(this.badge);
    }

    private async headers(): Promise<Record<string, string>> {
        const h = this.options.headers;
        return (typeof h === 'function' ? await h() : h) ?? {};
    }

    private emit(state: 'open' | 'close' | 'sent' | 'error', extra: Record<string, unknown> = {}): void {
        this.ctx.hostEl.dispatchEvent(new CustomEvent('hp:review', { detail: { state, time: this.time, ...extra } }));
    }

    // ── Panel ───────────────────────────────────────────────────────
    open(): void {
        if (this.panel || !this.enabled || this.destroyed) return;
        const v = this.ctx.videoEl;
        this.time = v.currentTime || 0;
        this.view = 'form';
        this.point = null;
        this.attachFrame = false;
        this.frameUrl = null;
        this.frame = this.options.snapshot === false ? null : this.captureFrame();
        this.rating = null;
        this.pendingId = null;
        const cats = this.categories();
        this.category = cats[0]?.id ?? null;
        this.wasPlaying = false;
        if (this.options.pauseOnOpen !== false && !v.paused) {
            this.wasPlaying = true;
            v.pause();
        }
        const panel = el('div', 'hp-review');
        panel.setAttribute('part', 'review');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'false');
        for (const ev of ['pointerdown', 'pointerup', 'click', 'dblclick', 'wheel', 'touchstart'] as const) panel.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
        panel.addEventListener('keydown', this.onKey);
        this.panel = panel;
        // Küçük player'da alttan açılan sayfa (sheet) — arkası karartılır, dokununca kapanır.
        const scrim = el('div', 'hp-review-scrim');
        scrim.addEventListener('click', (e) => {
            e.stopPropagation();
            this.close();
        });
        scrim.addEventListener('pointerdown', (e) => e.stopPropagation());
        this.scrim = scrim;
        this.ctx.overlayEl.append(scrim, panel);
        this.resizeObs = new ResizeObserver(() => this.layout());
        this.resizeObs.observe(this.ctx.overlayEl);
        this.layout();
        this.render();
        this.button?.setAttribute('aria-expanded', 'true');
        this.emit('open');
    }

    close(resume = true): void {
        if (!this.panel) return;
        this.abort?.abort();
        this.abort = null;
        this.busy = false;
        this.stopPin();
        this.pinMark?.remove();
        this.pinMark = null;
        this.resizeObs?.disconnect();
        this.resizeObs = null;
        this.panel.remove();
        this.panel = null;
        this.scrim?.remove();
        this.scrim = null;
        this.frame = null;
        this.frameUrl = null;
        this.button?.setAttribute('aria-expanded', 'false');
        if (resume && this.wasPlaying) void this.ctx.videoEl.play().catch(() => {});
        this.wasPlaying = false;
        if (resume) this.button?.focus({ preventScroll: true });
        this.emit('close');
    }

    private layout(): void {
        const o = this.ctx.overlayEl;
        const sheet = o.clientHeight < 300;
        this.panel?.toggleAttribute('data-compact', !sheet && (o.clientWidth < 720 || o.clientHeight < 400));
        this.panel?.toggleAttribute('data-sheet', sheet);
        this.scrim?.toggleAttribute('data-on', sheet);
        this.placePin();
    }

    private categories(): { id: string; label: string }[] {
        const c = this.options.categories;
        if (c === false) return [];
        if (!c?.length) {
            const t = this.i18n;
            return [
                { id: 'general', label: t.reviewCatGeneral },
                { id: 'issue', label: t.reviewCatIssue },
                { id: 'idea', label: t.reviewCatIdea },
                { id: 'question', label: t.reviewCatQuestion },
            ];
        }
        return c.map((x) => (typeof x === 'string' ? { id: x, label: x } : x)).filter((x) => x && x.id);
    }

    private get min(): number {
        return Math.max(1, this.options.minLength ?? 3);
    }

    private get max(): number {
        return Math.max(this.min, this.options.maxLength ?? 2000);
    }

    private render(): void {
        const panel = this.panel;
        if (!panel) return;
        const focusText = this.view === 'form';
        const draft = panel.querySelector<HTMLTextAreaElement>('textarea')?.value;
        panel.replaceChildren();
        panel.dataset.view = this.view;
        panel.setAttribute('aria-label', this.i18n.reviewTitle);
        panel.append(this.renderHead());
        if (this.view === 'sent') panel.append(this.renderSent());
        else if (this.view === 'history') panel.append(this.renderHistory());
        else panel.append(...this.renderForm(draft));
        if (focusText) panel.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true });
        else panel.querySelector<HTMLButtonElement>('[data-autofocus]')?.focus({ preventScroll: true });
    }

    private renderHead(): HTMLElement {
        const t = this.i18n;
        const head = el('div', 'hp-review-head');
        const title = el('span', 'hp-review-title', this.view === 'history' ? t.reviewHistory : t.reviewTitle);
        const moment = el('button', 'hp-review-moment', this.ctx.isLive() ? '● LIVE' : t.reviewMoment(formatTime(this.time)));
        this.momentChip = moment;
        moment.type = 'button';
        moment.title = timecode(this.time);
        moment.addEventListener('click', () => {
            if (!this.ctx.isLive()) this.ctx.videoEl.currentTime = this.time;
        });
        const close = el('button', 'hp-review-close');
        close.type = 'button';
        close.setAttribute('aria-label', t.reviewClose);
        close.appendChild(createIcon('close'));
        close.addEventListener('click', () => this.close());
        head.append(title, moment, close);
        return head;
    }

    /** Kare önizlemesi (dokununca işaret), ±1 kare / ±1 sn ve kaydırıcıyla an seçimi. */
    private renderMoment(): HTMLElement {
        const t = this.i18n;
        const box = el('div', 'hp-review-frame');
        this.shotImg = this.shotPin = null;
        this.momentLabel = this.momentRange = null;
        const pinOn = this.options.pin !== false;
        if (this.frame) {
            const shot = el('div', 'hp-review-shot');
            shot.setAttribute('part', 'review-shot');
            const img = el('img');
            img.alt = t.reviewInfoFrame;
            img.draggable = false;
            img.src = this.frameDataUrl() ?? '';
            shot.append(img);
            if (pinOn) {
                shot.setAttribute('data-pinnable', '');
                shot.title = t.reviewPinHint;
                const dot = svg(PIN_ICON, 'hp-review-shot-pin');
                shot.append(dot);
                this.shotPin = dot;
                shot.addEventListener('click', (e) => {
                    const r = img.getBoundingClientRect();
                    const x = (e.clientX - r.left) / r.width;
                    const y = (e.clientY - r.top) / r.height;
                    if (x < 0 || x > 1 || y < 0 || y > 1) return;
                    const first = !this.point;
                    this.point = { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
                    this.placePin();
                    if (first) this.refreshAfterPin();
                    else this.paintShotPin();
                });
            }
            this.shotImg = img;
            box.append(shot);
        }
        const v = this.ctx.videoEl;
        if (!this.ctx.isLive() && Number.isFinite(v.duration) && v.duration > 0) {
            const row = el('div', 'hp-review-steps');
            const step = (label: string, text: string, delta: () => number): HTMLButtonElement => {
                const b = el('button', 'hp-review-step', text);
                b.type = 'button';
                b.setAttribute('aria-label', label);
                b.title = label;
                b.addEventListener('click', () => this.seekMoment(this.time + delta()));
                return b;
            };
            const fd = (): number => this.ctx.frameDuration();
            const label = el('span', 'hp-review-time');
            label.setAttribute('aria-live', 'polite');
            row.append(step(t.reviewSecBack, '−1s', () => -1), step(t.reviewFrameBack, '‹', () => -fd()), label, step(t.reviewFrameNext, '›', fd), step(t.reviewSecNext, '+1s', () => 1));
            const range = el('input', 'hp-review-range');
            range.type = 'range';
            range.min = '0';
            range.max = String(v.duration);
            range.step = 'any';
            range.setAttribute('aria-label', t.reviewMomentPick);
            range.addEventListener('input', () => this.seekMoment(Number(range.value), false));
            this.momentLabel = label;
            this.momentRange = range;
            box.append(row, range);
        }
        const tools = el('div', 'hp-review-tools');
        if (this.frame) {
            const lab = el('label', 'hp-review-tool hp-review-check');
            const cb = el('input');
            cb.type = 'checkbox';
            cb.checked = this.attachFrame;
            cb.addEventListener('change', () => {
                this.attachFrame = cb.checked;
                this.refreshDetails();
            });
            lab.append(cb, document.createTextNode(t.reviewSnapshot));
            tools.append(lab);
        }
        if (pinOn && (this.point || !this.frame)) {
            // Önizleme yoksa video üstünde işaretlenir; varsa düğme yalnızca işareti kaldırır.
            const pin = el('button', 'hp-review-tool');
            pin.type = 'button';
            pin.append(svg(PIN_ICON, 'hp-review-ico'), document.createTextNode(this.point ? t.reviewPinRemove : t.reviewPin));
            pin.toggleAttribute('data-on', !!this.point);
            pin.addEventListener('click', () => {
                if (this.point) {
                    this.point = null;
                    this.placePin();
                    this.refreshAfterPin();
                } else this.startPin();
            });
            tools.append(pin);
        } else if (pinOn && this.frame) tools.append(el('span', 'hp-review-tip', t.reviewPinShot));
        if (tools.childElementCount) box.append(tools);
        this.updateMoment();
        this.paintShotPin();
        return box;
    }

    /** İşaret eklendi / kaldırıldı — an bölümü ve bilgi listesi yenilenir, metin korunur. */
    private refreshAfterPin(): void {
        this.panel?.querySelector('.hp-review-frame')?.replaceWith(this.renderMoment());
        this.refreshDetails();
    }

    private refreshDetails(): void {
        this.panel?.querySelector('.hp-review-details')?.replaceWith(this.renderDetails());
    }

    private paintShotPin(): void {
        if (!this.shotPin) return;
        this.shotPin.hidden = !this.point;
        if (this.point) {
            this.shotPin.style.left = `${this.point.x * 100}%`;
            this.shotPin.style.top = `${this.point.y * 100}%`;
        }
    }

    private updateMoment(): void {
        const t = this.time;
        if (this.momentChip && !this.ctx.isLive()) {
            this.momentChip.textContent = this.i18n.reviewMoment(formatTime(t));
            this.momentChip.title = timecode(t);
        }
        if (this.momentLabel) this.momentLabel.textContent = `${formatTime(t)}.${String(Math.floor((t % 1) * 100)).padStart(2, '0')}`;
        const r = this.momentRange;
        if (r && (r.getRootNode() as ShadowRoot | Document).activeElement !== r) r.value = String(t);
    }

    /** Panel açıkken anı değiştir: video o kareye gider, önizleme yenilenir (art arda istekler birleştirilir). */
    private seekMoment(target: number, syncRange = true): void {
        const v = this.ctx.videoEl;
        const end = Number.isFinite(v.duration) ? Math.max(0, v.duration - 0.001) : target;
        const t = Math.round(Math.min(end, Math.max(0, target)) * 1000) / 1000;
        this.time = t;
        if (syncRange && this.momentRange) this.momentRange.value = String(t);
        this.updateMoment();
        if (this.seeking) {
            this.nextSeek = t;
            return;
        }
        this.seeking = true;
        const done = (): void => {
            this.seeking = false;
            if (!this.panel) return;
            const n = this.nextSeek;
            this.nextSeek = null;
            if (n !== null && Math.abs(n - v.currentTime) > 0.0005) return this.seekMoment(n, false);
            if (this.options.snapshot !== false) {
                this.frame = this.captureFrame() ?? this.frame;
                this.frameUrl = null;
                if (this.shotImg) this.shotImg.src = this.frameDataUrl() ?? '';
            }
        };
        v.addEventListener('seeked', done, { once: true });
        v.currentTime = t;
    }

    private countLine(): HTMLElement {
        const b = el('button', 'hp-review-count', this.i18n.reviewCount(this.count));
        b.type = 'button';
        b.setAttribute('part', 'review-count');
        if (this.count > 0 || this.items.length) {
            b.setAttribute('data-link', '');
            b.addEventListener('click', () => {
                this.view = this.view === 'history' ? 'form' : 'history';
                this.render();
            });
        } else b.disabled = true;
        return b;
    }

    private renderForm(draft?: string): HTMLElement[] {
        const t = this.i18n;
        const form = el('div', 'hp-review-body');
        form.append(this.countLine(), this.renderMoment());

        const cats = this.categories();
        if (cats.length) {
            const group = el('div', 'hp-review-cats');
            group.setAttribute('role', 'radiogroup');
            group.setAttribute('aria-label', t.reviewCategory);
            for (const c of cats) {
                const b = el('button', 'hp-review-cat', c.label);
                b.type = 'button';
                b.setAttribute('role', 'radio');
                b.setAttribute('aria-checked', String(c.id === this.category));
                b.addEventListener('click', () => {
                    this.category = c.id;
                    for (const x of group.children) x.setAttribute('aria-checked', String(x === b));
                });
                group.appendChild(b);
            }
            form.append(group);
        }

        if (this.options.rating) {
            const stars = el('div', 'hp-review-stars');
            stars.setAttribute('role', 'radiogroup');
            stars.setAttribute('aria-label', t.reviewRating);
            for (let n = 1; n <= 5; n++) {
                const s = el('button', 'hp-review-star', '★');
                s.type = 'button';
                s.setAttribute('role', 'radio');
                s.setAttribute('aria-label', t.reviewStars(n));
                const paint = (): void => {
                    [...stars.children].forEach((x, i) => {
                        x.toggleAttribute('data-on', this.rating !== null && i < this.rating);
                        x.setAttribute('aria-checked', String(this.rating === i + 1));
                    });
                };
                s.addEventListener('click', () => {
                    this.rating = this.rating === n ? null : n;
                    paint();
                });
                stars.appendChild(s);
                if (n === 5) paint();
            }
            form.append(stars);
        }

        const box = el('div', 'hp-review-text');
        const ta = el('textarea');
        ta.setAttribute('part', 'review-text');
        ta.rows = 3;
        ta.maxLength = this.max;
        ta.placeholder = t.reviewPlaceholder;
        ta.setAttribute('aria-label', t.reviewPlaceholder);
        ta.value = draft ?? storageGet(this.draftKey(), true) ?? '';
        const counter = el('span', 'hp-review-counter');
        counter.setAttribute('aria-hidden', 'true');
        const sync = (): void => {
            const n = cleanText(ta.value).length;
            counter.textContent = `${ta.value.length} / ${this.max}`;
            counter.toggleAttribute('data-near', ta.value.length > this.max * 0.9);
            sendBtn.disabled = this.busy || n < this.min;
            sendBtn.title = n < this.min ? t.reviewTooShort(this.min) : '';
        };
        ta.addEventListener('input', () => {
            sync();
            storageSet(this.draftKey(), ta.value, true);
        });
        box.append(ta, counter);
        form.append(box);

        const who = this.reviewer();
        if (who || this.options.allowAnonymous) {
            const row = el('div', 'hp-review-who');
            const name = who?.name || who?.email;
            row.append(el('span', '', this.anonymous || !name ? t.reviewAnon : t.reviewAs(name)));
            if (this.options.allowAnonymous && name) {
                const lab = el('label', 'hp-review-check');
                const cb = el('input');
                cb.type = 'checkbox';
                cb.checked = this.anonymous;
                cb.addEventListener('change', () => {
                    this.anonymous = cb.checked;
                    this.render();
                });
                lab.append(cb, document.createTextNode(t.reviewAnonymous));
                row.append(lab);
            }
            form.append(row);
        }

        form.append(this.renderDetails());

        const status = el('p', 'hp-review-status');
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');

        const foot = el('div', 'hp-review-foot hp-review-bar');
        const hint = el('span', 'hp-review-hint', t.reviewShortcut);
        const sendBtn = el('button', 'hp-review-send', this.busy ? t.reviewSending : this.pendingId ? t.reviewRetry : t.reviewSend);
        sendBtn.type = 'button';
        sendBtn.setAttribute('part', 'review-send');
        sendBtn.toggleAttribute('data-busy', this.busy);
        sendBtn.addEventListener('click', () => void this.send(ta, sendBtn, status));
        foot.append(status, hint, sendBtn);
        sync();
        return [form, foot];
    }

    private renderDetails(): HTMLElement {
        const t = this.i18n;
        const c = this.options.collect ?? {};
        const d = el('details', 'hp-review-details');
        const sum = el('summary');
        sum.append(svg(LOCK_ICON, 'hp-review-ico'), document.createTextNode(t.reviewDetails));
        const ul = el('ul');
        const rows = [t.reviewInfoVideo];
        if (c.playback !== false) rows.push(t.reviewInfoPlayback);
        if (c.device !== false) rows.push(t.reviewInfoDevice);
        if (c.page !== false) rows.push(t.reviewInfoPage);
        if (this.point) rows.push(t.reviewInfoPin);
        if (this.attachFrame && this.frame) rows.push(t.reviewInfoFrame);
        for (const r of rows) ul.append(el('li', '', r));
        const host = this.endpoint?.host ?? location.host;
        const enc = (this.endpoint ?? location).protocol === 'https:';
        d.append(sum, ul, el('p', 'hp-review-secure', t.reviewSecure(host, enc)));
        return d;
    }

    private renderSent(): HTMLElement {
        const t = this.i18n;
        const body = el('div', 'hp-review-body hp-review-done');
        body.append(svg(CHECK_ICON, 'hp-review-ok'), el('strong', 'hp-review-done-title', t.reviewSent), el('p', '', t.reviewSentText), this.countLine());
        const row = el('div', 'hp-review-foot');
        const again = el('button', 'hp-review-tool', t.reviewNew);
        again.type = 'button';
        again.addEventListener('click', () => {
            this.time = this.ctx.videoEl.currentTime || this.time;
            this.point = null;
            this.attachFrame = false;
            this.frame = this.options.snapshot === false ? null : this.captureFrame();
            this.frameUrl = null;
            this.rating = null;
            this.view = 'form';
            this.placePin();
            this.render();
        });
        const back = el('button', 'hp-review-send', t.reviewBack);
        back.type = 'button';
        back.setAttribute('data-autofocus', '');
        back.addEventListener('click', () => this.close());
        row.append(again, back);
        body.append(row);
        return body;
    }

    private renderHistory(): HTMLElement {
        const t = this.i18n;
        const body = el('div', 'hp-review-body');
        body.append(this.countLine());
        const ul = el('ul', 'hp-review-list');
        if (!this.items.length) ul.append(el('li', 'hp-review-empty', t.reviewEmpty));
        const cats = new Map(this.categories().map((c) => [c.id, c.label]));
        for (const it of this.items) {
            const li = el('li');
            const b = el('button', 'hp-review-item');
            b.type = 'button';
            b.append(el('span', 'hp-review-item-time', formatTime(it.time)));
            if (it.category) b.append(el('span', 'hp-review-item-cat', cats.get(it.category) ?? it.category));
            if (it.status) b.append(el('span', 'hp-review-item-status', it.status));
            if (it.excerpt) b.append(el('span', 'hp-review-item-text', it.excerpt));
            b.addEventListener('click', () => {
                if (!this.ctx.isLive() && Number.isFinite(it.time)) this.ctx.videoEl.currentTime = it.time;
            });
            li.append(b);
            ul.append(li);
        }
        const back = el('button', 'hp-review-tool', t.reviewNew);
        back.type = 'button';
        back.setAttribute('data-autofocus', '');
        back.addEventListener('click', () => {
            this.view = 'form';
            this.render();
        });
        body.append(ul, back);
        return body;
    }

    // ── Kare ve işaret ──────────────────────────────────────────────
    private captureFrame(): HTMLCanvasElement | null {
        const v = this.ctx.videoEl;
        try {
            if (v.mediaKeys || !v.videoWidth || v.readyState < 2) return null;
            const scale = Math.min(1, 1280 / v.videoWidth);
            const c = document.createElement('canvas');
            c.width = Math.round(v.videoWidth * scale);
            c.height = Math.round(v.videoHeight * scale);
            const g = c.getContext('2d');
            if (!g) return null;
            g.drawImage(v, 0, 0, c.width, c.height);
            g.getImageData(0, 0, 1, 1); // CORS'suz kaynakta hata verir
            return c;
        } catch {
            return null;
        }
    }

    private frameDataUrl(): string | null {
        if (!this.frame) return null;
        try {
            this.frameUrl ??= this.frame.toDataURL('image/jpeg', 0.82);
        } catch {
            this.frame = null;
        }
        return this.frameUrl;
    }

    /** Videonun görüntü alanı (object-fit: contain siyah bantları hariç), overlay'e göre. */
    private contentRect(): { x: number; y: number; w: number; h: number } {
        const v = this.ctx.videoEl;
        const vr = v.getBoundingClientRect();
        const or = this.ctx.overlayEl.getBoundingClientRect();
        let w = vr.width;
        let h = vr.height;
        if (v.videoWidth && v.videoHeight) {
            const s = Math.min(vr.width / v.videoWidth, vr.height / v.videoHeight);
            w = v.videoWidth * s;
            h = v.videoHeight * s;
        }
        return { x: vr.left - or.left + (vr.width - w) / 2, y: vr.top - or.top + (vr.height - h) / 2, w, h };
    }

    private startPin(): void {
        if (!this.panel || this.pinLayer) return;
        const layer = el('div', 'hp-review-pinlayer');
        layer.setAttribute('part', 'review-pin-layer');
        layer.append(el('span', 'hp-review-pinhint', this.i18n.reviewPinHint));
        layer.tabIndex = -1;
        layer.addEventListener('keydown', this.onKey);
        for (const ev of ['pointerdown', 'dblclick'] as const) layer.addEventListener(ev, (e) => e.stopPropagation());
        layer.addEventListener('click', (e) => {
            e.stopPropagation();
            const r = this.contentRect();
            const or = this.ctx.overlayEl.getBoundingClientRect();
            const x = (e.clientX - or.left - r.x) / r.w;
            const y = (e.clientY - or.top - r.y) / r.h;
            if (x < 0 || x > 1 || y < 0 || y > 1) return;
            this.point = { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
            this.stopPin();
            this.placePin();
            this.render();
        });
        this.ctx.overlayEl.appendChild(layer);
        this.pinLayer = layer;
        this.panel.setAttribute('data-hidden', '');
        layer.focus({ preventScroll: true });
    }

    private stopPin(): void {
        if (!this.pinLayer) return;
        this.pinLayer.remove();
        this.pinLayer = null;
        this.panel?.removeAttribute('data-hidden');
    }

    private placePin(): void {
        if (!this.point || !this.panel) {
            this.pinMark?.remove();
            this.pinMark = null;
            return;
        }
        if (!this.pinMark) {
            this.pinMark = svg(PIN_ICON, 'hp-review-pin');
            this.pinMark.setAttribute('part', 'review-pin');
            this.ctx.overlayEl.appendChild(this.pinMark);
        }
        const r = this.contentRect();
        this.pinMark.style.left = `${r.x + this.point.x * r.w}px`;
        this.pinMark.style.top = `${r.y + this.point.y * r.h}px`;
    }

    // ── Klavye ──────────────────────────────────────────────────────
    private readonly onKey = (e: KeyboardEvent): void => {
        e.stopPropagation();
        if (e.key === 'Escape') {
            e.preventDefault();
            if (this.pinLayer) {
                this.stopPin();
                this.panel?.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true });
            } else this.close();
            return;
        }
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            this.panel?.querySelector<HTMLButtonElement>('.hp-review-send:not(:disabled)')?.click();
            return;
        }
        if (e.key === 'Tab' && this.panel && !this.pinLayer) this.trapFocus(e);
    };

    private trapFocus(e: KeyboardEvent): void {
        const list = [...this.panel!.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, input, summary')].filter((x) => x.offsetParent !== null);
        if (!list.length) return;
        const root = this.panel!.getRootNode() as ShadowRoot | Document;
        const active = root.activeElement;
        const first = list[0]!;
        const last = list[list.length - 1]!;
        if (e.shiftKey && active === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus();
        }
    }

    // ── Gönderim ────────────────────────────────────────────────────
    private buildPayload(text: string): HopeReviewPayload {
        const v = this.ctx.videoEl;
        const c = this.options.collect ?? {};
        const live = this.ctx.isLive();
        const who = this.anonymous ? null : this.reviewer();
        const q = this.ctx.quality();
        const host = this.ctx.overlayEl.getBoundingClientRect();
        const meta = this.options.metadata;
        const frame = this.attachFrame ? this.frameDataUrl() : null;
        let tz: string | null = null;
        try {
            tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
        } catch {
            /* eski tarayıcı */
        }
        return {
            schema: 'hopecoreplayer.review/1',
            id: (this.pendingId ??= uuid()),
            createdAt: new Date().toISOString(),
            video: {
                id: this.videoId(),
                src: plainUrl(v.currentSrc),
                title: this.options.title ?? (document.title || null),
                duration: live || !Number.isFinite(v.duration) ? null : Math.round(v.duration * 1000) / 1000,
                live,
            },
            moment: {
                time: Math.round(this.time * 1000) / 1000,
                timecode: timecode(this.time),
                point: this.point,
                snapshot: frame && this.frame ? { type: 'image/jpeg', width: this.frame.width, height: this.frame.height, dataUrl: frame } : null,
            },
            review: { text, category: this.category, rating: this.options.rating ? this.rating : null },
            reviewer: who ? { ...(who.id ? { id: who.id } : {}), ...(who.name ? { name: who.name } : {}), ...(who.email ? { email: who.email } : {}) } : null,
            anonymous: this.anonymous,
            playback:
                c.playback === false
                    ? null
                    : {
                          quality: q.label,
                          height: q.height,
                          rate: v.playbackRate,
                          volume: Math.round(v.volume * 100) / 100,
                          muted: v.muted,
                          captions: this.ctx.captions(),
                          fullscreen: this.ctx.isFullscreen(),
                          paused: !this.wasPlaying,
                      },
            client:
                c.device === false
                    ? null
                    : {
                          language: navigator.language,
                          locale: this.ctx.locale(),
                          timezone: tz,
                          userAgent: navigator.userAgent,
                          viewport: { width: innerWidth, height: innerHeight },
                          screen: { width: screen.width, height: screen.height, dpr: Math.round((devicePixelRatio || 1) * 100) / 100 },
                          player: { width: Math.round(host.width), height: Math.round(host.height) },
                          page: c.page === false ? null : location.origin + location.pathname,
                          playerVersion: this.ctx.version,
                      },
            metadata: (typeof meta === 'function' ? meta() : meta) ?? null,
        };
    }

    private async transport(payload: HopeReviewPayload, signal: AbortSignal): Promise<HopeReviewResult> {
        if (this.options.submit) {
            try {
                return (await this.options.submit(payload, { signal })) ?? {};
            } catch (e) {
                throw new ReviewError(e instanceof Error ? e.message : String(e), 0, false);
            }
        }
        let res: Response;
        try {
            res = await fetch(this.endpoint!, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Idempotency-Key': payload.id, ...(await this.headers()) },
                body: JSON.stringify(payload),
                credentials: this.options.credentials ?? 'same-origin',
                referrerPolicy: 'strict-origin-when-cross-origin',
                signal,
            });
        } catch (e) {
            if (signal.aborted) throw e;
            throw new ReviewError('network', 0, true);
        }
        let body: unknown = null;
        try {
            body = await res.json();
        } catch {
            /* gövdesiz yanıt */
        }
        if (!res.ok) {
            const m = (body as { error?: { message?: unknown } } | null)?.error?.message;
            throw new ReviewError(typeof m === 'string' ? m.slice(0, 200) : `HTTP ${res.status}`, res.status, res.status >= 500 || res.status === 429);
        }
        return (body && typeof body === 'object' ? body : {}) as HopeReviewResult;
    }

    private async send(ta: HTMLTextAreaElement, btn: HTMLButtonElement, status: HTMLElement): Promise<void> {
        if (this.busy) return;
        const t = this.i18n;
        const text = cleanText(ta.value).slice(0, this.max);
        if (text.length < this.min) {
            status.textContent = t.reviewTooShort(this.min);
            ta.focus();
            return;
        }
        let payload: HopeReviewPayload | false = this.buildPayload(text);
        if (this.options.beforeSend) {
            payload = await this.options.beforeSend(payload);
            if (!payload) return;
        }
        this.busy = true;
        btn.disabled = true;
        btn.setAttribute('data-busy', '');
        btn.textContent = t.reviewSending;
        status.textContent = '';
        status.removeAttribute('data-error');
        const ctrl = new AbortController();
        this.abort = ctrl;
        const timer = setTimeout(() => ctrl.abort(), Math.max(3000, this.options.timeoutMs ?? 15000));
        let result: HopeReviewResult | null = null;
        let error: ReviewError | null = null;
        for (let attempt = 0; attempt < 2 && !result; attempt++) {
            try {
                result = await this.transport(payload, ctrl.signal);
                error = null;
            } catch (e) {
                if (ctrl.signal.aborted && this.abort !== ctrl) return; // panel kapandı
                error = e instanceof ReviewError ? e : new ReviewError('timeout', 0, false);
                if (!error.retryable || attempt) break;
                await new Promise((r) => setTimeout(r, 1200));
            }
        }
        clearTimeout(timer);
        if (this.abort !== ctrl || !this.panel) return;
        this.abort = null;
        this.busy = false;
        if (!result) {
            const msg = error?.message ?? 'error';
            status.textContent = t.reviewFailed;
            status.setAttribute('data-error', '');
            btn.removeAttribute('data-busy');
            btn.disabled = false;
            btn.textContent = t.reviewRetry;
            this.emit('error', { id: payload.id, message: msg, status: error?.status ?? 0 });
            return;
        }
        const item: HopeReviewItem = { id: result.id ?? payload.id, time: payload.moment.time, category: payload.review.category, excerpt: text.slice(0, 90), createdAt: payload.createdAt, ...(result.status ? { status: result.status } : {}) };
        this.items = [item, ...this.items.filter((i) => i.id !== item.id)].slice(0, MAX_LOCAL);
        this.saveLocal();
        this.setCount(typeof result.count === 'number' && result.count >= 0 ? Math.floor(result.count) : this.count + 1, true);
        storageRemove(this.draftKey(), true);
        this.pendingId = null;
        this.point = null;
        this.placePin();
        this.view = 'sent';
        this.render();
        this.emit('sent', { id: item.id, count: this.count });
    }
}
