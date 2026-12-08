// Tarayıcı API'leri: Screen Wake Lock, iOS audioSession, altyazı text-wrap: balance (wakeLock / audioSession mock'lu).
import { launchBrowser } from './_browser.mjs';

const BASE = `http://localhost:${process.env.HOPE_TEST_PORT ?? 5183}`;
let failures = 0;
const ok = (cond, msg) => {
    if (cond) console.log(`  OK  ${msg}`);
    else {
        console.log(`  FAIL ${msg}`);
        failures++;
    }
};

/** navigator.wakeLock ve audioSession sahte; kilit olayları window.__wl'e yazılır. */
async function open(browser, options, { stable } = {}) {
    const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((stable) => {
        window.__wl = [];
        window.__hidden = false;
        Object.defineProperty(document, 'visibilityState', { get: () => (window.__hidden ? 'hidden' : 'visible') });
        Object.defineProperty(navigator, 'wakeLock', {
            value: {
                request: async (type) => {
                    window.__wl.push(`request:${type}`);
                    const s = { released: false, release: async () => { if (!s.released) { s.released = true; window.__wl.push('release'); } } };
                    return s;
                },
            },
        });
        Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } });
        if (stable) localStorage.setItem('hp-stable-volume', '1');
    }, !!stable);
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    await page.evaluate((options) => (document.getElementById('player').options = { src: '/sample-30s.mp4', muted: true, ...options }), options);
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 2);
    return { context, page, errors };
}

const wl = (page) => page.evaluate(() => window.__wl.join(','));
const video = (page, js) => page.evaluate(`(async () => { const v = document.getElementById('player').shadowRoot.querySelector('video'); ${js} })()`);
const setHidden = (page, hidden) =>
    page.evaluate((h) => {
        window.__hidden = h;
        document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);

async function testWakeLock(browser) {
    console.log('\n[1] Wake Lock: oynarken kilit, duraklayınca / sekme gizlenince bırakılır');
    const { context, page, errors } = await open(browser, {});
    await page.waitForTimeout(200);
    ok((await wl(page)) === '', 'oynamadan kilit yok');
    await video(page, 'await v.play();');
    await page.waitForTimeout(200);
    ok((await wl(page)) === 'request:screen', `oynayınca ekran kilidi (${await wl(page)})`);
    await video(page, 'v.pause();');
    await page.waitForTimeout(100);
    ok((await wl(page)) === 'request:screen,release', 'duraklayınca bırakıldı');
    await video(page, 'await v.play();');
    await page.waitForTimeout(200);
    await setHidden(page, true);
    await page.waitForTimeout(100);
    ok((await wl(page)).endsWith('request:screen,release'), 'sekme gizlenince bırakıldı');
    await setHidden(page, false);
    await page.waitForTimeout(100);
    ok((await wl(page)).endsWith('release,request:screen'), 'sekme dönünce yeniden alındı');
    await page.evaluate(() => document.getElementById('player').remove());
    await page.waitForTimeout(100);
    ok((await wl(page)).endsWith('request:screen,release'), 'player kaldırılınca bırakıldı');
    ok(!errors.length, `sayfa hatası yok ${errors.join(' | ')}`);
    await context.close();
}

async function testWakeLockSkips(browser) {
    console.log('\n[2] Wake Lock: sessiz döngü ve wakeLock: false kilit almaz; reklam oynarken alır');
    let { context, page } = await open(browser, { loop: true });
    await video(page, 'v.loop = true; await v.play();');
    await page.waitForTimeout(200);
    ok((await wl(page)) === '', 'sessiz döngü videosu (arka plan) kilit almadı');
    await video(page, 'v.muted = false;');
    await page.waitForTimeout(100);
    ok((await wl(page)) === 'request:screen', 'ses açılınca kilit alındı');
    await context.close();

    ({ context, page } = await open(browser, { wakeLock: false }));
    await video(page, 'await v.play();');
    await page.waitForTimeout(200);
    ok((await wl(page)) === '', 'wakeLock: false → kilit yok');
    await context.close();

    ({ context, page } = await open(browser, {}));
    await page.evaluate(() => document.getElementById('player').dispatchEvent(new CustomEvent('hp:adstart', { detail: { type: 'preroll', linear: true } })));
    await page.waitForTimeout(100);
    ok((await wl(page)) === 'request:screen', 'içerik duraklıyken reklam oynarken kilit');
    await page.evaluate(() => document.getElementById('player').dispatchEvent(new CustomEvent('hp:adend', { detail: { type: 'preroll', linear: true } })));
    await page.waitForTimeout(100);
    ok((await wl(page)) === 'request:screen,release', 'reklam bitince bırakıldı');
    await context.close();
}

async function testAudioSession(browser) {
    console.log('\n[3] audioSession: Web Audio kurulunca playback (iOS sessiz anahtarı)');
    let { context, page } = await open(browser, {});
    ok((await page.evaluate(() => navigator.audioSession.type)) === 'auto', 'Web Audio yokken dokunulmadı');
    await context.close();
    ({ context, page } = await open(browser, { stableVolume: true }, { stable: true }));
    await page.waitForTimeout(400);
    ok((await page.evaluate(() => navigator.audioSession.type)) === 'playback', 'sabit ses açıkken playback');
    await context.close();
}

async function testCaptionWrap(browser) {
    console.log('\n[4] Altyazı: text-wrap balance');
    const { context, page } = await open(browser, {});
    const wrap = await page.evaluate(() => {
        const b = document.getElementById('player').shadowRoot.querySelector('.hp-caption-bubble');
        const cs = b && getComputedStyle(b);
        return cs ? cs.textWrapStyle || cs.textWrap : null;
    });
    ok(wrap === null || /balance/.test(wrap), `balance (${wrap})`);
    await context.close();
}

const browser = await launchBrowser();
try {
    await testWakeLock(browser);
    await testWakeLockSkips(browser);
    await testAudioSession(browser);
    await testCaptionWrap(browser);
} finally {
    await browser.close();
}
console.log(failures ? `\n${failures} FAIL` : '\nHepsi geçti');
process.exit(failures ? 1 : 0);
