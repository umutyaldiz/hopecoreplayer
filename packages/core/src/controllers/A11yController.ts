import type { Announcements } from '../controls/announce';
import type { HopeLocaleStrings } from '../i18n/types';
import type { Accessibility } from '../plugins/accessibility';
import type { AccessibilityPlayerContext } from '../plugins/accessibility/Accessibility';
import type { HopePlayerOptions } from '../types';
import type { FeatureSlot } from './FeatureSlot';

/** Kapsayıcının yeni adı; sayfa kendi adını verdiyse null (dokunulmaz). */
export function hostLabel(current: string | null, own: string | null, audio: boolean, i18n: Pick<HopeLocaleStrings, 'audioPlayer' | 'videoPlayer'>): string | null {
    if (current !== null && current !== own) return null;
    return audio ? i18n.audioPlayer : i18n.videoPlayer;
}

export interface A11yContext {
    host: HTMLElement;
    root: ShadowRoot;
    video: HTMLVideoElement;
    i18n: HopeLocaleStrings;
    /** Duyuru bölgesi ve erişilebilirlik katmanının yeri. */
    mount: HTMLElement;
    isAdPlaying(): boolean;
    audioMode(): boolean;
    /** Erişilebilirlik menüsünün slotu (kayıttan, çubuğa bağlı). */
    slot: FeatureSlot<Accessibility>;
    /** Menünün ayarlar / klavye bağlantıları. */
    menu(): Omit<AccessibilityPlayerContext, 'hostEl' | 'videoEl' | 'videoAreaEl' | 'i18n'>;
}

/** Erişilebilirlik: kapsayıcı rolü / adı, ekran okuyucu duyuruları (tembel) ve `options.accessibility` menüsü. */
export class A11yController {
    private ownLabel: string | null = null;
    private announcements: Announcements | null = null;
    private announcing: Promise<Announcements | null> | null = null;
    private abort: AbortController | null = null;

    constructor(private readonly ctx: A11yContext) {}

    /** Kapsayıcı rolü + adı; sayfa kendi rol / adını verdiyse dokunulmaz. */
    syncLabel(): void {
        const { host } = this.ctx;
        if (!host.isConnected) return;
        if (!host.hasAttribute('role')) host.setAttribute('role', 'group');
        const label = hostLabel(host.getAttribute('aria-label'), this.ownLabel, this.ctx.audioMode(), this.ctx.i18n);
        if (label === null) return;
        this.ownLabel = label;
        host.setAttribute('aria-label', label);
    }

    /** Bağlanınca: duyurular player'a odaklanınca / üstüne gelinince iner (yalnızca kullanıcı eyleminde konuşur). */
    connect(): void {
        this.syncLabel();
        if (this.announcements || this.abort) return;
        const ac = new AbortController();
        this.abort = ac;
        const load = (): void => void this.load();
        for (const ev of ['focusin', 'pointerover', 'pointerdown', 'keydown']) this.ctx.host.addEventListener(ev, load, { capture: true, once: true, signal: ac.signal });
    }

    private load(): Promise<Announcements | null> {
        this.abort?.abort();
        this.abort = null;
        this.announcing ??= import('../controls/announce').then(({ installAnnouncements }) => {
            const c = this.ctx;
            if (!c.host.isConnected) return (this.announcing = null);
            this.announcements = installAnnouncements({ host: c.host, root: c.root, video: c.video, i18n: c.i18n, mount: c.mount, isAdPlaying: () => c.isAdPlaying() });
            return this.announcements;
        });
        return this.announcing;
    }

    /** Doğrudan duyur (ör. klavyeyle konuma atlama); parça inmediyse önce indirir. */
    say(text: string, delay?: number): void {
        void this.load().then((a) => a?.say(text, delay));
    }

    disconnect(): void {
        this.abort?.abort();
        this.abort = null;
        this.announcements?.destroy();
        this.announcements = null;
        this.announcing = null;
    }

    /** Erişilebilirlik alt menüsü — ayar değişince yeniden kurulur (izleyicinin seçimleri localStorage'dan geri gelir). */
    async apply(options: HopePlayerOptions): Promise<void> {
        const o = options.accessibility;
        const c = this.ctx;
        await c.slot.keyed(
            o ? JSON.stringify(o) : '',
            () => import('../plugins/accessibility'),
            ({ installAccessibility }) =>
                installAccessibility({ hostEl: c.host, videoEl: c.video, videoAreaEl: c.mount, i18n: c.i18n, ...c.menu() }, typeof o === 'object' ? o : {})
        );
    }
}
