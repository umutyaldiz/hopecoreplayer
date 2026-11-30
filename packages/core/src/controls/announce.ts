import type { HopeLocaleStrings } from '../i18n/types';

export interface AnnounceContext {
    host: HTMLElement;
    root: ShadowRoot;
    video: HTMLVideoElement;
    i18n: HopeLocaleStrings;
    /** Görünmez durum bölgesinin ekleneceği yer. */
    mount: HTMLElement;
    isAdPlaying(): boolean;
}

export interface Announcements {
    /** Doğrudan duyur (ör. klavyeyle konuma atlama). */
    say(text: string, delay?: number): void;
    destroy(): void;
}

/**
 * Ekran okuyucu duyuruları: oynat / duraklat, ses, hız, altyazı, kalite, tam ekran, PiP — yalnızca kullanıcının az önce
 * yaptığı değişiklikler (sayfa yüklenirken sessiz). Art arda gelenler gecikmeyle tek seferde okunur.
 */
export function installAnnouncements(ctx: AnnounceContext): Announcements {
    const { host, video: v, i18n: t } = ctx;
    const el = document.createElement('span');
    el.className = 'hp-sr-only';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    ctx.mount.appendChild(el);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const say = (text: string, delay = 0): void => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
            // Aynı metin tekrar okunsun diye önce boşalt.
            el.textContent = '';
            timer = setTimeout(() => {
                timer = null;
                el.textContent = text;
            }, 50);
        }, delay);
    };

    const ac = new AbortController();
    const opts = { signal: ac.signal };
    let lastInput = -Infinity;
    // `muted` attribute'u olay yayınlamadan değişebilir — önceki durum kullanıcı girdisi anında okunur.
    let wasMuted = v.muted || v.volume === 0;
    const input = (): void => {
        lastInput = performance.now();
        wasMuted = v.muted || v.volume === 0;
    };
    host.addEventListener('pointerdown', input, { capture: true, signal: ac.signal });
    host.addEventListener('keydown', input, { capture: true, signal: ac.signal });
    const byUser = (): boolean => performance.now() - lastInput < 1500 && !ctx.isAdPlaying();
    const userSay = (text: string, delay = 0): void => {
        if (byUser()) say(text, delay);
    };
    /** Odaktaki kaydırıcı değerini kendisi okur — tekrar duyurma. */
    const sliderFocused = (): boolean => ctx.root.activeElement?.getAttribute('role') === 'slider';
    const state = (e: Event): boolean => (e as CustomEvent<{ state: string }>).detail.state === 'enter';

    v.addEventListener('play', () => userSay(t.srPlaying), opts);
    v.addEventListener('pause', () => !v.ended && userSay(t.srPaused), opts);
    let muteAt = 0;
    v.addEventListener(
        'volumechange',
        () => {
            const muted = v.muted || v.volume === 0;
            if (muted !== wasMuted) {
                muteAt = performance.now();
                userSay(muted ? t.srMuted : t.srUnmuted, 200);
            } else if (performance.now() - muteAt > 300 && !sliderFocused()) userSay(t.srVolume(Math.round(v.volume * 100)), 200);
            wasMuted = muted;
        },
        opts
    );
    v.addEventListener('ratechange', () => userSay(t.srSpeed(v.playbackRate.toLocaleString(t.lang)), 200), opts);
    host.addEventListener('hp:fullscreen', (e) => userSay(state(e) ? t.srFullscreenOn : t.srFullscreenOff), opts);
    host.addEventListener('hp:pip', (e) => userSay(state(e) ? t.srPipOn : t.srPipOff), opts);
    host.addEventListener(
        'hp:subtitlechange',
        (e) => {
            const label = (e as CustomEvent<{ label: string | null }>).detail.label;
            userSay(label ? t.srCaptionsOn(label) : t.srCaptionsOff);
        },
        opts
    );
    host.addEventListener(
        'hp:qualitychange',
        (e) => {
            const d = (e as CustomEvent<{ label: string; auto: boolean }>).detail;
            if (!d.auto) userSay(t.srQuality(d.label));
        },
        opts
    );

    return {
        say,
        destroy() {
            ac.abort();
            if (timer) clearTimeout(timer);
            el.remove();
        },
    };
}
