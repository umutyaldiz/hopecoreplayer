// HopeCorePlayer — reklam engelleyici ekranı (adblockDetector): ağ / yem öğe algılama, duvar, tekrar dene, yenile, geçiş, sıfır etki.
import { BROWSER, launchBrowser } from './_browser.mjs';

const BASE = `http://localhost:${process.env.HOPE_TEST_PORT ?? 5183}`;
const PROBE = /pagead2\.googlesyndication\.com/;
let failures = 0;
const ok = (cond, msg) => {
    if (cond) console.log(`  OK  ${msg}`);
    else {
        console.log(`  FAIL ${msg}`);
        failures++;
    }
};

/** Eklenti gizleme kuralı: sayfaya EasyList benzeri stil. */
function COSMETIC() {
    const add = () => {
        const s = document.createElement('style');
        s.textContent = '.adsbox, .pub_300x250 { display: none !important; }';
        document.head.appendChild(s);
    };
    if (document.head) add();
    else document.addEventListener('DOMContentLoaded', add);
}

/**
 * Yeni bağlam; ağ denemesi hiçbir zaman gerçek Google'a gitmez: `block` → engellendi, aksi halde boş 200.
 * `opts.cosmetic`: yem öğe gizlenir; `opts.ua`: tarayıcı kimliği.
 */
async function open(browser, query = '?feature=adblock', opts = {}) {
    const context = await browser.newContext({ viewport: { width: opts.width ?? 960, height: opts.height ?? 560 }, ...(opts.ua ? { userAgent: opts.ua } : {}) });
    const net = { block: !!opts.block, hits: 0 };
    await context.route(PROBE, (route) => {
        net.hits++;
        return net.block ? route.abort('blockedbyclient') : route.fulfill({ status: 200, body: '' });
    });
    const page = await context.newPage();
    page.__net = net;
    page.__errors = [];
    page.__chunks = [];
    page.on('pageerror', (e) => page.__errors.push(String(e)));
    page.on('request', (r) => /adblock/i.test(r.url()) && page.__chunks.push(r.url()));
    if (opts.cosmetic) await page.addInitScript(COSMETIC);
    await page.addInitScript(() => {
        window.__ev = [];
        document.addEventListener('hp:adblock', (e) => window.__ev.push(e.detail), true);
    });
    await page.goto(`${BASE}/${query}`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    if (opts.setup) await page.evaluate(opts.setup);
    await page.waitForTimeout(opts.wait ?? 900);
    return page;
}

const state = (page) =>
    page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const v = root.querySelector('video');
        const wall = root.querySelector('[part="adblock"]');
        return {
            wall: !!wall,
            wallState: wall?.dataset.state ?? null,
            styled: wall ? getComputedStyle(wall).position === 'absolute' && getComputedStyle(wall).zIndex === '46' : false,
            title: wall?.querySelector('.hp-ab-title')?.textContent ?? null,
            steps: wall ? [...wall.querySelectorAll('.hp-ab-steps li')].map((li) => li.textContent) : [],
            stepsShown: wall?.querySelector('.hp-ab-steps') ? getComputedStyle(wall.querySelector('.hp-ab-steps')).display !== 'none' : false,
            status: wall?.querySelector('.hp-ab-status')?.textContent ?? '',
            skip: !!wall?.querySelector('.hp-ab-skip'),
            focus: root.activeElement?.className ?? '',
            src: v.currentSrc || v.getAttribute('src') || '',
            paused: v.paused,
            bait: document.querySelectorAll('.adsbox').length,
            events: window.__ev.map((e) => `${e.state}${e.method ? ':' + e.method : ''}`),
            last: window.__ev.at(-1) ?? null,
        };
    });

const click = (page, sel) => page.locator(`hope-player ${sel}`).click();
const gone = (page) => page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('[part="adblock"]'), null, { timeout: 4000 });

async function testClear(browser) {
    console.log('\n[1] Engelleyici yok: ekran çıkmıyor, kaynak yükleniyor, yem öğe kalmıyor');
    const page = await open(browser);
    try {
        // İlk açılışta parça soğuk yüklenir; yük altında sonucu bekle
        await page
            .waitForFunction(
                () => {
                    const v = document.getElementById('player').shadowRoot.querySelector('video');
                    return window.__ev.length > 0 && (v.currentSrc || v.getAttribute('src'));
                },
                null,
                { timeout: 6000 },
            )
            .catch(() => {});
        const s = await state(page);
        ok(!s.wall, 'ekran yok');
        ok(s.src.includes('sample.mp4'), `kaynak yüklendi (${s.src.split('/').pop()})`);
        ok(JSON.stringify(s.events) === '["clear"]', `hp:adblock ${JSON.stringify(s.events)}`);
        ok(page.__net.hits === 1, `tek ağ denemesi (${page.__net.hits})`);
        await page.waitForTimeout(1500);
        const late = await state(page);
        ok(!late.wall, 'geç kontrol de temiz');
        ok(late.bait === 0, 'yem öğe kaldırıldı');
        ok(page.__errors.length === 0, `sayfa hatası yok ${JSON.stringify(page.__errors)}`);
    } finally {
        await page.context().close();
    }
}

async function testNetworkBlocked(browser) {
    console.log('\n[2] Ağ engeli (Opera / Brave gibi): duvar açılır, kaynak yüklenmez, kontroller gizli');
    const page = await open(browser, '?feature=adblock', { block: true });
    try {
        const s = await state(page);
        ok(s.wall && s.styled, 'stilli ekran açıldı');
        ok(s.title === 'Reklam engelleyici algılandı', `başlık "${s.title}"`);
        ok(s.steps.length === 3 && s.stepsShown, `3 adım (${s.steps[0]?.slice(0, 40)}…)`);
        ok(!s.src, `kaynak yüklenmedi ("${s.src}")`);
        ok(!s.skip, 'varsayılan: "Yine de devam et" yok');
        ok(s.focus.includes('primary'), `odak "Sayfayı yenile"de (${s.focus})`);
        const expected = { chromium: 'chrome', firefox: 'firefox', webkit: 'safari' }[BROWSER];
        ok(s.last?.state === 'detected' && s.last.method === 'network' && s.last.browser === expected, `olay ${JSON.stringify(s.last)}`);
        await page.keyboard.press('k');
        await page.waitForTimeout(200);
        ok((await state(page)).paused, 'K kısayolu oynatmadı');
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play().catch(() => {}));
        await page.waitForTimeout(200);
        ok((await state(page)).paused, 'play() duvar varken duraklatıldı');
    } finally {
        await page.context().close();
    }
}

async function testElementBlocked(browser) {
    console.log('\n[3] Eklenti gizleme kuralı: yem öğe gizlenince algılanır');
    const page = await open(browser, '?feature=adblock', { cosmetic: true });
    try {
        const s = await state(page);
        ok(s.wall && s.last?.method === 'element', `ekran (${s.last?.method})`);
        ok(s.bait === 0, 'yem öğe kaldırıldı');
    } finally {
        await page.context().close();
    }
}

async function testRecheck(browser) {
    console.log('\n[4] "Kapattım, tekrar dene": hâlâ engelli → uyarı; kapatılınca yenilemeden geçer ve kaynak yüklenir');
    const page = await open(browser, '?feature=adblock', { block: true });
    try {
        await click(page, '.hp-ab-btn:not(.primary)');
        await page.waitForTimeout(150);
        let s = await state(page);
        ok(s.status === 'Kontrol ediliyor…', `bekleme metni "${s.status}"`);
        await page.waitForTimeout(900);
        s = await state(page);
        ok(s.wall && s.status.startsWith('Engelleyici hâlâ açık'), `hâlâ engelli: "${s.status}"`);
        page.__net.block = false;
        await click(page, '.hp-ab-btn:not(.primary)');
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('[part="adblock"]')?.dataset.state === 'out', null, { timeout: 3000 });
        s = await state(page);
        ok(s.title === 'Teşekkürler, iyi seyirler!', `teşekkür "${s.title}"`);
        await gone(page);
        await page.waitForTimeout(300);
        s = await state(page);
        ok(!s.wall && s.src.includes('sample.mp4'), 'ekran kalktı, kaynak yüklendi');
        ok(s.events.join() === 'detected:network,resolved', `olaylar ${s.events.join()}`);
    } finally {
        await page.context().close();
    }
}

async function testReload(browser) {
    console.log('\n[5] "Sayfayı yenile": reload olayı, sayfa yenilenir; kapatılmışsa temiz açılır');
    const page = await open(browser, '?feature=adblock', { block: true });
    try {
        const before = await page.evaluate(() => performance.timeOrigin);
        await page.evaluate(() => document.addEventListener('hp:adblock', (e) => sessionStorage.setItem('ab-ev', e.detail.state), true));
        page.__net.block = false;
        await click(page, '.hp-ab-btn.primary');
        await page.waitForFunction((t) => performance.timeOrigin !== t, before, { timeout: 5000 });
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.waitForTimeout(900);
        ok((await page.evaluate(() => sessionStorage.getItem('ab-ev'))) === 'reload', 'reload olayı yenilemeden önce geldi');
        const s = await state(page);
        ok(!s.wall && s.src.includes('sample.mp4'), 'yenilendi; engelleyici kapalı → doğrudan oynatıcı');
    } finally {
        await page.context().close();
    }
}

async function testDismiss(browser) {
    console.log('\n[6] dismissible: "Yine de devam et" → geçer; aynı sekmede tekrar sorulmaz, ağ denemesi de yapılmaz');
    const page = await open(browser, '?feature=adblock&adblock=dismiss', { block: true });
    try {
        let s = await state(page);
        ok(s.wall && s.skip, '"Yine de devam et" görünüyor');
        await click(page, '.hp-ab-skip');
        await gone(page);
        s = await state(page);
        ok(s.src.includes('sample.mp4') && s.last?.state === 'dismissed', `geçti (${s.last?.state})`);
        const hits = page.__net.hits;
        await page.reload();
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.waitForTimeout(700);
        s = await state(page);
        ok(!s.wall && s.last?.state === 'skipped', `yenilemede sorulmadı (${s.last?.state})`);
        ok(page.__net.hits === hits, 'yeni ağ denemesi yok');
    } finally {
        await page.context().close();
    }
}

async function testLate(browser) {
    console.log('\n[7] Gizleme kuralı geç gelirse (oynatma başlamışken) ekran açılır, video durur');
    const page = await open(browser, '?feature=adblock', { wait: 200 });
    try {
        await page.waitForFunction(() => window.__ev.some((e) => e.state === 'clear'), null, { timeout: 4000 });
        await page.evaluate(() => {
            const s = document.createElement('style');
            s.textContent = '.adsbox { display: none !important; }';
            document.head.appendChild(s);
            document.getElementById('player').shadowRoot.querySelector('video').play().catch(() => {});
        });
        await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="adblock"]'), null, { timeout: 4000 });
        await page.waitForTimeout(200);
        const s = await state(page);
        ok(s.wall && s.paused, 'geç algılandı, video duraklatıldı');
        ok(s.events.join() === 'clear,detected:element', `olaylar ${s.events.join()}`);
    } finally {
        await page.context().close();
    }
}

async function testOptions(browser) {
    console.log('\n[8] Seçenekler: skip, network: false, özel metin / adımlar, onDetect');
    let page;
    try {
        page = await open(browser, '?', {
            block: true,
            setup: () => {
                const el = document.getElementById('player');
                el.options = { ...el.options, adblockDetector: { skip: () => Promise.resolve(true) } };
            },
        });
        let s = await state(page);
        ok(!s.wall && s.last?.state === 'skipped' && page.__net.hits === 0, `skip → kontrol yok (${s.last?.state}, ${page.__net.hits} istek)`);
        await page.context().close();

        page = await open(browser, '?', {
            block: true,
            setup: () => {
                const el = document.getElementById('player');
                el.options = { ...el.options, adblockDetector: { network: false } };
            },
        });
        s = await state(page);
        ok(!s.wall && page.__net.hits === 0 && s.last?.state === 'clear', 'network: false → istek yok, yalnızca yem öğe');
        await page.context().close();

        page = await open(browser, '?', {
            block: true,
            setup: () => {
                window.__det = [];
                const el = document.getElementById('player');
                el.options = {
                    ...el.options,
                    adblockDetector: { title: 'Lütfen bizi destekleyin', text: 'Özel metin', steps: ['Bir', 'İki'], note: 'Not', onDetect: (r) => window.__det.push(r) },
                };
            },
        });
        s = await state(page);
        const det = await page.evaluate(() => window.__det);
        ok(s.title === 'Lütfen bizi destekleyin' && s.steps.join() === 'Bir,İki', `özel başlık / adımlar (${s.steps.join()})`);
        ok(det.length === 1 && det[0].blocked && det[0].method === 'network', `onDetect ${JSON.stringify(det[0])}`);
    } finally {
        await page.context().close();
    }
}

async function testBrowsersAndLayout(browser) {
    console.log('\n[9] Tarayıcıya göre adımlar; İngilizce; küçük player\'da adımlar gizli');
    const OPERA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/116.0.0.0';
    const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
    let page = await open(browser, '?feature=adblock', { block: true, ua: OPERA });
    try {
        let s = await state(page);
        ok(s.last?.browser === 'opera' && s.steps[0].includes('kalkan'), `Opera: "${s.steps[0]}"`);
        await page.context().close();
        page = await open(browser, '?feature=adblock', { block: true, ua: IPHONE });
        s = await state(page);
        ok(s.last?.browser === 'ios' && s.steps[1].includes('İçerik Engelleyicilerini Kapat'), `iPhone: "${s.steps[1]}"`);
        await page.context().close();
        // Eklenti adımları her motorda aynı olsun diye Chrome kimliği
        const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
        page = await open(browser, '?feature=adblock', { block: true, ua: CHROME });
        await page.evaluate(() => {
            const el = document.getElementById('player');
            el.options = { ...el.options, locale: 'en' };
        });
        await page.waitForTimeout(400);
        s = await state(page);
        ok(s.title === 'Ad blocker detected' && s.steps[1].startsWith('Choose "Pause'), `İngilizce: "${s.title}"`);
        await page.context().close();
        page = await open(browser, '?feature=adblock', { block: true, width: 360, height: 220 });
        s = await state(page);
        const fit = await page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const area = root.querySelector('[part="adblock"]').getBoundingClientRect();
            const card = root.querySelector('.hp-ab-card').getBoundingClientRect();
            return { fits: card.width <= area.width + 0.5 && card.height <= area.height + 0.5, w: Math.round(card.width), h: Math.round(card.height), aw: Math.round(area.width), ah: Math.round(area.height) };
        });
        ok(s.wall && !s.stepsShown, 'küçük player: adımlar gizli');
        ok(fit.fits, `kart sığıyor ${JSON.stringify(fit)}`);
    } finally {
        await page.context().close();
    }
}

async function testUnused(browser) {
    console.log('\n[10] Kullanılmazsa sıfır etki: chunk inmiyor, ağ denemesi yok, olay yok');
    const page = await open(browser, '?', { block: true });
    try {
        const s = await state(page);
        ok(!s.wall && s.events.length === 0, 'ekran ve olay yok');
        ok(page.__net.hits === 0, `ağ denemesi yok (${page.__net.hits})`);
        ok(page.__chunks.length === 0, `adblock chunk'ı inmedi ${JSON.stringify(page.__chunks)}`);
        ok(s.src.includes('sample.mp4'), 'oynatıcı normal');
    } finally {
        await page.context().close();
    }
}

(async () => {
    const browser = await launchBrowser();
    try {
        await testClear(browser);
        await testNetworkBlocked(browser);
        await testElementBlocked(browser);
        await testRecheck(browser);
        await testReload(browser);
        await testDismiss(browser);
        await testLate(browser);
        await testOptions(browser);
        await testBrowsersAndLayout(browser);
        await testUnused(browser);
    } finally {
        await browser.close();
    }
    console.log(`\n${failures === 0 ? 'TÜM TESTLER GEÇTİ' : `${failures} TEST BAŞARISIZ`}`);
    process.exit(failures === 0 ? 0 : 1);
})();
