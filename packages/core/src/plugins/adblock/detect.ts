import type { AdblockBrowser, AdblockResult } from '../../types';

/** Engelleyici listelerinin (EasyList vb.) gizlediği sınıflar — yem öğe. */
const BAIT_CLASS = 'adsbox ad-banner ad-placement textads banner-ads pub_300x250 pub_728x90 adsbygoogle';
export const DEFAULT_PROBE = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';
const PROBE_TIMEOUT = 2500;

export function detectBrowser(): AdblockBrowser {
    const nav = navigator as Navigator & { brave?: unknown };
    const ua = nav.userAgent;
    if (nav.brave) return 'brave';
    if (/OPR\/|Opera|OPX\//.test(ua)) return 'opera';
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)) return 'ios';
    if (/Edg\//.test(ua)) return 'edge';
    if (/Firefox\//.test(ua)) return 'firefox';
    if (/Chrome\/|Chromium\//.test(ua)) return 'chrome';
    if (/Safari\//.test(ua)) return 'safari';
    return 'other';
}

const hidden = (el: HTMLElement): boolean => {
    if (!el.isConnected || el.offsetParent === null || el.offsetHeight === 0 || el.clientHeight === 0) return true;
    const s = getComputedStyle(el);
    return s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0';
};

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Yem öğe: shadow DOM'a değil sayfaya eklenir — gizleme kuralları shadow root'a girmez. */
async function baitHidden(delays: number[]): Promise<boolean> {
    if (!document.body) return false;
    const el = document.createElement('div');
    el.className = BAIT_CLASS;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:absolute!important;left:-10000px!important;top:-1000px!important;width:2px!important;height:2px!important;pointer-events:none!important';
    el.innerHTML = '&nbsp;';
    document.body.appendChild(el);
    try {
        for (const ms of delays) {
            await wait(ms);
            if (hidden(el)) return true;
        }
        return false;
    } finally {
        el.remove();
    }
}

/** Reklam adresine çerezsiz, yanıtı okunmayan istek; engellenince fetch reddedilir. CSP / çevrimdışı engel sayılmaz. */
async function probeBlocked(urls: string[]): Promise<boolean> {
    if (!urls.length || navigator.onLine === false || typeof fetch !== 'function') return false;
    let csp = false;
    const onCsp = (): void => {
        csp = true;
    };
    document.addEventListener('securitypolicyviolation', onCsp);
    try {
        for (const url of urls) {
            const ctl = new AbortController();
            const timer = setTimeout(() => ctl.abort(), PROBE_TIMEOUT);
            const blocked = await fetch(`${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}`, {
                method: 'HEAD',
                mode: 'no-cors',
                cache: 'no-store',
                credentials: 'omit',
                referrerPolicy: 'no-referrer',
                signal: ctl.signal,
            }).then(
                () => false,
                // Zaman aşımı yavaş ağdır, engel değil.
                () => !ctl.signal.aborted
            );
            clearTimeout(timer);
            if (blocked) {
                await wait(30); // CSP ihlal olayı istekten sonra gelir
                if (!csp) return true;
            }
        }
        return false;
    } finally {
        document.removeEventListener('securitypolicyviolation', onCsp);
    }
}

/** İki yöntem paralel; biri engel bulunca sonuç hemen döner. */
export function detectAdblock(urls: string[], delays = [60, 340]): Promise<AdblockResult> {
    const browser = detectBrowser();
    return new Promise((resolve) => {
        let left = 2;
        const done = (blocked: boolean, method: 'element' | 'network'): void => {
            if (left <= 0) return;
            if (blocked) {
                left = 0;
                return resolve({ blocked, method, browser });
            }
            if (--left === 0) resolve({ blocked: false, browser });
        };
        void baitHidden(delays).then(
            (b) => done(b, 'element'),
            () => done(false, 'element')
        );
        void probeBlocked(urls).then(
            (b) => done(b, 'network'),
            () => done(false, 'network')
        );
    });
}

/** Geç uygulanan gizleme kuralları için (uBlock'un tembel taraması) — yalnızca yem öğe. */
export const lateBaitHidden = (): Promise<boolean> => baitHidden([1200]);
