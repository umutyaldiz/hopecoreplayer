// Outstream: içeriksiz, yalnızca reklam oynatan alan (IMA mock'lu).
// Çalıştırmadan önce playground dev server açık olmalı (HOPE_TEST_PORT, varsayılan 5183).
import { launchBrowser } from './_browser.mjs';
import { readFileSync } from 'fs';

const BASE = `http://localhost:${process.env.HOPE_TEST_PORT ?? 5183}`;
const MOCK_IMA = readFileSync(new URL('./_mock-ima.js', import.meta.url), 'utf8');
const MOCK_PBJS = readFileSync(new URL('./_mock-pbjs.js', import.meta.url), 'utf8');
let failures = 0;
const ok = (cond, msg) => {
    if (cond) console.log(`  OK  ${msg}`);
    else {
        console.log(`  FAIL ${msg}`);
        failures++;
    }
};

/** Uzun bir makale, ortasında outstream player; olaylar window.__os'a yazılır. */
async function setup(browser, options, { attr, pbjs } = {}) {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(MOCK_IMA);
    if (pbjs) await page.addInitScript(MOCK_PBJS);
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => !!customElements.get('hope-player'));
    await page.evaluate(
        ({ options, attr }) => {
            document.body.innerHTML = '';
            const filler = (h) => Object.assign(document.createElement('div'), { style: `height:${h}px` });
            document.body.append(filler(2400));
            const p = document.createElement('hope-player');
            p.id = 'os';
            p.style.width = '640px';
            window.__os = [];
            for (const ev of ['hp:outstream', 'hp:adstart', 'hp:adend', 'hp:sticky']) p.addEventListener(ev, (e) => window.__os.push({ ev, ...e.detail }));
            if (attr) p.setAttribute('outstream', attr);
            else p.options = options;
            document.body.append(p, filler(2400));
        },
        { options, attr }
    );
    return { page, errors };
}

const height = (page) => page.evaluate(() => document.getElementById('os').getBoundingClientRect().height);
const log = (page) => page.evaluate(() => window.__adsLog.map((e) => e.ev));
const states = (page) => page.evaluate(() => window.__os.map((e) => (e.ev === 'hp:outstream' ? e.state : `${e.ev}:${e.type}`)));
const scrollTo = (page, y) => page.evaluate((y) => window.scrollTo(0, y), y);
/** Player'ı görünür alanın ortasına getirir. */
// WebKit yükte kaydırma konumunu düzen değişince kaçırabiliyor: ortada görünene kadar yeniden kaydırılır.
const scrollIntoView = (page) =>
    page.waitForFunction(
        () => {
            const el = document.getElementById('os');
            const r = el.getBoundingClientRect();
            if (r.top >= 0 && r.bottom <= innerHeight && Math.abs(r.top + r.height / 2 - innerHeight / 2) < 60) return true;
            el.scrollIntoView({ block: 'center' });
            return false;
        },
        null,
        { polling: 100, timeout: 5000 }
    );
/** Koşul sağlanana kadar bekler (en çok 3 sn); sağlanmazsa ardından gelen ok() düşer. */
const until = (page, fn) => page.waitForFunction(fn, null, { timeout: 3000 }).catch(() => {});
const loadManager = (page) =>
    page.evaluate(() => {
        const loader = window.__mockIma.adsLoaderInstances.at(-1);
        const mgr = new window.google.ima.AdsManager();
        window.__mgr = mgr;
        loader.dispatch('adsManagerLoaded', new window.google.ima.AdsManagerLoadedEvent(mgr));
    });
const mgrEvent = (page, type) => page.evaluate((t) => window.__mgr.dispatch(t, new window.google.ima.AdEvent(t)), type);

async function testFlow(browser) {
    console.log('\n[1] Akış: geç istek → dolum → açılma → görünürken başlama → duraklama → bitince kapanma');
    const { page, errors } = await setup(browser, { outstream: { adTag: 'https://example.com/vast/os', closeAfter: 0.3, custParams: { bolum: 'haber' } } });
    try {
        await page.waitForTimeout(600);
        ok((await log(page)).filter((e) => e === 'requestAds').length === 0, 'ekrandan uzakken istek yok');
        ok((await height(page)) === 0, 'başta yükseklik 0');
        const bar = await page.evaluate(() => {
            // Kendisi ya da bir atası gizliyse (opacity 0 / visibility / display) görünmez.
            for (let el = document.getElementById('os').shadowRoot.querySelector('[part="control-bar"]'); el && el.nodeType === 1; el = el.parentNode) {
                const cs = getComputedStyle(el);
                if (cs.opacity === '0' || cs.visibility === 'hidden' || cs.display === 'none') return false;
            }
            return true;
        });
        ok(!bar, 'kontrol çubuğu görünmüyor');

        await scrollTo(page, 1500);
        await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'requestAds'), null, { timeout: 5000 }).catch(() => {});
        const req = await page.evaluate(() => ({ url: window.__lastRequest?.adTagUrl ?? '', auto: window.__lastRequest?.adWillAutoPlay, muted: window.__lastRequest?.adWillPlayMuted, w: window.__lastRequest?.linearAdSlotWidth, h: window.__lastRequest?.linearAdSlotHeight }));
        ok(req.url.startsWith('https://example.com/vast/os'), `ekrana yaklaşınca istek (${req.url.slice(0, 40)})`);
        ok(decodeURIComponent(req.url).includes('bolum=haber'), 'custParams eklendi');
        ok(req.auto === true && req.muted === true, 'sessiz otomatik oynatma bildirildi');
        ok(req.w === 640 && req.h === 360, `16:9 reklam yuvası (${req.w}×${req.h})`);
        ok(await page.evaluate(() => window.__adsLog.some((e) => e.ev === 'setVpaidMode' && e.v === 1) && !window.__adsLog.some((e) => e.ev === 'setVpaidMode' && e.v === 2)), 'setVpaidMode(ENABLED), INSECURE yok');
        ok((await log(page)).includes('displayContainer.initialize'), 'AdDisplayContainer.initialize');

        await loadManager(page);
        await page.waitForTimeout(600);
        ok(Math.round(await height(page)) === 360, `dolunca açıldı (${await height(page)})`);
        ok((await states(page)).includes('fill'), 'hp:outstream fill');
        let l = await log(page);
        ok(l.includes('adsManager.init'), 'adsManager.init');
        ok(!l.includes('adsManager.start'), 'görünür değilken başlamadı');

        await scrollIntoView(page);
        await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'adsManager.start'), null, { timeout: 3000 }).catch(() => {});
        ok((await log(page)).includes('adsManager.start'), 'görünür olunca başladı');
        await page.evaluate(() => (window.__mgr.getRemainingTime = () => 7));
        // Kapatma düğmesi başlangıçta yok — toolbar beklemesinden önce bakılır (yükte closeAfter dolabiliyor).
        const closeAtStart = await page.evaluate(() => {
            window.__mgr.dispatch('started', new window.google.ima.AdEvent('started'));
            return !document.getElementById('os').shadowRoot.querySelector('.hp-os-close').hidden;
        });
        // Toolbar solarak gelir; yavaş WebKit'te sabit süre yetmiyor.
        await until(page, () => {
            for (let el = document.getElementById('os').shadowRoot.querySelector('[part="control-bar"]'); el && el.nodeType === 1; el = el.parentNode) {
                const cs = getComputedStyle(el);
                if (cs.opacity === '0' || cs.visibility === 'hidden' || cs.display === 'none') return false;
            }
            return true;
        });
        const ui = await page.evaluate(() => {
            const host = document.getElementById('os');
            const r = host.shadowRoot;
            let barVisible = true;
            for (let el = r.querySelector('[part="control-bar"]'); el && el.nodeType === 1; el = el.parentNode) {
                const cs = getComputedStyle(el);
                if (cs.opacity === '0' || cs.visibility === 'hidden' || cs.display === 'none') barVisible = false;
            }
            return {
                barVisible,
                info: r.querySelector('[part="ad-countdown"]').textContent,
                oldBadges: !!r.querySelector('.hp-os-ui, .hp-os-label, .hp-os-mute'),
                dataAd: host.hasAttribute('data-ad'),
                state: host.state.get().ad,
            };
        });
        ok(ui.barVisible, 'reklam oynarken toolbar reklam modunda görünür');
        ok(/0:07/.test(ui.info), `toolbar'da reklam geri sayımı (${ui.info})`);
        ok(!ui.oldBadges, 'ayrı ses / süre rozeti yok');
        ok(ui.dataAd, 'host data-ad (reklam katmanı stilleri)');
        ok(!closeAtStart, 'kapatma düğmesi henüz yok');
        ok(ui.state?.type === 'outstream', `player.state.ad = outstream (${JSON.stringify(ui.state)})`);
        await until(page, () => !document.getElementById('os').shadowRoot.querySelector('.hp-os-close').hidden);
        ok(await page.evaluate(() => !document.getElementById('os').shadowRoot.querySelector('.hp-os-close').hidden), 'closeAfter sonra kapatma düğmesi');

        // Toolbar: ses ve oynat / duraklat reklama gider.
        await page.evaluate(() => document.getElementById('os').shadowRoot.querySelector('[part="volume-button"]').click());
        ok(await page.evaluate(() => window.__adsLog.some((e) => e.ev === 'adsManager.setVolume' && e.v > 0)), 'toolbar ses düğmesi reklamın sesini açtı');
        await page.evaluate(() => document.getElementById('os').shadowRoot.querySelector('[part="play-pause-button"]').click());
        ok((await log(page)).includes('adsManager.pause'), 'toolbar duraklat → reklam durdu');
        await scrollTo(page, 0);
        await page.waitForTimeout(300);
        await scrollIntoView(page);
        await page.waitForTimeout(400);
        ok(!(await log(page)).includes('adsManager.resume'), 'kullanıcı duraklattıysa geri gelince kendiliğinden başlamıyor');
        await page.evaluate(() => document.getElementById('os').shadowRoot.querySelector('[part="play-pause-button"]').click());
        ok((await log(page)).includes('adsManager.resume'), 'toolbar oynat → reklam devam');
        await page.evaluate(() => (window.__adsLog.length = 0));

        await scrollTo(page, 0);
        await until(page, () => window.__adsLog.some((e) => e.ev === 'adsManager.pause'));
        ok((await log(page)).includes('adsManager.pause') && (await states(page)).includes('pause'), 'ekrandan çıkınca duraklıyor');
        await scrollIntoView(page);
        await until(page, () => window.__adsLog.some((e) => e.ev === 'adsManager.resume'));
        ok((await log(page)).includes('adsManager.resume') && (await states(page)).includes('resume'), 'geri gelince devam ediyor');

        await mgrEvent(page, 'allAdsCompleted');
        await until(page, () => document.getElementById('os').getBoundingClientRect().height === 0);
        ok((await height(page)) === 0, 'bitince kapandı');
        const after = await page.evaluate(() => {
            const host = document.getElementById('os');
            return { dataAd: host.hasAttribute('data-ad'), info: getComputedStyle(host.shadowRoot.querySelector('[part="ad-countdown"]')).display };
        });
        ok(!after.dataAd && after.info === 'none', 'bitince toolbar reklam modundan çıktı');
        const s = await states(page);
        ok(s.includes('complete') && s.includes('hp:adstart:outstream') && s.includes('hp:adend:outstream'), `olaylar: ${s.join(',')}`);
        // Yönetici alan kapandıktan sonra kaldırılır.
        await until(page, () => window.__adsLog.some((e) => e.ev === 'adsManager.destroy'));
        ok((await log(page)).includes('adsManager.destroy'), 'reklam yöneticisi kaldırıldı');
        ok(errors.length === 0, `sayfa hatası yok ${errors.join(' | ')}`);
    } finally {
        await page.close();
    }
}

async function testFallbackNoFill(browser) {
    console.log('\n[2] Yedek tag zinciri → hiçbiri dolmazsa alan hiç açılmaz');
    const { page, errors } = await setup(browser, { outstream: { adTag: ['https://example.com/vast/a', 'https://example.com/vast/b'] } });
    try {
        await scrollIntoView(page);
        await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'requestAds'), null, { timeout: 5000 });
        await page.evaluate(() => window.__mockIma.adsLoaderInstances.at(-1).dispatch('adError', new window.google.ima.AdErrorEvent('boş VAST')));
        const urls = await page.evaluate(() => window.__adsLog.filter((e) => e.ev === 'requestAds').map((e) => e.adTagUrl));
        ok(urls.length === 2 && urls[1].startsWith('https://example.com/vast/b'), 'ilk tag dolmayınca ikincisi istendi');
        await page.evaluate(() => window.__mockIma.adsLoaderInstances.at(-1).dispatch('adError', new window.google.ima.AdErrorEvent('boş VAST')));
        await page.waitForTimeout(600);
        ok((await states(page)).includes('nofill'), 'hp:outstream nofill');
        ok((await height(page)) === 0, 'alan hiç açılmadı');
        ok(errors.length === 0, 'sayfa hatası yok');
    } finally {
        await page.close();
    }
}

async function testReserveAndClose(browser) {
    console.log('\n[3] reserve: alan baştan açık; kapatma düğmesi alanı kapatır');
    const { page } = await setup(browser, { outstream: { adTag: 'https://example.com/vast/os', reserve: true, closeAfter: 0 } });
    try {
        await page.waitForTimeout(600);
        ok(Math.round(await height(page)) === 360, 'reserve: başta açık');
        await scrollIntoView(page);
        await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'requestAds'), null, { timeout: 5000 });
        await loadManager(page);
        await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'adsManager.start'), null, { timeout: 3000 });
        // Kapatma düğmesi başlangıçta yok — toolbar beklemesinden önce bakılır (yükte closeAfter dolabiliyor).
        const closeAtStart = await page.evaluate(() => {
            window.__mgr.dispatch('started', new window.google.ima.AdEvent('started'));
            return !document.getElementById('os').shadowRoot.querySelector('.hp-os-close').hidden;
        });
        // Toolbar solarak gelir; yavaş WebKit'te sabit süre yetmiyor.
        await until(page, () => {
            for (let el = document.getElementById('os').shadowRoot.querySelector('[part="control-bar"]'); el && el.nodeType === 1; el = el.parentNode) {
                const cs = getComputedStyle(el);
                if (cs.opacity === '0' || cs.visibility === 'hidden' || cs.display === 'none') return false;
            }
            return true;
        });
        await page.evaluate(() => document.getElementById('os').shadowRoot.querySelector('.hp-os-close').click());
        await page.waitForTimeout(700);
        ok((await states(page)).includes('close'), 'hp:outstream close');
        ok((await height(page)) === 0, 'kapatınca alan kapandı');
    } finally {
        await page.close();
    }
}

async function testReserveNoFill(browser) {
    console.log('\n[4] reserve + no-fill → alan kapanır; attribute ile kullanım');
    const { page } = await setup(browser, null, { attr: 'https://example.com/vast/attr' });
    try {
        await scrollIntoView(page);
        await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'requestAds'), null, { timeout: 5000 });
        ok(await page.evaluate(() => window.__lastRequest.adTagUrl.startsWith('https://example.com/vast/attr')), 'outstream="…" attribute ile istek');
    } finally {
        await page.close();
    }
    const r = await setup(browser, { outstream: { adTag: 'https://example.com/vast/os', reserve: true } });
    try {
        await scrollIntoView(r.page);
        await r.page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'requestAds'), null, { timeout: 5000 });
        await r.page.evaluate(() => window.__mockIma.adsLoaderInstances.at(-1).dispatch('adError', new window.google.ima.AdErrorEvent('boş')));
        await until(r.page, () => document.getElementById('os').getBoundingClientRect().height === 0);
        ok((await height(r.page)) === 0, 'reserve alanı no-fill sonrası kapandı');
    } finally {
        await r.page.close();
    }
}

async function testRemoveOption(browser) {
    console.log('\n[5] outstream kaldırılınca normal player');
    const { page } = await setup(browser, { outstream: { adTag: 'https://example.com/vast/os' } });
    try {
        await page.evaluate(() => (document.getElementById('os').options = { src: '/sample.mp4' }));
        await page.waitForTimeout(800);
        const r = await page.evaluate(() => ({ attr: document.getElementById('os').hasAttribute('data-outstream'), h: document.getElementById('os').getBoundingClientRect().height }));
        ok(!r.attr && Math.round(r.h) === 360, `data-outstream kalktı, player normal boyutta (${r.h})`);
    } finally {
        await page.close();
    }
}

async function testBox(browser) {
    console.log('\n[6] Alan boyutu: aspectRatio / height / background; reklam yuvası alanın boyutunda');
    for (const [os, w, h] of [
        [{ aspectRatio: '2:1' }, 640, 320],
        [{ height: 240, aspectRatio: '2:1', background: 'rgb(1, 2, 3)' }, 640, 240],
        [{ height: '10vh' }, 640, 70],
    ]) {
        const { page } = await setup(browser, { outstream: { adTag: 'https://example.com/vast/os', ...os } });
        try {
            await scrollIntoView(page);
            await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'requestAds'), null, { timeout: 5000 });
            const slot = await page.evaluate(() => [window.__lastRequest.linearAdSlotWidth, window.__lastRequest.linearAdSlotHeight]);
            await loadManager(page);
            await page.waitForTimeout(600);
            const r = await page.evaluate(() => {
                const el = document.getElementById('os');
                const init = window.__adsLog.find((e) => e.ev === 'adsManager.init');
                return { h: Math.round(el.getBoundingClientRect().height), init: [init.w, init.h], bg: getComputedStyle(el.shadowRoot.querySelector('.video-area')).backgroundColor };
            });
            const label = JSON.stringify(os);
            ok(r.h === h, `${label}: alan ${h}px (${r.h})`);
            ok(slot[0] === w && slot[1] === h && r.init[0] === w && r.init[1] === h, `${label}: reklam yuvası ${w}×${h} (istek ${slot}, init ${r.init})`);
            if (os.background) ok(r.bg === os.background, `${label}: arka plan (${r.bg})`);
        } finally {
            await page.close();
        }
    }
}

/** Dolum + görünür alanda başlama + STARTED. */
async function startAd(page) {
    await scrollIntoView(page);
    await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'requestAds'), null, { timeout: 5000 }).catch(() => {});
    await loadManager(page);
    await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'adsManager.start'), null, { timeout: 3000 }).catch(() => {});
    await mgrEvent(page, 'started');
    await page.waitForTimeout(100);
}

async function testSticky(browser) {
    console.log('\n[7] sticky: oynarken ekrandan çıkınca köşeye yapışır, duraklamaz; geri gelince yerine döner');
    const { page, errors } = await setup(browser, { outstream: { adTag: 'https://example.com/vast/os', height: 250, sticky: { corner: 'bl', width: 300 } } });
    try {
        await startAd(page);
        await page.evaluate(() => (window.__adsLog.length = 0));
        await scrollTo(page, 0);
        await page.waitForTimeout(400);
        const d = await page.evaluate(() => {
            const el = document.getElementById('os');
            const r = el.getBoundingClientRect();
            const ph = document.querySelector('[data-hope-sticky-placeholder]');
            return { sticky: el.hasAttribute('data-sticky'), corner: el.getAttribute('data-sticky-corner'), pos: getComputedStyle(el).position, x: Math.round(r.left), bottom: Math.round(innerHeight - r.bottom), w: Math.round(r.width), ph: ph ? Math.round(ph.getBoundingClientRect().height) : 0 };
        });
        ok(d.sticky && d.corner === 'bl' && d.pos === 'fixed', `köşeye yapıştı (${JSON.stringify(d)})`);
        ok(d.x === 16 && d.bottom === 16 && d.w === 300, 'sol alt köşe, 300px genişlik');
        ok(d.ph === 250, `yer tutucu alanın yüksekliğinde (${d.ph})`);
        ok(!(await log(page)).includes('adsManager.pause'), 'yapışıkken duraklamadı');
        ok(await page.evaluate(() => window.__os.some((e) => e.ev === 'hp:sticky' && e.sticky && e.corner === 'bl')), 'hp:sticky true');

        await page.evaluate(() => document.querySelector('[data-hope-sticky-placeholder]')?.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(400);
        const back = await page.evaluate(() => {
            const el = document.getElementById('os');
            return { sticky: el.hasAttribute('data-sticky'), ph: !!document.querySelector('[data-hope-sticky-placeholder]'), h: Math.round(el.getBoundingClientRect().height) };
        });
        ok(!back.sticky && !back.ph && back.h === 250, `yerine döndü (${JSON.stringify(back)})`);

        await scrollTo(page, 0);
        await page.waitForTimeout(400);
        ok(await page.evaluate(() => document.getElementById('os').hasAttribute('data-sticky')), 'tekrar yapıştı');
        await mgrEvent(page, 'allAdsCompleted');
        await page.waitForTimeout(100);
        const end = await page.evaluate(() => ({ sticky: document.getElementById('os').hasAttribute('data-sticky'), ph: !!document.querySelector('[data-hope-sticky-placeholder]') }));
        ok(!end.sticky && !end.ph, 'reklam bitince köşeden kalktı, yer tutucu silindi');
        await page.waitForTimeout(600);
        ok((await height(page)) === 0, `sabit yükseklikte de kapandı (${await height(page)})`);
        ok(!errors.length, `sayfa hatası yok ${errors.join(' | ')}`);
    } finally {
        await page.close();
    }
}

async function testRefill(browser) {
    console.log('\n[8] refill: bitince afterSec sonra yeni istek, max sınırı, kapatınca durur');
    const { page, errors } = await setup(browser, { outstream: { adTag: 'https://example.com/vast/os', refill: { max: 2, afterSec: 1 } } });
    try {
        await startAd(page);
        await mgrEvent(page, 'allAdsCompleted');
        await page.waitForTimeout(600);
        ok((await height(page)) === 0, 'bitince kapandı');
        await page.waitForFunction(() => window.__adsLog.filter((e) => e.ev === 'requestAds').length === 2, null, { timeout: 3000 }).catch(() => {});
        ok((await log(page)).filter((e) => e === 'requestAds').length === 2, '1 sn sonra yeni istek');
        ok((await states(page)).includes('refill'), 'hp:outstream refill');
        await loadManager(page);
        await page.waitForFunction(() => window.__adsLog.filter((e) => e.ev === 'adsManager.start').length === 2, null, { timeout: 3000 }).catch(() => {});
        await mgrEvent(page, 'started');
        await page.waitForTimeout(600);
        ok(Math.round(await height(page)) === 360, 'ikinci reklamda alan yeniden açıldı');
        await mgrEvent(page, 'allAdsCompleted');
        await page.waitForTimeout(1600);
        ok((await log(page)).filter((e) => e === 'requestAds').length === 2, 'max 2: üçüncü istek yok');
        ok((await states(page)).filter((s) => s === 'start').length === 2, 'iki reklam başladı');
        ok(!errors.length, `sayfa hatası yok ${errors.join(' | ')}`);
    } finally {
        await page.close();
    }
    const b = await setup(browser, { outstream: { adTag: 'https://example.com/vast/os', closeAfter: 0, refill: { afterSec: 1 } } });
    try {
        await startAd(b.page);
        await b.page.evaluate(() => document.getElementById('os').shadowRoot.querySelector('.hp-os-close').click());
        await b.page.waitForTimeout(1500);
        ok((await log(b.page)).filter((e) => e === 'requestAds').length === 1, 'kapatınca yeniden doldurma yok');
    } finally {
        await b.page.close();
    }
}

async function testPrebid(browser) {
    console.log('\n[9] prebid: auction outstream sinyalleriyle, kazanan bid ilk tag yerine istenir');
    const { page, errors } = await setup(
        browser,
        { outstream: { adTag: 'https://example.com/vast/os', prebid: { bidders: [{ bidder: 'ix', params: { siteId: '1' } }], custParams: { hb: 'os' } } } },
        { pbjs: true }
    );
    try {
        await scrollIntoView(page);
        await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'requestAds'), null, { timeout: 5000 }).catch(() => {});
        const r = await page.evaluate(() => ({ url: window.__lastRequest?.adTagUrl, unit: window.pbjs._lastAdUnit, bids: window.__pbjsLog.filter((e) => e.ev === 'requestBids').length }));
        const v = r.unit?.mediaTypes?.video ?? {};
        ok(r.bids === 1, 'pbjs.requestBids çağrıldı');
        ok(r.url === 'https://cache.example.com/cache?uuid=mock-uuid-1', `kazanan bid'in VAST'ı istendi (${r.url})`);
        ok(v.plcmt === 4 && v.placement === 3 && v.playbackmethod?.[0] === 6, `outstream sinyalleri (plcmt ${v.plcmt}, placement ${v.placement}, playback ${v.playbackmethod})`);
        ok(/^hope-video-outstream-os$/.test(r.unit?.code ?? ''), `adUnitCode (${r.unit?.code})`);
        ok(JSON.stringify(v.playerSize) === '[[640,360]]', `playerSize alan boyutu (${JSON.stringify(v.playerSize)})`);
        ok(!errors.length, `sayfa hatası yok ${errors.join(' | ')}`);
    } finally {
        await page.close();
    }
}

const browser = await launchBrowser();
try {
    await testFlow(browser);
    await testFallbackNoFill(browser);
    await testReserveAndClose(browser);
    await testReserveNoFill(browser);
    await testRemoveOption(browser);
    await testBox(browser);
    await testSticky(browser);
    await testRefill(browser);
    await testPrebid(browser);
} finally {
    await browser.close();
}
console.log(failures ? `\n${failures} FAIL` : '\nHepsi geçti');
process.exit(failures ? 1 : 0);
