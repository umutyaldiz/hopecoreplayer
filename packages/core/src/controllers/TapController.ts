import type { TapGestures, TapPointerType } from '../plugins/tap-gestures';
import type { ChromeController } from './ChromeController';

/** Bu kadar kayan basış dokunuş değil kaydırmadır. */
const TAP_MAX_MOVE_PX = 10;
/** Dokunmadan sonraki uyumluluk mouse olayları bu süre yok sayılır. */
const COMPAT_MOUSE_MS = 800;

export interface TapContext {
    video: HTMLVideoElement;
    chrome: ChromeController;
    tapGestures(): TapGestures | null;
    /** Basılı tutma hareketi (gesture eklentisi) sürüyor. */
    isHolding(): boolean;
    compact(): boolean;
    fullscreen(): boolean;
}

/** Dar player'da dokunmatikte oynat/duraklat yerine kontroller açılıp kapanır (options.tapToPlay). */
export function tapTogglesPlay(tapToPlay: 'auto' | boolean, pointer: string, compact: boolean, fullscreen: boolean): boolean {
    if (tapToPlay !== 'auto') return tapToPlay;
    if (pointer === 'mouse') return true;
    return !compact || fullscreen;
}

/** Videoya dokunuş / tık: oynat-duraklat, kontrolleri aç-kapa, çift dokunma hareketleri. */
export class TapController {
    /** Son basılan işaretçi türü. */
    pointerType = 'mouse';
    tapToPlay: 'auto' | boolean = 'auto';
    private candidate = false;
    private startX = 0;
    private startY = 0;
    private lastTouchEndAt = 0;

    constructor(private readonly ctx: TapContext) {}

    /** Videonun basış olaylarını bağlar. */
    attach(signal: AbortSignal): void {
        const v = this.ctx.video;
        v.addEventListener('mousedown', this.onPressStart, { signal });
        v.addEventListener('mouseup', this.onPressEnd, { signal });
        v.addEventListener('mouseleave', this.onPressCancel, { signal });
        v.addEventListener('touchstart', this.onPressStart, { passive: true, signal });
        v.addEventListener('touchend', this.onPressEnd, { signal });
        v.addEventListener('touchcancel', this.onPressCancel, { signal });
    }

    readonly onPointerType = (e: PointerEvent): void => {
        this.pointerType = e.pointerType;
    };

    /** Orta butona tık: yuvarlak butonsa oynat, etrafındaki boş alansa videoya dokunuş. */
    centerClick(e: MouseEvent, onChip: boolean): void {
        const play = (): void => {
            if (this.ctx.video.paused) void this.ctx.video.play();
        };
        const pointer = this.pointerType === 'pen' ? 'pen' : this.pointerType === 'touch' ? 'touch' : null;
        const single = onChip ? play : (): void => this.backgroundTap(pointer ?? 'mouse', play);
        // Dokunuşlar çift dokunma hareketlerinden geçsin.
        if (pointer && this.ctx.tapGestures()?.handleTap(e.clientX, pointer, single)) return;
        single();
    }

    /** Videonun boş alanına tek dokunuş: ya `togglePlay` ya da (dar player'da) kontrolleri aç/kapa. */
    backgroundTap(pointer: string, togglePlay: () => void): void {
        const { ctx } = this;
        if (tapTogglesPlay(this.tapToPlay, pointer, ctx.compact(), ctx.fullscreen())) {
            togglePlay();
            return;
        }
        // YouTube mobil gibi: açık ve oynuyorsa gizle, değilse göster.
        ctx.chrome.toggleFromTap();
    }

    private readonly onPressStart = (e: MouseEvent | TouchEvent): void => {
        // İki parmak (yakınlaştırma) dokunuş sayılmaz.
        if ('touches' in e && e.touches.length > 1) {
            this.candidate = false;
            return;
        }
        this.candidate = true;
        const point = 'touches' in e ? e.touches[0] : e;
        if (!point) return;
        this.startX = point.clientX;
        this.startY = point.clientY;
    };

    private readonly onPressEnd = (e: MouseEvent | TouchEvent): void => {
        const { ctx } = this;
        if (!this.candidate) return;
        this.candidate = false;
        if (ctx.chrome.blocked) return;
        if (ctx.isHolding()) return;

        const isTouch = 'changedTouches' in e;
        // Dokunmadan hemen sonra gelen uyumluluk mouse olayları — dokunuş zaten işlendi.
        if (!isTouch && Date.now() - this.lastTouchEndAt < COMPAT_MOUSE_MS) return;
        if (isTouch) this.lastTouchEndAt = Date.now();
        const point = isTouch ? e.changedTouches[0] : e;
        if (point && Math.hypot(point.clientX - this.startX, point.clientY - this.startY) > TAP_MAX_MOVE_PX) {
            // Kaydırma — dokunmatikte kontrolleri göster (pointermove açmıyor).
            if (isTouch && !ctx.chrome.blocked) ctx.chrome.scheduleAutoHide();
            return;
        }
        const pointer: TapPointerType = isTouch ? 'touch' : (this.pointerType as 'mouse' | 'pen');
        const singleTap = (): void =>
            this.backgroundTap(pointer, () => {
                if (ctx.video.paused) void ctx.video.play().catch(() => {});
                else ctx.video.pause();
            });
        // Bu bölgede çift dokunma hareketi varsa tek dokunuş, ikinci dokunuş gelmezse uygulanır.
        if (point && ctx.tapGestures()?.handleTap(point.clientX, pointer, singleTap)) return;
        singleTap();
    };

    private readonly onPressCancel = (): void => {
        this.candidate = false;
    };
}
