import { vodSeekTarget } from '../utils/seek-by';
import type { HotkeyAction, HotkeysOptions } from '../types';
import { matchesKey, parseKey, type KeySpec } from './keys';

/** Varsayılan kısayollar. */
export const DEFAULT_HOTKEYS: Record<HotkeyAction, string[]> = {
    togglePlay: [' ', 'k'],
    seekBack: ['ArrowLeft', 'j'],
    seekForward: ['ArrowRight', 'l'],
    volumeUp: ['ArrowUp'],
    volumeDown: ['ArrowDown'],
    toggleMute: ['m'],
    toggleFullscreen: ['f'],
    toggleCaptions: ['c'],
    togglePip: ['i'],
    frameBack: [','],
    frameForward: ['.'],
    seekStart: ['Home'],
    seekEnd: ['End'],
    seekPercent: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
    speedDown: ['<'],
    speedUp: ['>'],
};

/** Kare hızı bilinmezse. */
const FALLBACK_FPS = 30;
/** Ölçüm için yeterli kare aralığı. */
const FRAME_SAMPLES = 12;

type FrameVideo = HTMLVideoElement & {
    requestVideoFrameCallback?(cb: (now: number, meta: { mediaTime: number }) => void): number;
    cancelVideoFrameCallback?(id: number): void;
};

/** options.globalShortcuts açık player'lar — sayfadaki bir tuşu yalnızca biri alır. */
const globalControllers = new Set<KeyboardController>();
/** Son etkileşilen (tıklanan / odaklanan) player. */
let lastActive: KeyboardController | null = null;

/** Yazı yazılan / kendi tuşlarını kullanan alanlarda kısayol yok. */
function isEditable(el: EventTarget | undefined): boolean {
    if (!(el instanceof HTMLElement)) return false;
    if (el.isContentEditable) return true;
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
    if (el instanceof HTMLInputElement) return !['button', 'checkbox', 'radio', 'range', 'reset', 'submit', 'image', 'color', 'file'].includes(el.type);
    return !!el.closest('[role="textbox"], [role="combobox"], [role="slider"], [role="spinbutton"]');
}

/** Ekranda görünen alan (px²). */
function visibleArea(el: HTMLElement): number {
    const r = el.getBoundingClientRect();
    const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
    const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    return w > 0 && h > 0 ? w * h : 0;
}

/** Sayfa geneli kısayol: tuş bir player'ın içinden gelmediyse en son etkileşilen ya da en çok görünen player işler. */
function onDocumentKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented || !globalControllers.size) return;
    const path = e.composedPath();
    // Player'ın içinden gelen tuşu player'ın kendi dinleyicisi işledi.
    if (path.some((n) => n instanceof HTMLElement && n.localName === 'hope-player')) return;
    if (isEditable(path[0])) return;
    // Odaktaki bağlantı / buton Space ve Enter'ı kendisi kullanır.
    const focused = path[0];
    if ((e.key === ' ' || e.key === 'Enter') && focused instanceof HTMLElement && focused.closest('a[href], button, summary, [role="button"], [role="link"], [role="checkbox"], [role="menuitem"], [role="tab"], [role="switch"]')) return;
    const live = [...globalControllers].filter((c) => c.host.isConnected);
    let target = lastActive && live.includes(lastActive) ? lastActive : null;
    if (!target) {
        let best = 0;
        for (const c of live) {
            const area = visibleArea(c.host);
            if (area > best) [best, target] = [area, c];
        }
    }
    target?.handleKey(e);
}

/** Host'a bağlı klavye kısayolları; SeekBar/VolumePanel odaktayken kendi ok tuşlarını işler. */
export class KeyboardController {
    readonly host: HTMLElement;
    private readonly video: HTMLVideoElement;
    private readonly toggleFullscreen: () => void;
    /** ←/→ ve J/L ile sarma süresi (sn) — options.keyboardSeekStep. */
    seekStep = 5;
    /** Klavyeyle sarıldığında (sn, negatif = geri) — sarma bildirimi için. */
    onSeek: ((delta: number) => void) | null = null;
    /** Space/K'den önce sorulur — true dönerse işlenmiştir (ör. preroll beklemesini iptal). */
    interceptTogglePlay: (() => boolean) | null = null;
    /** `C`: altyazıyı aç / kapat (altyazı yoksa `false` döner, tuş serbest kalır). */
    onToggleCaptions: (() => boolean) | null = null;
    /** `I`: pencere içinde pencere (desteklenmiyorsa false). */
    onTogglePip: (() => boolean) | null = null;
    /** Home / End / rakamla konuma atlandı (sn). */
    onJump: ((time: number) => void) | null = null;
    /** Kısayollar değişti — buton ipuçları / aria-keyshortcuts yenilenir. */
    onHotkeysChange: (() => void) | null = null;
    /** `<` / `>` ile gezilen hızlar. */
    rates: number[] = [0.5, 0.75, 1, 1.25, 1.5, 2];
    /** `options.frameRate`; verilmezse oynarken ölçülür. */
    frameRate: number | null = null;
    /** Oynarken ölçülen kare süresi (sn). */
    private measuredFrame: number | null = null;
    private frameSamples: number[] = [];
    private lastMediaTime = -1;
    private frameCb: number | null = null;

    constructor(host: HTMLElement, video: HTMLVideoElement, toggleFullscreen: () => void) {
        this.host = host;
        this.video = video;
        this.toggleFullscreen = toggleFullscreen;
        this.host.addEventListener('keydown', this.onKeyDown);
        this.host.addEventListener('pointerdown', this.markActive);
        this.host.addEventListener('focusin', this.markActive);
        video.addEventListener('playing', this.measure);
        video.addEventListener('loadstart', this.resetFrame);
        this.setHotkeys(undefined);
    }

    private readonly markActive = (): void => {
        lastActive = this;
    };

    /** `options.globalShortcuts`: player'a dokunmadan da sayfadaki tuşlar (yazı alanları hariç) bu player'ı yönetir. */
    setGlobal(on: boolean): void {
        if (on) globalControllers.add(this);
        else globalControllers.delete(this);
        if (globalControllers.size) document.addEventListener('keydown', onDocumentKeyDown);
        else document.removeEventListener('keydown', onDocumentKeyDown);
    }

    /** @internal Sayfa geneli tuş (onDocumentKeyDown). */
    handleKey(e: KeyboardEvent): void {
        this.onKeyDown(e);
    }

    /** Bir karenin süresi (sn). */
    get frameDuration(): number {
        if (this.frameRate && this.frameRate > 0) return 1 / this.frameRate;
        return this.measuredFrame ?? 1 / FALLBACK_FPS;
    }

    private readonly resetFrame = (): void => {
        this.measuredFrame = null;
        this.frameSamples = [];
        this.lastMediaTime = -1;
    };

    /** requestVideoFrameCallback ile ardışık karelerin mediaTime farkından kare süresi. */
    private readonly measure = (): void => {
        const v = this.video as FrameVideo;
        if (this.frameRate || this.measuredFrame || !v.requestVideoFrameCallback || this.frameCb !== null) return;
        const step = (_now: number, meta: { mediaTime: number }): void => {
            this.frameCb = null;
            const d = meta.mediaTime - this.lastMediaTime;
            this.lastMediaTime = meta.mediaTime;
            // Atlanan kare / sarma değil, makul aralık (8–120 fps).
            if (d > 1 / 121 && d < 1 / 7) this.frameSamples.push(d);
            if (this.frameSamples.length >= FRAME_SAMPLES) {
                const sorted = [...this.frameSamples].sort((a, b) => a - b);
                this.measuredFrame = sorted[0]!;
                return;
            }
            if (!v.paused && !v.ended) this.frameCb = v.requestVideoFrameCallback!(step);
        };
        this.frameCb = v.requestVideoFrameCallback(step);
    };

    /** Bir kare ileri / geri; oynuyorsa önce durdurur. */
    private stepFrame(direction: 1 | -1): void {
        const v = this.video;
        if (!v.paused) v.pause();
        const end = Number.isFinite(v.duration) ? v.duration : Infinity;
        v.currentTime = Math.min(end, Math.max(0, v.currentTime + direction * this.frameDuration));
    }

    /** Etkin tuş eşlemesi (options.hotkeys ile değişir). */
    private bindings: { action: HotkeyAction; spec: KeySpec }[] = [];
    private keyMap: Record<HotkeyAction, string[]> = { ...DEFAULT_HOTKEYS };

    /** options.hotkeys: eylem → tuş(lar); false eylemi kapatır, hotkeys: false hepsini. */
    setHotkeys(hotkeys: HotkeysOptions | undefined): void {
        const map = {} as Record<HotkeyAction, string[]>;
        for (const action of Object.keys(DEFAULT_HOTKEYS) as HotkeyAction[]) {
            const custom = hotkeys === false ? false : hotkeys?.[action];
            map[action] = custom === false ? [] : custom === undefined ? DEFAULT_HOTKEYS[action] : Array.isArray(custom) ? custom : [custom];
        }
        this.keyMap = map;
        // Açık Shift'li tanımlar önce denenir ("Shift+ArrowRight" düz "ArrowRight"tan önce).
        this.bindings = (Object.keys(map) as HotkeyAction[])
            .flatMap((action) => map[action].map((raw) => ({ action, spec: parseKey(raw) })))
            .sort((x, y) => Number(y.spec.shift === true) - Number(x.spec.shift === true));
        this.onHotkeysChange?.();
    }

    /** Bir eylemin tuşları (yardım listesi, aria-keyshortcuts, tooltip). */
    keysFor(action: HotkeyAction): string[] {
        return this.keyMap[action];
    }

    private readonly onKeyDown = (e: KeyboardEvent): void => {
        if (e.defaultPrevented) return;
        // Odaktaki bir butonda Space/Enter butonun kendisini çalıştırsın (ör. süre etiketi, ayarlar) — oynat/durdur değil.
        const target = e.composedPath()[0];
        if ((e.key === ' ' || e.key === 'Enter') && target instanceof HTMLButtonElement) return;
        const hit = this.bindings.find((b) => matchesKey(b.spec, e));
        if (hit && this.run(hit.action, e)) e.preventDefault();
    };

    /** Eylemi çalıştırır; tuş kullanıldıysa true. */
    private run(action: HotkeyAction, e: KeyboardEvent): boolean {
        const v = this.video;
        const duration = v.duration;
        switch (action) {
            case 'togglePlay':
                if (this.interceptTogglePlay?.()) return true;
                if (v.paused) void v.play();
                else v.pause();
                return true;
            case 'seekForward':
                if (Number.isFinite(duration)) {
                    v.currentTime = vodSeekTarget(v, Math.min(duration, v.currentTime + this.seekStep));
                    this.onSeek?.(this.seekStep);
                }
                return true;
            case 'seekBack':
                v.currentTime = Math.max(0, v.currentTime - this.seekStep);
                this.onSeek?.(-this.seekStep);
                return true;
            case 'volumeUp':
                v.volume = Math.min(1, v.volume + 0.1);
                v.muted = false;
                return true;
            case 'volumeDown':
                v.volume = Math.max(0, v.volume - 0.1);
                return true;
            case 'toggleMute':
                v.muted = !v.muted;
                return true;
            case 'toggleFullscreen':
                this.toggleFullscreen();
                return true;
            case 'toggleCaptions':
                return !!this.onToggleCaptions?.();
            case 'togglePip':
                return !!this.onTogglePip?.();
            case 'frameForward':
            case 'frameBack':
                if (v.readyState < 1) return false;
                this.stepFrame(action === 'frameForward' ? 1 : -1);
                return true;
            case 'seekStart':
            case 'seekEnd':
            case 'seekPercent': {
                if (!Number.isFinite(duration) || duration <= 0) return false;
                const digit = Number(e.key);
                const t = action === 'seekStart' ? 0 : action === 'seekEnd' ? duration : Number.isInteger(digit) ? (duration * digit) / 10 : NaN;
                if (!Number.isFinite(t)) return false;
                v.currentTime = vodSeekTarget(v, t);
                this.onJump?.(t);
                return true;
            }
            case 'speedUp':
            case 'speedDown': {
                const rates = [...this.rates].sort((x, y) => x - y);
                const r = v.playbackRate;
                const next = action === 'speedUp' ? rates.find((x) => x > r + 0.001) : [...rates].reverse().find((x) => x < r - 0.001);
                if (next !== undefined) v.playbackRate = next;
                return true;
            }
        }
    }

    destroy(): void {
        this.setGlobal(false);
        if (lastActive === this) lastActive = null;
        this.host.removeEventListener('keydown', this.onKeyDown);
        this.host.removeEventListener('pointerdown', this.markActive);
        this.host.removeEventListener('focusin', this.markActive);
        this.video.removeEventListener('playing', this.measure);
        this.video.removeEventListener('loadstart', this.resetFrame);
        if (this.frameCb !== null) (this.video as FrameVideo).cancelVideoFrameCallback?.(this.frameCb);
    }
}
