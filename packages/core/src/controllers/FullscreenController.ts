/** iPhone Safari element tam ekranını desteklemiyor — yalnızca <video>'nun kendi tam ekranı. */
type IosVideo = HTMLVideoElement & {
    webkitEnterFullscreen?: () => void;
    webkitExitFullscreen?: () => void;
    webkitDisplayingFullscreen?: boolean;
};

export type FullscreenMode = 'native' | 'ios' | 'browser';

export interface FullscreenContext {
    host: HTMLElement;
    video: HTMLVideoElement;
    /** Ses modunda görüntü yok, tam ekran da yok. */
    audioMode(): boolean;
    /** options.fullscreenMode === 'browser': Fullscreen API yoksa sayfa içi tam ekran. */
    browserFallback(): boolean;
    /** options.orientationLock !== false. */
    orientationLock(): boolean;
    /** Her tam ekran olayında (buton durumu). */
    onState(active: boolean): void;
    /** iPhone video tam ekranına girdi / çıktı (altyazıyı iOS'a devret / geri al). */
    onIosEnter(): void;
    onIosExit(): void;
}

/** Hangi tam ekran: sayfa içi, iPhone video ya da Fullscreen API. */
export function fullscreenMode(browser: boolean, iosDisplaying: boolean, eventType?: string): FullscreenMode {
    if (browser) return 'browser';
    return iosDisplaying || eventType === 'webkitendfullscreen' ? 'ios' : 'native';
}

/** Ekran yatay kilitlensin mi: telefonda, yatay videoda, ses modu dışında. */
export function shouldLockLandscape(o: { enabled: boolean; coarse: boolean; audio: boolean; width: number; height: number }): boolean {
    return o.enabled && o.coarse && !o.audio && o.width > o.height;
}

/** Tam ekran (vendor önekli API, iPhone video, sayfa içi) + ekran yönü kilidi. */
export class FullscreenController {
    /** Sayfa içi tam ekran açıkken çıkış fonksiyonu (plugins/browser-fullscreen). */
    private browserExit: (() => void) | null = null;
    private last = false;
    /** Girişteki mod — çıkış olayı da aynısını bildirir (sayfa içi çıkışta işaret önceden temizleniyor). */
    private lastMode: FullscreenMode = 'native';
    private orientationLocked = false;

    constructor(private readonly ctx: FullscreenContext) {}

    private get ios(): IosVideo {
        return this.ctx.video;
    }

    get active(): boolean {
        const doc = document as unknown as { webkitFullscreenElement?: Element | null };
        const { host } = this.ctx;
        return document.fullscreenElement === host || doc.webkitFullscreenElement === host || !!this.ios.webkitDisplayingFullscreen || !!this.browserExit;
    }

    /** iPhone'un kendi video tam ekranı açık. */
    get nativeActive(): boolean {
        return !!this.ios.webkitDisplayingFullscreen;
    }

    attach(signal: AbortSignal): void {
        document.addEventListener('fullscreenchange', this.onChange, { signal });
        document.addEventListener('webkitfullscreenchange', this.onChange, { signal });
        // iPhone video tam ekranı kendi olaylarını yayınlar.
        this.ctx.video.addEventListener('webkitbeginfullscreen', this.onChange, { signal });
        this.ctx.video.addEventListener('webkitendfullscreen', this.onChange, { signal });
    }

    enter(): void {
        if (this.ctx.audioMode()) return;
        const el = this.ctx.host as unknown as { requestFullscreen?: () => Promise<void>; webkitRequestFullscreen?: () => void };
        const fallback = (): void => (this.ctx.browserFallback() ? this.enterBrowser() : this.ios.webkitEnterFullscreen?.());
        if (el.requestFullscreen) el.requestFullscreen().catch(fallback);
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
        else fallback();
    }

    exit(): void {
        if (this.browserExit) {
            this.browserExit();
            return;
        }
        if (this.ios.webkitDisplayingFullscreen) {
            this.ios.webkitExitFullscreen?.();
            return;
        }
        const doc = document as unknown as { webkitExitFullscreen?: () => void };
        if (document.exitFullscreen) void document.exitFullscreen();
        else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
    }

    toggle(): void {
        if (this.active) this.exit();
        else this.enter();
    }

    /** Sayfadan çıkarken sayfa içi tam ekranı kapat. */
    destroy(): void {
        this.browserExit?.();
    }

    /** Fullscreen API'siz tam ekran: player pencereyi kaplar, kontroller / altyazı / reklam bizde kalır. */
    private enterBrowser(): void {
        const { host, video } = this.ctx;
        const changed = (): boolean => host.dispatchEvent(new Event('fullscreenchange', { bubbles: true, composed: true }));
        void import('../plugins/browser-fullscreen').then(({ enterBrowserFullscreen }) => {
            if (this.browserExit || !host.isConnected) return;
            this.browserExit = enterBrowserFullscreen(host, video, () => {
                this.browserExit = null;
                changed();
            });
            changed();
        });
    }

    private readonly onChange = (e?: Event): void => {
        const { ctx } = this;
        const active = this.active;
        ctx.onState(active);
        if (active !== this.last) {
            this.last = active;
            const mode = active ? fullscreenMode(!!this.browserExit, !!this.ios.webkitDisplayingFullscreen, e?.type) : this.lastMode;
            this.lastMode = mode;
            ctx.host.dispatchEvent(new CustomEvent('hp:fullscreen', { detail: { state: active ? 'enter' : 'exit', mode } }));
            this.lockOrientation(active && mode !== 'ios');
        }
        if (e?.type === 'webkitbeginfullscreen') ctx.onIosEnter();
        else if (e?.type === 'webkitendfullscreen') ctx.onIosExit();
    };

    /** Telefonda yatay video tam ekrana girince ekranı yatay kilitle, çıkınca bırak. */
    private lockOrientation(on: boolean): void {
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        if (!o?.lock) return;
        if (!on) {
            if (this.orientationLocked) {
                this.orientationLocked = false;
                try {
                    o.unlock();
                } catch {
                    /* desteklenmiyor */
                }
            }
            return;
        }
        const v = this.ctx.video;
        const lock = shouldLockLandscape({
            enabled: this.ctx.orientationLock(),
            coarse: matchMedia('(pointer: coarse)').matches,
            audio: this.ctx.audioMode(),
            width: v.videoWidth,
            height: v.videoHeight,
        });
        if (!lock) return;
        o.lock('landscape').then(
            () => (this.orientationLocked = true),
            () => {}
        );
    }
}
