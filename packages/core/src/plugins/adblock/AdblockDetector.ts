import { makeModal } from '../../utils/modal';
import type { AdblockBrowser, AdblockDetectorOptions, AdblockResult, HopePlayerOptions } from '../../types';
import type { GatePlayerContext } from '../shared/GatePlayerContext';
import { adoptStyle } from '../../utils/plugin-style';
import { isSafeUrl } from '../../utils/safe-url';
import { storageGet, storageSet } from '../../utils/storage';
import { DEFAULT_PROBE, detectAdblock, detectBrowser, lateBaitHidden } from './detect';
import css from './adblock.css?inline';

export interface AdblockContext extends GatePlayerContext {
    hostEl: HTMLElement;
}

type State = 'clear' | 'detected' | 'resolved' | 'reload' | 'dismissed' | 'skipped';

const KEY = 'hp-adblock';
const OUT_MS = 700;
const SHIELD =
    '<svg class="hp-ab-shield" viewBox="0 0 48 48" aria-hidden="true"><path class="hp-ab-shape" d="M24 4 7 10v12c0 11 7.3 19.3 17 22 9.7-2.7 17-11 17-22V10L24 4Z"/><path class="hp-ab-slash" d="M15 15l18 18"/><path class="hp-ab-tick" d="M16 24.5l5.5 5.5L33 18.5"/></svg>';
const RELOAD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 3.5v5h-5"/></svg>';

/** Reklam engelleyici kapısı: engelleyici yoksa iz bırakmadan geçer, varsa içerikten önce "kapatıp yenileyin" ekranı. */
export class AdblockDetector {
    private resolved = false;
    private readonly callbacks: Array<() => void> = [];
    private wrap: HTMLElement | null = null;
    private card: HTMLElement | null = null;
    private result: AdblockResult | null = null;
    private busy = false;
    private still = false;
    private readonly browser: AdblockBrowser = detectBrowser();
    private readonly abort = new AbortController();
    private readonly reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    constructor(
        private readonly ctx: AdblockContext,
        private options: AdblockDetectorOptions
    ) {
        adoptStyle(ctx.overlayContainerEl, 'adblock', css);
        ctx.videoEl.addEventListener('play', this.onPlay, { signal: this.abort.signal });
        if (storageGet(KEY, true) === 'dismissed') {
            this.emit('skipped');
            this.complete();
            return;
        }
        // Kontrol sürerken (≈0,4 sn) kontroller gizli kalır, kaynak yüklenmez.
        ctx.blockChrome();
        void this.start();
    }

    isComplete(): boolean {
        return this.resolved;
    }

    onComplete(cb: () => void): void {
        if (this.resolved) cb();
        else this.callbacks.push(cb);
    }

    setOptions(options: HopePlayerOptions['adblockDetector']): void {
        if (options && typeof options === 'object') this.options = options;
    }

    refreshLabels(): void {
        if (this.wrap && !this.busy) this.render();
    }

    destroy(): void {
        this.abort.abort();
        this.unmount();
        if (!this.resolved) this.ctx.unblockChrome();
    }

    private readonly onPlay = (): void => {
        if (!this.resolved || this.wrap) this.ctx.videoEl.pause();
    };

    private urls(): string[] {
        const n = this.options.network;
        if (n === false) return [];
        return (Array.isArray(n) ? n : [DEFAULT_PROBE]).filter((u) => isSafeUrl(u));
    }

    private async start(): Promise<void> {
        const skip = this.options.skip;
        if (skip) {
            const yes = await Promise.resolve()
                .then(() => skip())
                .catch(() => false);
            if (this.abort.signal.aborted) return;
            if (yes === true) {
                this.emit('skipped');
                return this.pass();
            }
        }
        const r = await detectAdblock(this.urls());
        if (this.abort.signal.aborted) return;
        if (r.blocked) return this.show(r);
        this.emit('clear');
        this.pass();
        // Gizleme kuralı geç gelirse oynatma başlamış olsa da ekran açılır.
        if (await lateBaitHidden()) {
            if (this.abort.signal.aborted || this.wrap) return;
            this.resolved = false;
            this.ctx.blockChrome();
            this.show({ blocked: true, method: 'element', browser: this.browser });
        }
    }

    private emit(state: State): void {
        const r = this.result;
        const detail = { state, browser: this.browser, ...(r?.method ? { method: r.method } : {}) };
        this.ctx.hostEl.dispatchEvent(new CustomEvent('hp:adblock', { detail }));
    }

    private complete(): void {
        this.resolved = true;
        for (const cb of this.callbacks.splice(0)) cb();
    }

    /** Engelleyici yok (ya da geçildi): kapı açılır. */
    private pass(): void {
        this.ctx.unblockChrome();
        this.complete();
    }

    private show(r: AdblockResult): void {
        this.result = r;
        if (!this.ctx.videoEl.paused) this.ctx.videoEl.pause();
        this.mount();
        this.render();
        this.emit('detected');
        try {
            this.options.onDetect?.(r);
        } catch {
            /* sitenin callback'i */
        }
    }

    private unmount(): void {
        this.wrap?.remove();
        this.wrap = null;
        this.card = null;
    }

    /** Ekran kapanır; oynatma başlamışsa kaldığı yerden sürmez — izleyici başlatır. */
    private leave(state: 'resolved' | 'dismissed'): void {
        this.emit(state);
        if (state === 'dismissed') storageSet(KEY, 'dismissed', true);
        const done = (): void => {
            this.unmount();
            this.pass();
        };
        if (this.reduced || !this.wrap) return done();
        this.wrap.dataset.state = 'out';
        if (state === 'resolved') {
            this.wrap.dataset.ok = '';
            const h = this.card?.querySelector('.hp-ab-title');
            if (h) h.textContent = this.ctx.i18n.adblockThanks;
        }
        setTimeout(done, state === 'resolved' ? OUT_MS + 500 : OUT_MS);
    }

    private mount(): void {
        const wrap = document.createElement('div');
        wrap.className = 'hp-ab';
        wrap.setAttribute('part', 'adblock');
        wrap.setAttribute('role', 'alertdialog');
        wrap.setAttribute('aria-modal', 'true');
        const img = this.options.image;
        if (img && isSafeUrl(img)) {
            const bg = document.createElement('img');
            bg.className = 'hp-ab-bg';
            bg.src = img;
            bg.alt = '';
            wrap.appendChild(bg);
        }
        const glow = document.createElement('div');
        glow.className = 'hp-ab-glow';
        wrap.appendChild(glow);
        // Altındaki videoya / kontrollere tık ve kısayol geçmesin.
        for (const ev of ['pointerdown', 'click', 'dblclick', 'keydown'] as const) wrap.addEventListener(ev, (e) => e.stopPropagation());
        this.ctx.overlayContainerEl.appendChild(wrap);
        makeModal(wrap);
        this.wrap = wrap;
    }

    private button(cls: string, label: string, onClick: () => void, icon = ''): HTMLButtonElement {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = cls;
        b.innerHTML = icon;
        b.append(label);
        b.addEventListener('click', onClick);
        return b;
    }

    private render(): void {
        const wrap = this.wrap;
        if (!wrap) return;
        const t = this.ctx.i18n;
        const o = this.options;
        const focused = this.card?.contains(this.ctx.hostEl.shadowRoot?.activeElement ?? null);
        this.card?.remove();
        const card = document.createElement('div');
        card.className = 'hp-ab-card';
        const badge = document.createElement('div');
        badge.className = 'hp-ab-badge';
        badge.innerHTML = SHIELD;
        const h = document.createElement('h3');
        h.className = 'hp-ab-title';
        h.id = 'hp-ab-title';
        h.textContent = o.title || t.adblockTitle;
        const p = document.createElement('p');
        p.className = 'hp-ab-text';
        p.textContent = o.text || t.adblockText;
        wrap.setAttribute('aria-labelledby', h.id);
        card.append(badge, h, p);

        const steps = o.steps === false ? [] : (o.steps ?? t.adblockSteps(this.browser));
        if (steps.length) {
            const ol = document.createElement('ol');
            ol.className = 'hp-ab-steps';
            steps.forEach((s, i) => {
                const li = document.createElement('li');
                li.style.setProperty('--i', String(i));
                li.textContent = s;
                ol.appendChild(li);
            });
            card.appendChild(ol);
        }

        const status = document.createElement('p');
        status.className = 'hp-ab-status';
        status.setAttribute('role', 'status');
        status.textContent = this.still ? t.adblockStill : '';

        const actions = document.createElement('div');
        actions.className = 'hp-ab-actions';
        const reload = this.button(
            'hp-ab-btn primary',
            t.adblockReload,
            () => {
                this.emit('reload');
                reload.dataset.busy = '';
                setTimeout(() => location.reload(), 120);
            },
            RELOAD
        );
        const recheck = this.button('hp-ab-btn', t.adblockRecheck, () => void this.recheck(recheck, status));
        actions.append(reload, recheck);
        card.append(actions, status);
        if (o.dismissible) card.appendChild(this.button('hp-ab-skip', t.adblockContinue, () => this.leave('dismissed')));
        if (o.note) {
            const note = document.createElement('p');
            note.className = 'hp-ab-note';
            note.textContent = o.note;
            card.appendChild(note);
        }
        wrap.appendChild(card);
        this.card = card;
        // Sayfada başka yere odaklanılmışsa odağı çalma.
        const active = document.activeElement;
        if (focused || !active || active === document.body || this.ctx.hostEl.contains(active)) reload.focus({ preventScroll: true });
    }

    /** Engelleyici yenilemeden kapatıldıysa (çoğu ağ engeli hemen kalkar) ekran geçilir. */
    private async recheck(btn: HTMLButtonElement, status: HTMLElement): Promise<void> {
        if (this.busy) return;
        this.busy = true;
        btn.dataset.busy = '';
        btn.disabled = true;
        status.textContent = this.ctx.i18n.adblockChecking;
        const [r] = await Promise.all([detectAdblock(this.urls(), [60, 200]), new Promise((ok) => setTimeout(ok, 600))]);
        this.busy = false;
        if (!this.wrap) return;
        if (!r.blocked) {
            this.still = false;
            this.result = null;
            return this.leave('resolved');
        }
        this.result = r;
        this.still = true;
        delete btn.dataset.busy;
        btn.disabled = false;
        status.textContent = this.ctx.i18n.adblockStill;
        this.card?.removeAttribute('data-shake');
        void this.card?.offsetWidth; // sallama yeniden başlasın
        this.card?.setAttribute('data-shake', '');
    }
}
