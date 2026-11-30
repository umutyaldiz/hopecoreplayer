// DOM'lu birim testleri için happy-dom ortamı — test dosyasında İLK import olmalı.
import { Window } from 'happy-dom';

const win = new Window({ url: 'https://player.test/', width: 1024, height: 768 });
const g = globalThis as Record<string, unknown>;
for (const key of Object.getOwnPropertyNames(win)) {
    if (key in g || key.startsWith('_') || key === 'undefined') continue;
    try {
        g[key] = (win as unknown as Record<string, unknown>)[key];
    } catch {
        /* salt okunur */
    }
}
for (const key of ['window', 'document', 'navigator', 'location', 'customElements', 'getComputedStyle', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    const v = (win as unknown as Record<string, unknown>)[key];
    // Node 24'te navigator gibi bazıları yalnızca getter — defineProperty ile ez.
    Object.defineProperty(g, key, { configurable: true, writable: true, value: typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(win) : v });
}
// Node'un kendi Event / EventTarget'i yerine happy-dom'unki (DOM ağaçlarıyla uyumlu).
for (const key of ['Event', 'CustomEvent', 'EventTarget', 'KeyboardEvent', 'PointerEvent', 'MouseEvent', 'DOMException'])
    Object.defineProperty(g, key, { configurable: true, writable: true, value: (win as unknown as Record<string, unknown>)[key] });

/** Fiziksel kontrollü sahte video: oynatma özellikleri ayarlanabilir, olaylar elle tetiklenir. */
export function fakeVideo(init: Partial<{ duration: number; currentTime: number; paused: boolean; volume: number; muted: boolean; readyState: number }> = {}) {
    const v = document.createElement('video') as HTMLVideoElement;
    const state = { duration: 100, currentTime: 0, paused: true, volume: 1, muted: false, readyState: 4, playbackRate: 1, ...init };
    for (const k of Object.keys(state) as (keyof typeof state)[]) {
        Object.defineProperty(v, k, {
            configurable: true,
            get: () => state[k],
            set: (x: never) => {
                state[k] = x;
                if (k === 'volume' || k === 'muted') v.dispatchEvent(new Event('volumechange'));
                if (k === 'playbackRate') v.dispatchEvent(new Event('ratechange'));
            },
        });
    }
    Object.defineProperty(v, 'play', { configurable: true, value: () => ((state.paused = false), v.dispatchEvent(new Event('play')), Promise.resolve()) });
    Object.defineProperty(v, 'pause', { configurable: true, value: () => ((state.paused = true), v.dispatchEvent(new Event('pause'))) });
    return { v, state };
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
