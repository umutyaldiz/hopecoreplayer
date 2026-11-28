// HopeCorePlayer — bağlantı koptu ekranı (options.reconnect): canlı HLS (sahte kayan liste), çevrimdışı / sunucu hatası / vazgeçme.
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

const T0 = Date.now();
/** Kayan canlı liste: 4 sn'lik iki parça sırayla tekrar eder (her parça süreksizlik). */
function livePlaylist() {
    const seq = Math.floor((Date.now() - T0) / 4000);
    const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:4', `#EXT-X-MEDIA-SEQUENCE:${seq}`, `#EXT-X-DISCONTINUITY-SEQUENCE:${seq}`];
    for (let i = 0; i < 4; i++) lines.push('#EXT-X-DISCONTINUITY', '#EXTINF:4.000,', `/hls/240p/seg00${(seq + i) % 2}.ts`);
    return lines.join('\n') + '\n';
}

/** `block.on` true iken canlı liste isteği düşürülür (sunucu gitti). */
async function open(browser, reconnect, block = { on: false }) {
    const context = await browser.newContext({ viewport: { width: 800, height: 450 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.__errors = errors;
    await page.route('**/live/index.m3u8', (route) => (block.on ? route.abort('connectionrefused') : route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: livePlaylist() })));
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    await page.evaluate((reconnect) => {
        window.__ev = [];
        window.__err = 0;
        const el = document.getElementById('player');
        el.addEventListener('hp:reconnect', (e) => window.__ev.push(e.detail.state));
        el.addEventListener('hp:error', () => window.__err++);
        el.options = { src: '/live/index.m3u8', muted: true, autoplay: true, ...(reconnect === undefined ? {} : { reconnect }) };
    }, reconnect);
    await page.waitForFunction(() => {
        const v = document.getElementById('player').shadowRoot.querySelector('video');
        return v.duration === Infinity && !v.paused && v.currentTime > 0.3;
    }, null, { timeout: 20000 });
    page.__context = context;
    return page;
}

const state = (page) =>
    page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const r = root.querySelector('[part="reconnect"]');
        const err = root.querySelector('[part="error-screen"]');
        const v = root.querySelector('video');
        return {
            mounted: !!r,
            visible: !!r?.hasAttribute('data-visible'),
            state: r?.dataset.state ?? null,
            title: r?.querySelector('.hp-reconnect-title')?.textContent ?? null,
            text: r?.querySelector('.hp-reconnect-text')?.textContent ?? null,
            now: r ? !r.querySelector('.hp-reconnect-now').hidden : false,
            error: !!err?.hasAttribute('data-visible'),
            playing: !v.paused && v.readyState >= 3,
            events: window.__ev,
            hpError: window.__err,
        };
    });
const until = (page, fn, timeout = 15000, arg = null) => page.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => false);
const shown = (page, s) =>
    until(page, (s) => document.getElementById('player').shadowRoot.querySelector(`[part="reconnect"][data-visible][data-state="${s}"]`), 15000, s);

async function testOffline(browser) {
    console.log('\n[1] Canlı yayında internet gidince "İnternet bağlantısı yok"; gelince otomatik yeniden bağlanıp oynuyor');
    const page = await open(browser);
    try {
        await until(page, () => !!document.getElementById('player').shadowRoot.querySelector('[part="reconnect"]'), 10000);
        let s = await state(page);
        ok(s.mounted && !s.visible, 'canlı anlaşılınca parça yüklendi, ekran gizli');
        await page.__context.setOffline(true);
        await page.waitForTimeout(400);
        const soft = await page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            return { toast: root.querySelector('.hp-plugin-toast[data-visible]')?.textContent ?? null, screen: root.querySelector('[part="reconnect"]').hasAttribute('data-visible'), playing: !root.querySelector('video').paused };
        });
        ok(soft.toast === 'İnternet bağlantısı yok' && !soft.screen && soft.playing, `tampon varken önce yalnızca bildirim, video oynuyor (${JSON.stringify(soft)})`);
        ok(await until(page, () => document.getElementById('player').shadowRoot.querySelector('[part="reconnect"][data-visible][data-state="offline"]'), 30000), 'tampon bitince çevrimdışı ekranı açıldı');
        const early = await page.evaluate(() => window.__ev.includes('restored'));
        ok(!early, 'çevrimdışıyken "yeniden bağlandı" denmedi');
        s = await state(page);
        ok(s.title === 'İnternet bağlantısı yok' && s.text === 'Bağlantı gelince canlı yayına dönülecek.', `metin: "${s.title}" — "${s.text}"`);
        await page.waitForTimeout(3000);
        s = await state(page);
        ok(s.visible && !s.error && s.hpError === 0, 'hata ekranı ve hp:error yok');
        await page.__context.setOffline(false);
        const back = await until(page, () => {
            const root = document.getElementById('player').shadowRoot;
            const v = root.querySelector('video');
            return !root.querySelector('[part="reconnect"]').hasAttribute('data-visible') && !v.paused && v.readyState >= 3;
        }, 20000);
        s = await state(page);
        ok(back, `bağlantı gelince oynuyor (${JSON.stringify(s.events)})`);
        ok(s.events[0] === 'lost' && s.events.includes('offline') && s.events.at(-1) === 'restored', 'olay sırası lost → offline → … → restored');
        const toast = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-plugin-toast')?.textContent);
        ok(toast === 'Canlı yayına dönüldü', `bildirim: "${toast}"`);
        ok(!page.__errors.length, `sayfa hatası yok ${JSON.stringify(page.__errors)}`);
    } finally {
        await page.__context.close();
    }
}

async function testServerDown(browser) {
    console.log('\n[2] Sunucu yanıt vermiyor (çevrimiçi): geri sayım + "Şimdi dene"; sunucu dönünce düğmeyle bağlanıyor');
    const block = { on: false };
    const page = await open(browser, { initialDelay: 6, maxDelay: 6 }, block);
    try {
        block.on = true;
        ok(await shown(page, 'waiting'), 'ağ hatası → bekleme ekranı');
        let s = await state(page);
        ok(s.title === 'Canlı yayın kesildi' && /^\d+ sn içinde canlı yayına dönülecek$/.test(s.text) && s.now, `geri sayım: "${s.text}", Şimdi dene görünür`);
        ok(!s.error && s.hpError === 0, 'hata ekranı yok');
        block.on = false;
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-reconnect-now').click());
        const back = await until(page, () => {
            const root = document.getElementById('player').shadowRoot;
            const v = root.querySelector('video');
            return !root.querySelector('[part="reconnect"]').hasAttribute('data-visible') && !v.paused && v.readyState >= 3;
        }, 20000);
        s = await state(page);
        ok(back && s.events.includes('retry') && s.events.at(-1) === 'restored', `Şimdi dene → yeniden bağlandı (${JSON.stringify(s.events)})`);
    } finally {
        await page.__context.close();
    }
}

async function testGiveUp(browser) {
    console.log('\n[3] maxAttempts dolunca normal hata ekranı ve hp:reconnect failed; reconnect: false → doğrudan hata ekranı');
    const block = { on: false };
    const page = await open(browser, { maxAttempts: 2, initialDelay: 0.5, maxDelay: 1 }, block);
    try {
        block.on = true;
        const failed = await until(page, () => document.getElementById('player').shadowRoot.querySelector('[part="error-screen"][data-visible]'), 40000);
        const s = await state(page);
        ok(failed && s.events.includes('failed') && !s.visible && s.hpError === 1, `vazgeçildi → hata ekranı (${JSON.stringify(s.events)}, hp:error ${s.hpError})`);
    } finally {
        await page.__context.close();
    }
    const block2 = { on: false };
    const p2 = await open(browser, false, block2);
    try {
        block2.on = true;
        const err = await until(p2, () => document.getElementById('player').shadowRoot.querySelector('[part="error-screen"][data-visible]'), 40000);
        const s = await state(p2);
        ok(err && !s.mounted, 'reconnect: false → parça yok, hata ekranı');
    } finally {
        await p2.__context.close();
    }
}

async function testVodUntouched(browser) {
    console.log('\n[4] Normal videoda (VOD) varsayılan olarak devreye girmiyor');
    const context = await browser.newContext();
    const page = await context.newPage();
    const chunks = [];
    page.on('request', (r) => /reconnect/i.test(r.url()) && chunks.push(r.url()));
    try {
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.evaluate(() => {
            document.getElementById('player').options = { src: '/sample-30s.mp4', muted: true };
        });
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1);
        await context.setOffline(true);
        await page.waitForTimeout(600);
        const s = await page.evaluate(() => !!document.getElementById('player').shadowRoot.querySelector('[part="reconnect"]'));
        ok(!s && chunks.length === 0, 'reconnect parçası indirilmedi, ekran yok');
    } finally {
        await context.close();
    }
}

const browser = await launchBrowser({ autoplay: true });
try {
    await testOffline(browser);
    await testServerDown(browser);
    await testGiveUp(browser);
    await testVodUntouched(browser);
} finally {
    await browser.close();
}
console.log(failures ? `\n${failures} hata` : '\nTümü geçti');
process.exit(failures ? 1 : 0);
