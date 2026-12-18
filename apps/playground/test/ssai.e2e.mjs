// SSAI: yayına gömülü reklam (SVTA 2053 DATERANGE) ve HLS Interstitials (X-ASSET-URI / X-ASSET-LIST) — reklam modu,
// takip pikselleri (impression, çeyrekler, complete, podStart / podEnd), daha fazla bilgi, atlama, beforeBeacon.
import { launchBrowser, only } from './_browser.mjs';

const BASE = `http://localhost:${process.env.HOPE_TEST_PORT ?? 5183}`;
const SVTA_CLASS = 'urn:svta:advertising-wg:ad-creative-signaling';
const PDT = '2026-01-01T00:00:00.000Z';
const at = (s) => new Date(Date.parse(PDT) + s * 1000).toISOString();
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
let failures = 0;
const ok = (cond, msg) => {
    if (cond) console.log(`  OK  ${msg}`);
    else {
        console.log(`  FAIL ${msg}`);
        failures++;
    }
};

const SEGS = [
    ['4.0', '/hls/360p/seg000.ts'],
    ['4.0', '/hls/360p/seg001.ts'],
    ['2.0', '/hls/360p/seg002.ts'],
];
/** 10 sn VOD; `head` ilk segmentten önce, PDT her zaman var (DATERANGE için gerekli). */
const playlist = (head = [], segs = SEGS) =>
    ['#EXTM3U', '#EXT-X-VERSION:6', '#EXT-X-TARGETDURATION:4', '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-PLAYLIST-TYPE:VOD', `#EXT-X-PROGRAM-DATE-TIME:${PDT}`, ...head, ...segs.flatMap(([d, u]) => [`#EXTINF:${d},`, u]), '#EXT-X-ENDLIST', ''].join('\n');
const track = (id, events) => events.map((type) => ({ type, urls: [`https://track.test/${id}/${type}?cb=[CACHEBUSTING]`] }));
const QUARTILES = ['impression', 'start', 'firstQuartile', 'midpoint', 'thirdQuartile', 'complete'];

async function openPage(browser) {
    const context = await browser.newContext({ viewport: { width: 800, height: 450 } });
    const page = await context.newPage();
    page.__errors = [];
    page.__beacons = [];
    page.on('pageerror', (e) => page.__errors.push(e.message));
    await page.route('https://track.test/**', (r) => {
        page.__beacons.push(r.request().url().replace(/\?cb=\d{8}$/, ''));
        return r.fulfill({ status: 204, body: '' });
    });
    await page.addInitScript(() => {
        window.__opened = [];
        window.open = (u) => (window.__opened.push(u), null);
    });
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    await page.evaluate(() => {
        const el = document.getElementById('player');
        window.__ev = [];
        for (const t of ['hp:adstart', 'hp:adend', 'hp:adprogress', 'hp:adclick', 'hp:adskip', 'hp:adtracking'])
            el.addEventListener(t, (e) => window.__ev.push({ t, d: JSON.parse(JSON.stringify(e.detail ?? null)), at: el.shadowRoot.querySelector('video').currentTime }));
    });
    return { context, page };
}
const events = (page, t) => page.evaluate((t) => window.__ev.filter((e) => e.t === t), t);
const sent = (page, id) => page.__beacons.filter((u) => u.includes(`/${id}/`)).map((u) => u.split('/').pop());

async function load(page, files, options = {}) {
    for (const [name, body] of Object.entries(files)) {
        const json = name.endsWith('.json');
        await page.route(`**/ssai/${name}*`, (r) => r.fulfill({ status: 200, contentType: json ? 'application/json' : 'application/vnd.apple.mpegurl', body: json ? JSON.stringify(body) : body }));
    }
    await page.evaluate((options) => {
        const ssai = options.ssai === '__sign' ? { beforeBeacon: (url) => (url.includes('/impression') ? `${url}&sig=ok` : undefined) } : (options.ssai ?? true);
        document.getElementById('player').options = { muted: true, src: '/ssai/main.m3u8', ...options, ssai };
    }, options);
    await page.waitForFunction(() => document.getElementById('player').sourceManager.engine.engine === 'hls.js', null, { timeout: 15000 });
}
// Interstitial medyayı yeniden bağlarken bekleyen play() reddedilebilir (AbortError).
const play = (page) => page.evaluate(() => void document.getElementById('player').play()?.catch(() => {}));
const ended = (page, ms = 25000) => page.waitForFunction(() => document.getElementById('player').ended, null, { timeout: ms }).catch(() => {});
const ui = (page) =>
    page.evaluate(() => {
        const r = document.getElementById('player').shadowRoot;
        const vis = (s) => !!r.querySelector(s) && !r.querySelector(s).hidden;
        return { ad: document.getElementById('player').hasAttribute('data-ad'), learn: vis('.hp-ssai-learn'), skip: vis('.hp-ssai-skip'), skipDisabled: r.querySelector('.hp-ssai-skip')?.disabled };
    });

async function testStitched(browser) {
    console.log('\n[1] Gömülü reklam (SVTA DATERANGE): reklam modu, pikseller, çeyrekler, daha fazla bilgi');
    const { context, page } = await openPage(browser);
    const signal = b64({
        type: 'pod',
        payload: [
            {
                id: 'pod1',
                duration: 4,
                tracking: track('pod1', ['podStart', 'podEnd']),
                slots: [
                    { id: 'a1', start: 0, duration: 2, clickThrough: 'https://brand.test/a1', tracking: track('a1', QUARTILES) },
                    { id: 'a2', start: 2, duration: 2, tracking: track('a2', ['impression', 'complete']) },
                ],
            },
        ],
    });
    await load(page, { 'main.m3u8': playlist([`#EXT-X-DATERANGE:ID="br1",CLASS="${SVTA_CLASS}",START-DATE="${at(4)}",DURATION=4,X-AD-CREATIVE-SIGNALING="${signal}"`]) });
    await play(page);
    await page.waitForFunction(() => document.getElementById('player').hasAttribute('data-ad'), null, { timeout: 15000 }).catch(() => {});
    const inAd = await ui(page);
    ok(inAd.ad && inAd.learn && !inAd.skip, `reklamda: data-ad, daha fazla bilgi var, atlama yok (${JSON.stringify(inAd)})`);
    const info = await page.evaluate(() => document.getElementById('player').shadowRoot.textContent.match(/\d\s*\/\s*2/)?.[0] ?? '');
    ok(/1\s*\/\s*2/.test(info), `kontrol çubuğunda 1/2 (${info})`);
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-ssai-learn').click());
    ok((await page.evaluate(() => window.__opened)).includes('https://brand.test/a1'), 'tıklama sayfasını yeni sekmede açar');
    ok(await page.evaluate(() => document.getElementById('player').paused), 'tıklayınca reklam duraklar');
    await play(page);
    await ended(page);
    await page.waitForTimeout(300);
    ok(sent(page, 'a1').join(',') === QUARTILES.join(','), `a1 pikselleri sırayla (${sent(page, 'a1')})`);
    ok(sent(page, 'a2').join(',') === 'impression,complete', `a2 pikselleri (${sent(page, 'a2')})`);
    ok(sent(page, 'pod1').join(',') === 'podStart,podEnd', `pod pikselleri (${sent(page, 'pod1')})`);
    const start = await events(page, 'hp:adstart');
    const end = await events(page, 'hp:adend');
    ok(start.length === 1 && start[0].d.ssai?.source === 'stitched' && start[0].at >= 3.8 && start[0].at < 4.6, `hp:adstart 4. sn'de, ssai.source=stitched (${start[0]?.at?.toFixed(2)})`);
    ok(end.length === 1 && end[0].at >= 7.6, `hp:adend 8. sn'de (${end[0]?.at?.toFixed(2)})`);
    const q = (await events(page, 'hp:adprogress')).map((e) => `${e.d.ssai.adId}:${e.d.quartile}`);
    ok(q.join(',') === 'a1:25,a1:50,a1:75,a2:25,a2:50,a2:75', `hp:adprogress her reklamın çeyreklerinde (${q})`);
    ok(!(await ui(page)).ad, 'reklamdan sonra data-ad kalkar');
    ok((await events(page, 'hp:adclick')).length === 1, 'hp:adclick');
    ok(page.__errors.length === 0, `sayfa hatası yok (${page.__errors.join(' | ')})`);
    await context.close();
}

async function testStitchedSkip(browser) {
    console.log('\n[2] Gömülü reklam: skipOffset, atlama, beforeBeacon, reklam onayı');
    const { context, page } = await openPage(browser);
    const signal = b64({ type: 'pod', payload: [{ id: 'p2', duration: 4, slots: [{ id: 's1', start: 0, duration: 4, skipOffset: 1, tracking: track('s1', ['impression', 'skip', 'complete']) }] }] });
    // beforeBeacon sayfada kurulur (işlev evaluate ile taşınmaz): imzalı adres döner.
    await load(page, { 'main.m3u8': playlist([`#EXT-X-DATERANGE:ID="br2",CLASS="${SVTA_CLASS}",START-DATE="${at(4)}",DURATION=4,X-AD-CREATIVE-SIGNALING="${signal}"`]) }, { ssai: '__sign' });
    await play(page);
    await page.waitForFunction(() => document.getElementById('player').hasAttribute('data-ad'), null, { timeout: 15000 }).catch(() => {});
    const early = await ui(page);
    ok(early.skip && early.skipDisabled, `atlama düğmesi önce pasif (${JSON.stringify(early)})`);
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('.hp-ssai-skip').disabled, null, { timeout: 5000 }).catch(() => {});
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-ssai-skip').click());
    await page.waitForTimeout(500);
    const t = await page.evaluate(() => document.getElementById('player').currentTime);
    ok(t >= 7.9 && !(await ui(page)).ad, `atlayınca reklamın sonuna geçer (${t.toFixed(2)})`);
    await page.waitForTimeout(200);
    ok(page.__beacons.some((u) => u.includes('/s1/impression') && u.endsWith('&sig=ok')), 'beforeBeacon impression adresini imzaladı');
    ok(sent(page, 's1').includes('skip') && !sent(page, 's1').includes('complete'), `skip var, complete yok (${sent(page, 's1')})`);
    ok((await events(page, 'hp:adskip')).length === 1, 'hp:adskip');
    await context.close();

    // Reklam onayı yokken piksel gitmez, olay yine yayınlanır.
    const second = await openPage(browser);
    await load(second.page, { 'main.m3u8': playlist([`#EXT-X-DATERANGE:ID="br2",CLASS="${SVTA_CLASS}",START-DATE="${at(4)}",DURATION=4,X-AD-CREATIVE-SIGNALING="${signal}"`]) }, { privacy: { ads: false } });
    await play(second.page);
    await ended(second.page);
    const tr = (await events(second.page, 'hp:adtracking')).filter((e) => e.d.event === 'impression');
    ok(sent(second.page, 's1').length === 0 && tr.length === 1 && tr[0].d.urls.length === 0, `onay yok: piksel yok, hp:adtracking var (${sent(second.page, 's1')} / ${tr.length})`);
    await second.context.close();
}

async function testInterstitial(browser) {
    console.log('\n[3] HLS Interstitials: X-ASSET-LIST (asset başına SVTA), sıra, atlama, pikseller');
    const { context, page } = await openPage(browser);
    const ad = (seg) => playlist([], [['4.0', seg]]);
    const slot = (id) => b64({ payload: [{ id, start: 0, duration: 4, clickThrough: `https://brand.test/${id}`, tracking: track(id, [...QUARTILES, 'skip']) }] });
    await load(page, {
        'main.m3u8': playlist([`#EXT-X-DATERANGE:ID="int1",CLASS="com.apple.hls.interstitial",START-DATE="${at(4)}",DURATION=8,X-ASSET-LIST="list.json",X-RESUME-OFFSET=0,X-SKIP-CONTROL-OFFSET=5`]),
        'ad1.m3u8': ad('/hls/240p/seg000.ts'),
        'ad2.m3u8': ad('/hls/240p/seg001.ts'),
        'list.json': {
            ASSETS: [
                { URI: 'ad1.m3u8', DURATION: 4, 'X-AD-CREATIVE-SIGNALING': slot('i1') },
                { URI: 'ad2.m3u8', DURATION: 4, 'X-AD-CREATIVE-SIGNALING': slot('i2') },
            ],
            'X-AD-CREATIVE-SIGNALING': b64({ type: 'pod', payload: [{ id: 'ipod', duration: 8, slots: [], tracking: track('ipod', ['podStart', 'podEnd']) }] }),
        },
    });
    await play(page);
    await page.waitForFunction(() => document.getElementById('player').hasAttribute('data-ad'), null, { timeout: 15000 }).catch(() => {});
    const first = await ui(page);
    ok(first.ad && first.learn, `interstitial reklam modunda (${JSON.stringify(first)})`);
    await page.waitForFunction(() => window.__ev.some((e) => e.t === 'hp:adtracking' && e.d.ad.adId === 'i2' && e.d.event === 'impression'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const s = await ui(page);
    ok(s.skip && !s.skipDisabled, `aranın 5. saniyesinden sonra atlanabilir (${JSON.stringify(s)})`);
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-ssai-skip').click());
    await ended(page);
    await page.waitForTimeout(300);
    ok(sent(page, 'i1').join(',') === QUARTILES.join(','), `i1 tüm pikseller (${sent(page, 'i1')})`);
    ok(sent(page, 'i2').includes('impression') && sent(page, 'i2').includes('skip') && !sent(page, 'i2').includes('complete'), `i2 atlandı (${sent(page, 'i2')})`);
    ok(sent(page, 'ipod').join(',') === 'podStart,podEnd', `pod pikselleri asset listesinden (${sent(page, 'ipod')})`);
    const start = await events(page, 'hp:adstart');
    ok(start.length === 1 && start[0].d.type === 'midroll' && start[0].d.ssai.source === 'interstitial', `hp:adstart midroll / interstitial (${JSON.stringify(start[0]?.d)})`);
    ok((await events(page, 'hp:adend')).length === 1, 'hp:adend');
    ok(page.__errors.length === 0, `sayfa hatası yok (${page.__errors.join(' | ')})`);
    await context.close();
}

async function testInterstitialUri(browser) {
    console.log('\n[4] HLS Interstitials: X-ASSET-URI preroll, DATERANGE üzerinde SVTA, mapSignal kapalıyken de reklam modu');
    const { context, page } = await openPage(browser);
    const sig = b64({ payload: [{ id: 'pre1', start: 0, duration: 4, tracking: track('pre1', ['impression', 'complete']) }] });
    await load(page, {
        'main.m3u8': playlist([`#EXT-X-DATERANGE:ID="pre",CLASS="com.apple.hls.interstitial",START-DATE="${at(0)}",CUE="PRE",X-ASSET-URI="pre.m3u8",X-AD-CREATIVE-SIGNALING="${sig}"`]),
        'pre.m3u8': playlist([], [['4.0', '/hls/240p/seg000.ts']]),
    });
    await play(page);
    await ended(page, 30000);
    await page.waitForTimeout(300);
    ok(sent(page, 'pre1').join(',') === 'impression,complete', `preroll pikselleri (${sent(page, 'pre1')})`);
    const errs = (await events(page, 'hp:adtracking')).filter((e) => e.d.event === 'error');
    ok(errs.length === 0, `göreli X-ASSET-URI playlist'e göre çözüldü, asset hatası yok (${errs.length})`);
    const start = await events(page, 'hp:adstart');
    ok(start.length === 1 && start[0].d.type === 'preroll', `hp:adstart preroll (${start[0]?.d?.type})`);
    ok(page.__errors.length === 0, `sayfa hatası yok (${page.__errors.join(' | ')})`);
    await context.close();
}

(async () => {
    const browser = await launchBrowser();
    try {
        if (only(['chromium', 'firefox'], 'Playwright WebKit derlemesinde HLS yok')) {
            await testStitched(browser);
            await testStitchedSkip(browser);
            await testInterstitial(browser);
            await testInterstitialUri(browser);
        }
    } finally {
        await browser.close();
    }
    console.log(failures === 0 ? '\nTÜM TESTLER GEÇTİ' : `\n${failures} TEST BAŞARISIZ`);
    process.exit(failures === 0 ? 0 : 1);
})();
