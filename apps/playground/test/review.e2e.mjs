// HopeCorePlayer — inceleme modu (options.review): panel, karede işaret, kare görüntüsü, gönderim paketi, hata / tekrar, sayaç.
import { launchBrowser, BROWSER } from './_browser.mjs';

const BASE = `http://localhost:${process.env.HOPE_TEST_PORT ?? 5183}`;
let failures = 0;
const ok = (cond, msg) => {
    if (cond) console.log(`  OK  ${msg}`);
    else {
        console.log(`  FAIL ${msg}`);
        failures++;
    }
};

/** `setup` sayfada çalışır ve options'ı kurar (fonksiyon içeren seçenekler için). */
async function open(browser, setup, arg, { routes } = {}) {
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.__errors = errors;
    page.__requests = [];
    if (routes) await routes(page);
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    await page.evaluate(() => {
        window.__ev = [];
        document.getElementById('player').addEventListener('hp:review', (e) => window.__ev.push(e.detail));
    });
    await page.evaluate(setup, arg);
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 2, null, { timeout: 10000 });
    return page;
}

const q = (page, sel) => page.evaluate((s) => !!document.getElementById('player').shadowRoot.querySelector(s), sel);
const click = (page, sel) => page.evaluate((s) => document.getElementById('player').shadowRoot.querySelector(s).click(), sel);
const text = (page, sel) => page.evaluate((s) => document.getElementById('player').shadowRoot.querySelector(s)?.textContent ?? null, sel);
const video = (page) =>
    page.evaluate(() => {
        const v = document.getElementById('player').shadowRoot.querySelector('video');
        return { t: v.currentTime, paused: v.paused, muted: v.muted };
    });
const seekTo = (page, t) =>
    page.evaluate(
        (t) =>
            new Promise((r) => {
                const v = document.getElementById('player').shadowRoot.querySelector('video');
                v.addEventListener('seeked', () => setTimeout(r, 120), { once: true });
                v.currentTime = t;
            }),
        t
    );
/** Shadow DOM'daki textarea'ya gerçek klavyeyle yazar. */
async function type(page, value) {
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-review textarea').focus());
    await page.keyboard.type(value);
}

/** POST'ları yakalar; `answers` sırayla döner (son cevap tekrarlanır). */
function captureApi(answers) {
    return async (page) => {
        let i = 0;
        await page.route('**/api/review**', async (route) => {
            const r = route.request();
            if (r.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ count: 0, items: [] }) });
            page.__requests.push({ headers: r.headers(), body: JSON.parse(r.postData() ?? 'null') });
            const a = answers[Math.min(i++, answers.length - 1)];
            await route.fulfill({ status: a.status, contentType: 'application/json', body: JSON.stringify(a.body ?? {}) });
        });
    };
}

async function testSendFull(browser) {
    console.log('\n[1] Panel açılınca video duruyor; konu, puan, karede işaret, kare görüntüsü; Ctrl+Enter ile güvenli paket gidiyor');
    const page = await open(
        browser,
        () => {
            document.getElementById('player').options = {
                id: 'film-42',
                src: '/sample-30s.mp4?token=GIZLI',
                muted: true,
                review: { endpoint: '/api/review', reviewer: { id: 'u1', name: 'Ayşe' }, rating: true, headers: async () => ({ Authorization: 'Bearer t0k' }), metadata: { project: 'demo' } },
            };
        },
        null,
        { routes: captureApi([{ status: 201, body: { id: 'srv-1', count: 5, status: 'open' } }]) }
    );
    try {
        await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="review-button"]'), null, { timeout: 5000 });
        ok(true, 'inceleme butonu kontrol çubuğunda');
        await seekTo(page, 7.5);
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
        await page.waitForTimeout(250);
        await click(page, '[part="review-button"]');
        await page.waitForTimeout(150);
        const v = await video(page);
        ok(v.paused && (await q(page, '[part="review"]')), 'panel açıldı, video durdu');
        const moment = await text(page, '.hp-review-moment');
        ok(/0:0[78] anı/.test(moment ?? ''), `an çipi: "${moment}"`);
        ok(await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-review-send').disabled), 'metin yokken Gönder pasif');
        await type(page, 'ab');
        ok(await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-review-send').disabled), '2 karakterde hâlâ pasif (min 3)');
        await type(page, 'c  Logo burada kayıyor, kontrol eder misiniz?');
        await page.evaluate(() => [...document.getElementById('player').shadowRoot.querySelectorAll('.hp-review-cat')][1].click());
        await page.evaluate(() => [...document.getElementById('player').shadowRoot.querySelectorAll('.hp-review-star')][3].click());
        // An seçici: önizleme görünür; +1 sn ve iki kez +1 kare ile an değişir, video o kareye gider.
        const t0 = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').currentTime);
        ok(await q(page, '[part="review-shot"] img'), 'kare önizlemesi panelde (aynı site, CORS sorunu yok)');
        const src0 = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="review-shot"] img').src);
        const stepBtn = (i) =>
            page.evaluate((i) => document.getElementById('player').shadowRoot.querySelectorAll('.hp-review-step')[i].click(), i);
        const settle = () =>
            page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('video').seeking, null, { timeout: 5000 }).then(() => page.waitForTimeout(150));
        await stepBtn(3);
        await settle();
        await stepBtn(2);
        await settle();
        await stepBtn(2);
        await settle();
        const moved = await page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            return { t: root.querySelector('video').currentTime, paused: root.querySelector('video').paused, label: root.querySelector('.hp-review-time').textContent, chip: root.querySelector('.hp-review-moment').textContent, src: root.querySelector('[part="review-shot"] img').src, range: Number(root.querySelector('.hp-review-range').value) };
        });
        const want = moved.t;
        const frames = moved.t - (t0 + 1);
        ok(frames > 0.03 && frames < 0.11 && moved.paused, `+1 sn ve +2 kare → video ${t0.toFixed(3)} → ${moved.t.toFixed(3)} (2 kare = ${frames.toFixed(3)} sn), duraklatılmış`);
        ok(moved.src !== src0 && Math.abs(moved.range - want) < 0.02 && /0:0[89]\.\d\d/.test(moved.label) && /0:0[89] anı/.test(moved.chip), `önizleme yenilendi, kaydırıcı / etiket / çip güncel (${moved.label}, ${moved.chip})`);
        // Önizlemeye dokunarak işaret
        const shot = await page.evaluate(() => {
            const img = document.getElementById('player').shadowRoot.querySelector('[part="review-shot"] img');
            img.scrollIntoView({ block: 'center' });
            const r = img.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        await page.mouse.click(shot.x, shot.y);
        await page.waitForTimeout(100);
        ok((await q(page, '.hp-review-shot-pin:not([hidden])')) && (await q(page, '[part="review-pin"]')), 'önizlemede ve videoda işaret göründü');
        await click(page, '.hp-review-check input');
        await page.waitForTimeout(80);
        const details = await page.evaluate(() => [...document.getElementById('player').shadowRoot.querySelectorAll('.hp-review-details li')].map((l) => l.textContent));
        ok(details.includes('Bu karenin görüntüsü') && details.includes('Karede işaretlediğin nokta'), `gönderilecek bilgiler listesi güncel (${details.length} satır)`);
        ok(/localhost/.test((await text(page, '.hp-review-secure')) ?? ''), `adres gösteriliyor: "${await text(page, '.hp-review-secure')}"`);
        // Gönder (Ctrl+Enter)
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-review textarea').focus());
        await page.keyboard.press(BROWSER === 'webkit' ? 'Meta+Enter' : 'Control+Enter');
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-review')?.dataset.view === 'sent', null, { timeout: 5000 });
        const req = page.__requests[0];
        const b = req?.body ?? {};
        ok(page.__requests.length === 1, `tek istek gitti (${page.__requests.length})`);
        ok(req?.headers['content-type']?.includes('application/json') && req.headers['idempotency-key'] === b.id && req.headers.authorization === 'Bearer t0k', 'başlıklar: JSON, Idempotency-Key = id, Authorization');
        ok(b.schema === 'hopecoreplayer.review/1' && /^[0-9a-f-]{36}$/.test(b.id) && !Number.isNaN(Date.parse(b.createdAt)), `şema, UUID, tarih (${b.id})`);
        ok(b.video?.id === 'film-42' && b.video.src.endsWith('/sample-30s.mp4') && !JSON.stringify(b).includes('GIZLI'), `video kimliği ve sorgusuz kaynak (${b.video?.src})`);
        ok(Math.abs(b.moment?.time - want) < 0.02 && /^00:00:0[89]\.\d{3}$/.test(b.moment.timecode), `seçilen an gitti: ${b.moment?.time} / ${b.moment?.timecode}`);
        ok(b.moment?.point && Math.abs(b.moment.point.x - 0.5) < 0.03 && Math.abs(b.moment.point.y - 0.5) < 0.03, `işaret noktası ${JSON.stringify(b.moment?.point)}`);
        ok(b.moment?.snapshot?.dataUrl?.startsWith('data:image/jpeg') && b.moment.snapshot.width > 0, `kare görüntüsü JPEG (${b.moment?.snapshot?.width}×${b.moment?.snapshot?.height})`);
        ok(b.review?.text === 'abc  Logo burada kayıyor, kontrol eder misiniz?' && b.review.category === 'issue' && b.review.rating === 4, `metin / konu / puan: ${b.review?.category}, ${b.review?.rating}`);
        ok(b.reviewer?.id === 'u1' && b.reviewer.name === 'Ayşe' && b.anonymous === false, 'gönderen bilgisi');
        ok(b.playback && b.playback.rate === 1 && b.playback.muted === true && b.playback.paused === false, 'oynatma bilgisi (açılmadan önce oynuyordu)');
        ok(b.client && !b.client.page.includes('?') && b.client.player.width > 0 && b.client.playerVersion, `istemci bilgisi (sayfa: ${b.client?.page})`);
        ok(b.metadata?.project === 'demo', 'metadata eklendi');
        const badge = await text(page, '.hp-review-badge');
        const ev = await page.evaluate(() => window.__ev.map((e) => `${e.state}${e.count !== undefined ? ':' + e.count : ''}`));
        ok(badge === '5' && ev.includes('sent:5'), `sayaç sunucudan: rozet ${badge}, olaylar ${JSON.stringify(ev)}`);
        ok(/5 inceleme/.test((await text(page, '.hp-review-done .hp-review-count')) ?? ''), 'teşekkür ekranında sayı');
        await click(page, '.hp-review-done .hp-review-send');
        await page.waitForTimeout(300);
        const after = await video(page);
        ok(!(await q(page, '[part="review"]')) && !after.paused, 'Videoya dön → panel kapandı, video devam ediyor');
        ok(!page.__errors.length, `sayfa hatası yok ${JSON.stringify(page.__errors)}`);
    } finally {
        await page.close();
    }
}

async function testFailureRetry(browser) {
    console.log('\n[2] Sunucu hatası: otomatik 1 tekrar, metin korunur, "Tekrar dene" aynı kimlikle gider; yanıtta sayı yoksa yerel sayaç');
    const page = await open(
        browser,
        () => {
            document.getElementById('player').options = { src: '/sample-30s.mp4', muted: true, review: { endpoint: '/api/review', categories: false, snapshot: false } };
        },
        null,
        { routes: captureApi([{ status: 503 }, { status: 503 }, { status: 201, body: {} }]) }
    );
    try {
        await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="review-button"]'));
        await click(page, '[part="review-button"]');
        ok(!(await q(page, '.hp-review-cats')), 'categories: false → konu yok');
        await type(page, 'Ses görüntüden geride');
        await click(page, '.hp-review-send');
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-review-status[data-error]'), null, { timeout: 6000 });
        ok(page.__requests.length === 2, `iki deneme yapıldı (${page.__requests.length})`);
        const val = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-review textarea').value);
        ok(val === 'Ses görüntüden geride' && (await text(page, '.hp-review-send')) === 'Tekrar dene', 'metin duruyor, buton "Tekrar dene"');
        await click(page, '.hp-review-send');
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-review')?.dataset.view === 'sent', null, { timeout: 5000 });
        const ids = new Set(page.__requests.map((r) => r.body.id));
        ok(page.__requests.length === 3 && ids.size === 1, `3 istek, tek kimlik (idempotent) — ${[...ids].join(',')}`);
        ok((await text(page, '.hp-review-badge')) === '1', 'yerel sayaç 1');
        const ev = await page.evaluate(() => window.__ev.map((e) => e.state));
        ok(ev.includes('error') && ev.includes('sent'), `olaylar ${JSON.stringify(ev)}`);
        // Sayfa yenilenince bu tarayıcıdaki sayı korunur.
        await page.reload();
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.evaluate(() => {
            document.getElementById('player').options = { src: '/sample-30s.mp4', muted: true, review: { endpoint: '/api/review' } };
        });
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-review-badge')?.textContent === '1', null, { timeout: 5000 }).then(
            () => ok(true, 'yenilemeden sonra rozet 1 (yerel kayıt)'),
            () => ok(false, 'yenilemeden sonra rozet 1 (yerel kayıt)')
        );
    } finally {
        await page.close();
    }
}

async function testKeyboard(browser) {
    console.log('\n[3] Yazarken kısayollar çalışmıyor (globalShortcuts açıkken bile); Esc kapatır ve video devam eder');
    const page = await open(browser, () => {
        document.getElementById('player').options = { src: '/sample-30s.mp4', muted: true, globalShortcuts: true, review: { endpoint: '/api/review' } };
    }, null, { routes: captureApi([{ status: 201 }]) });
    try {
        await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="review-button"]'));
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
        await page.waitForTimeout(200);
        await click(page, '[part="review-button"]');
        const before = await video(page);
        await type(page, 'k f m j l c ');
        await page.waitForTimeout(150);
        const mid = await video(page);
        const fs = await page.evaluate(() => !!document.fullscreenElement);
        const val = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-review textarea').value);
        ok(mid.paused && Math.abs(mid.t - before.t) < 0.2 && mid.muted === before.muted && !fs, 'oynat / sar / sessiz / tam ekran tetiklenmedi');
        ok(val === 'k f m j l c ', `metin olduğu gibi yazıldı ("${val}")`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        ok(!(await q(page, '[part="review"]')) && !(await video(page)).paused, 'Esc → kapandı, oynuyor');
        // Taslak oturumda saklanır
        await click(page, '[part="review-button"]');
        const draft = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-review textarea').value);
        ok(draft === 'k f m j l c ', 'yeniden açınca taslak geri geldi');
    } finally {
        await page.close();
    }
}

async function testHistoryAndOptions(browser) {
    console.log('\n[4] history fonksiyonu sayacı ve listeyi doldurur; submit + anonim + collect; güvensiz adres reddedilir');
    const page = await open(browser, () => {
        window.__sent = [];
        document.getElementById('player').options = {
            src: '/sample-30s.mp4',
            muted: true,
            review: {
                submit: async (p) => {
                    window.__sent.push(p);
                    return { count: 3 };
                },
                history: async () => ({ count: 2, items: [{ id: 'a', time: 3, category: 'idea', excerpt: 'Giriş uzun', status: 'Çözüldü' }] }),
                reviewer: { id: 'u9', name: 'Mert' },
                allowAnonymous: true,
                collect: { device: false },
                maxLength: 20,
            },
        };
    });
    try {
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-review-badge')?.textContent === '2', null, { timeout: 5000 });
        ok(true, 'rozet history sayısını gösteriyor (2)');
        await click(page, '[part="review-button"]');
        await click(page, '.hp-review-count');
        const items = await page.evaluate(() => [...document.getElementById('player').shadowRoot.querySelectorAll('.hp-review-item')].map((b) => b.textContent));
        ok(items.length === 1 && /0:03/.test(items[0]) && /Öneri/.test(items[0]) && /Çözüldü/.test(items[0]), `liste: ${JSON.stringify(items)}`);
        await click(page, '.hp-review-item');
        await page.waitForTimeout(250);
        ok(Math.abs((await video(page)).t - 3) < 0.3, 'öğeye tıklayınca o ana gidildi');
        await click(page, '.hp-review-list + .hp-review-tool');
        ok(/Mert olarak/.test((await text(page, '.hp-review-who')) ?? ''), 'gönderen satırı');
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-review-who input').click());
        ok(/İsimsiz/.test((await text(page, '.hp-review-who')) ?? ''), 'İsmimi gösterme → İsimsiz');
        await type(page, 'Bu kısım çok uzun bir yorum olacak');
        const len = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-review textarea').value.length);
        ok(len === 20, `maxLength 20 (${len})`);
        await click(page, '.hp-review-send');
        await page.waitForFunction(() => window.__sent.length === 1);
        const p = await page.evaluate(() => window.__sent[0]);
        ok(p.reviewer === null && p.anonymous === true && p.client === null && p.playback, 'anonim, client yok (collect.device: false), playback var');
        ok((await text(page, '.hp-review-badge')) === '3', 'submit yanıtındaki sayı');
    } finally {
        await page.close();
    }
    const p2 = await open(browser, () => {
        window.__warn = [];
        const w = console.warn;
        console.warn = (...a) => (window.__warn.push(a.join(' ')), w(...a));
        document.getElementById('player').options = { src: '/sample-30s.mp4', muted: true, review: { endpoint: 'http://evil.example/collect' } };
    });
    try {
        await p2.waitForTimeout(800);
        const warn = await p2.evaluate(() => window.__warn.join('\n'));
        ok(!(await q(p2, '[part="review-button"]')) && /https or same-origin/.test(warn), 'http başka site → buton yok, uyarı');
    } finally {
        await p2.close();
    }
}

async function testMobileLayout(browser) {
    console.log('\n[5] Küçük player (telefon): panel alttan açılan sayfa olur, arkası kararır; karartmaya dokununca kapanır');
    const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
    try {
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.evaluate(() => {
            document.getElementById('player').options = { src: '/sample-30s.mp4', muted: true, review: { endpoint: '/api/review' } };
        });
        await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="review-button"]'), null, { timeout: 5000 });
        await page.evaluate(() => document.getElementById('player').openReview());
        // Açılış animasyonu bitsin (WebKit yavaş)
        await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('.hp-review').getAnimations().length, null, { timeout: 3000 }).catch(() => {});
        const r = await page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const p = root.querySelector('.hp-review').getBoundingClientRect();
            const send = root.querySelector('.hp-review-send').getBoundingClientRect();
            return { sheet: root.querySelector('.hp-review').hasAttribute('data-sheet'), w: Math.round(p.width), bottom: Math.round(p.bottom), sendVisible: send.bottom <= innerHeight && send.top > 0, vw: innerWidth, vh: innerHeight };
        });
        ok(r.sheet && r.w === r.vw && Math.abs(r.bottom - r.vh) <= 1, `alttan sayfa: ${r.w}px genişlik, alt kenar ${r.bottom}/${r.vh}`);
        ok(r.sendVisible, 'Gönder düğmesi kaydırmadan görünüyor');
        await page.mouse.click(195, 40);
        await page.waitForTimeout(200);
        ok(!(await page.evaluate(() => !!document.getElementById('player').shadowRoot.querySelector('.hp-review'))), 'karartmaya dokununca kapandı');
    } finally {
        await page.close();
    }
}

const browser = await launchBrowser();
try {
    await testSendFull(browser);
    await testFailureRetry(browser);
    await testKeyboard(browser);
    await testHistoryAndOptions(browser);
    await testMobileLayout(browser);
} finally {
    await browser.close();
}
console.log(failures ? `\n${failures} hata` : '\nTümü geçti');
process.exit(failures ? 1 : 0);
