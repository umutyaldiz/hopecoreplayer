// HopeCorePlayer — Faz 6 (SCTE-35 canlı reklam, live wall clock, DAI)
// Playwright doğrulama scripti. SCTE-35 ve DAI, window.google.ima(.dai)
// tamamen mock'lanarak test ediliyor (gerçek IMA/DAI ağ istekleri bu tür
// ortamlarda başarısız oluyor) — SCTE sinyalleri gerçek native
// `<video>.textTracks` (kind=metadata, cuechange) ile, mock'suz sürülüyor.
// Live wall clock, gerçek bir canlı stream'e ihtiyaç duymadan
// `video.duration`/`video.seekable`'ı Object.defineProperty ile override
// ederek test ediliyor.
import { launchBrowser, only } from './_browser.mjs';
import { readFileSync } from 'fs';

const BASE = `http://localhost:${process.env.HOPE_TEST_PORT ?? 5183}`;
let failures = 0;
const ok = (cond, msg) => {
    if (cond) console.log(`  OK  ${msg}`);
    else { console.log(`  FAIL ${msg}`); failures++; }
};

const MOCK_IMA = readFileSync(new URL('./_mock-ima.js', import.meta.url), 'utf8');
const MOCK_DAI = readFileSync(new URL('./_mock-dai.js', import.meta.url), 'utf8');

async function openFeature(browser, feature, { initScripts = [] } = {}) {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    const consoleErrors = [];
    page.on('pageerror', (err) => consoleErrors.push(String(err)));
    for (const script of initScripts) await page.addInitScript(script);
    await page.goto(`${BASE}/?feature=${feature}`);
    await page.waitForSelector('hope-player');
    await page.waitForFunction(() => {
        const el = document.getElementById('player');
        return !!(el && el.shadowRoot && el.shadowRoot.querySelector('video'));
    });
    if (consoleErrors.length) console.log('  console errors:', consoleErrors);
    return page;
}

async function collectChunkUrls(browser, feature, initScripts = []) {
    const page = await browser.newPage();
    const urls = new Set();
    page.on('request', (req) => { if (/\/chunks\//.test(req.url())) urls.add(req.url()); });
    for (const script of initScripts) await page.addInitScript(script);
    await page.goto(`${BASE}/${feature ? `?feature=${feature}` : ''}`);
    await page.waitForSelector('hope-player');
    await page.waitForFunction(() => {
        const el = document.getElementById('player');
        return !!(el && el.shadowRoot && el.shadowRoot.querySelector('video'));
    });
    await page.waitForTimeout(300);
    await page.close();
    return urls;
}

async function testPluginIsolation(browser) {
    console.log('\n[1] Plugin izolasyonu: live-wall-clock ve DAI yalnızca kendi feature\'ı açıkken yeni chunk indiriyor mu?');
    const baseline = await collectChunkUrls(browser, null);

    const withClock = await collectChunkUrls(browser, 'live-clock');
    ok([...withClock].some((u) => !baseline.has(u)), '?feature=live-clock → en az 1 yeni chunk');

    const withDai = await collectChunkUrls(browser, 'dai', [MOCK_DAI]);
    ok([...withDai].some((u) => !baseline.has(u)), '?feature=dai → en az 1 yeni chunk');
}

/** Player'ın SCTE-35 okuyucusunun yayınladığı reklam arası olayı (sinyal çözümü scte35.e2e.mjs'te). */
async function breakEvent(page, type, detail) {
    await page.evaluate(({ type, detail }) => document.getElementById('player').dispatchEvent(new CustomEvent(type, { detail })), { type, detail });
}

async function testScte35(browser) {
    console.log('\n[2] SCTE-35: OUT sinyali reklam istiyor, IN sinyali (reklam bitmemiş olsa bile) içeriğe döndürüyor mu?');
    const page = await openFeature(browser, 'scte35', { initScripts: [MOCK_IMA] });
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await page.waitForTimeout(100);

    await breakEvent(page, 'hp:adbreakstart', { id: 't1', duration: 5, remaining: 5 });
    await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'requestAds'), { timeout: 2000 });
    const log1 = await page.evaluate(() => window.__adsLog);
    const req = log1.find((e) => e.ev === 'requestAds');
    ok(req?.adTagUrl?.startsWith('https://example.com/vast/live'), `OUT sinyali sonrası adTagLive isteniyor (${req?.adTagUrl?.slice(0, 50)})`);

    // Reklamı "başlat" (ADS_MANAGER_LOADED + CONTENT_PAUSE_REQUESTED).
    await page.evaluate(() => {
        const loader = window.__mockIma.adsLoaderInstances[0];
        const mgr = new window.google.ima.AdsManager();
        window.__mockIma.adsManagerInstances.push(mgr);
        loader.dispatch('adsManagerLoaded', new window.google.ima.AdsManagerLoadedEvent(mgr));
        mgr.dispatch('contentPauseRequested', new window.google.ima.AdEvent('contentPauseRequested'));
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').paused, { timeout: 2000 });

    // IN sinyali gelir — reklam IMA tarafında hâlâ "oynuyor" olsa bile içeriğe dönülmeli.
    await breakEvent(page, 'hp:adbreakend', { id: 't1', reason: 'signal' });
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('video').paused, { timeout: 2000 });
    ok(true, 'IN sinyali sonrası içerik (reklam tamamlanmamış olsa bile) devam etti');
    await page.close();
}

async function testScte35Timeout(browser) {
    console.log('\n[3] SCTE-35: IMA breakTimeoutMs içinde cevap vermezse içerik otomatik devam ediyor mu?');
    const page = await openFeature(browser, 'scte35', { initScripts: [MOCK_IMA] });
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await page.waitForTimeout(100);

    await breakEvent(page, 'hp:adbreakstart', { id: 't1', duration: 5, remaining: 5 });
    await page.waitForFunction(() => window.__adsLog.some((e) => e.ev === 'requestAds'), { timeout: 2000 });
    // IMA'dan hiç cevap simüle ETMİYORUZ — demo config breakTimeoutMs=2000.
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('video').paused, { timeout: 4000 });
    ok(true, 'breakTimeoutMs (2000ms) sonunda içerik otomatik devam etti (IMA hiç cevap vermedi)');
    await page.close();
}

async function testLiveWallClock(browser) {
    console.log('\n[4] LiveWallClock: canlı yayın olarak işaretlenince saat gösteriliyor, hover\'da tooltip çıkıyor mu?');
    const page = await openFeature(browser, 'live-clock');

    // Gerçek bir canlı stream olmadığı için video.duration/seekable'ı
    // override ederek "canlı" simüle ediyoruz.
    await page.evaluate(() => {
        const video = document.getElementById('player').shadowRoot.querySelector('video');
        Object.defineProperty(video, 'duration', { value: Infinity, configurable: true });
        const fakeSeekable = {
            length: 1,
            start: () => 0,
            end: () => 120, // 120sn'lik DVR penceresi
        };
        Object.defineProperty(video, 'seekable', { value: fakeSeekable, configurable: true });
        Object.defineProperty(video, 'currentTime', { value: 100, writable: true, configurable: true });
    });
    await page.waitForTimeout(1200); // saat 1sn'lik tick ile güncelleniyor

    const clockText = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="live-clock"]')?.textContent ?? '');
    ok(/^\d{2}:\d{2}:\d{2}$/.test(clockText.trim()), `canlı saat HH:MM:SS formatında gösteriliyor ("${clockText}")`);

    // Seekbar'a hover (tooltipMode:'both' demo config → 2 satır).
    const seekBar = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelector('[part="seek-bar"]'));
    const box = await seekBar.asElement().boundingBox();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    await page.waitForTimeout(100);

    const tooltipInfo = await page.evaluate(() => {
        const el = document.getElementById('player').shadowRoot.querySelector('[part="live-tooltip"]');
        return { hidden: el.className.includes('hp:hidden'), lineCount: el.children.length };
    });
    ok(!tooltipInfo.hidden, 'hover sırasında live tooltip görünür');
    ok(tooltipInfo.lineCount === 2, `tooltipMode:'both' → 2 satır (saat + "-Nsn") gösteriliyor (${tooltipInfo.lineCount})`);
    await page.close();
}

async function testLiveBadge(browser) {
    console.log('\n[4c] İstek üzerine: canlı yayında süre etiketi yerine "● CANLI" rozeti — uçta kırmızı, geride gri, tıklayınca canlıya dönüyor mu?');
    const page = await openFeature(browser, 'live-clock');
    const read = () =>
        page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const badge = root.querySelector('[part="live-badge"]');
            const timeLabel = badge.previousElementSibling;
            return {
                badgeVisible: getComputedStyle(badge).display !== 'none',
                timeVisible: getComputedStyle(timeLabel).display !== 'none',
                text: badge.textContent,
                behind: badge.hasAttribute('data-behind'),
                dot: getComputedStyle(badge.querySelector('.hp-live-dot')).backgroundColor,
                t: root.querySelector('video').currentTime,
            };
        });

    const vod = await read();
    ok(!vod.badgeVisible && vod.timeVisible, 'normal (VOD) videoda rozet YOK, süre etiketi var');

    await page.evaluate(() => {
        const el = document.getElementById('player');
        window.__live = [];
        el.addEventListener('hp:live', (e) => window.__live.push(e.detail));
        const video = el.shadowRoot.querySelector('video');
        Object.defineProperty(video, 'duration', { value: Infinity, configurable: true });
        Object.defineProperty(video, 'seekable', { value: { length: 0, start: () => 0, end: () => 0 }, configurable: true });
        Object.defineProperty(video, 'buffered', { value: { length: 1, start: () => 0, end: () => 120 }, configurable: true });
        Object.defineProperty(video, 'currentTime', { value: 118, writable: true, configurable: true });
        video.dispatchEvent(new Event('durationchange'));
    });
    const atEdge = await read();
    ok(atEdge.badgeVisible && !atEdge.timeVisible, 'canlıda rozet görünüyor, "0:00 / 0:00" süre etiketi gizli');
    ok(atEdge.text === 'CANLI', `rozet metni "CANLI" (${atEdge.text})`);
    ok(!atEdge.behind && atEdge.dot === 'rgb(255, 0, 0)', `canlı uçta nokta kırmızı (${atEdge.dot})`);

    await page.evaluate(() => {
        const video = document.getElementById('player').shadowRoot.querySelector('video');
        video.currentTime = 60;
        video.dispatchEvent(new Event('timeupdate'));
    });
    // Noktanın 160ms background-color geçişi bitsin — aksi halde ara (kırmızımsı) renk okunur.
    // Geçiş bitene kadar (yükte sabit süre yetmiyor).
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.getAnimations().some((a) => a instanceof CSSTransition), null, { timeout: 3000 }).catch(() => {});
    const behind = await read();
    // Gri = renk kanalları birbirine yakın (kırmızının baskın olmadığı) bir değer.
    const channels = await page.evaluate((c) => {
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    }, behind.dot);
    const isGray = Math.max(...channels) - Math.min(...channels) < 30;
    ok(behind.behind && isGray, `geriye sarılınca "geride" — nokta gri (${behind.dot} → rgb ${channels.join(',')})`);

    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="live-badge"]').click());
    const back = await read();
    ok(Math.abs(back.t - 119) < 0.01 && !back.behind, `rozete tıklayınca canlı uca döndü (currentTime=${back.t})`);
    const live = await page.evaluate(() => window.__live);
    ok(
        live.length === 3 && live[0].atLiveEdge && !live[1].atLiveEdge && live[1].behind === 60 && live[2].atLiveEdge,
        `hp:live uç → geride (60 sn) → uç (${JSON.stringify(live)})`
    );

    await page.evaluate(() => document.getElementById('player').setAttribute('locale', 'en'));
    await page.waitForTimeout(100);
    const en = await read();
    ok(en.text === 'LIVE', `locale="en" → "LIVE" (${en.text})`);
    await page.close();
}

const MASTER_3 = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=854x480\nv480.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=650000,RESOLUTION=640x360\nv360.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=450000,RESOLUTION=426x240\nv240.m3u8\n';
const MEDIA_PL = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:4,\nseg0.ts\n#EXT-X-ENDLIST\n';

async function qualityMenu(page) {
    return page.evaluate(async () => {
        const root = document.getElementById('player').shadowRoot;
        root.querySelector('[aria-label="Ayarlar"]').click();
        await new Promise((r) => setTimeout(r, 120));
        const row = Array.from(root.querySelectorAll('.hp-chip-panel button')).find((b) => /Kalite/.test(b.textContent));
        if (!row) return null;
        row.click();
        await new Promise((r) => setTimeout(r, 120));
        return Array.from(root.querySelectorAll('.hp-chip-panel button')).slice(1).map((b) => b.textContent.trim());
    });
}

async function testHlsQualityMenuInChrome(browser) {
    console.log('\n[4e] Chrome native HLS "maybe" dese bile hls.js kullanılıyor ve kalite menüsünde seviyeler var mı?');
    if (!only(['chromium', 'firefox'], 'Playwright WebKit derlemesinde HLS yok (MSE de Apple yerel HLS oynatıcısı da yok); gerçek Safari ayrıca doğrulanır')) return;
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.route('https://hls-q.example.test/**', (route) => {
        const u = route.request().url();
        const headers = { 'access-control-allow-origin': '*' };
        if (u.endsWith('master.m3u8')) return route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: MASTER_3, headers });
        if (u.endsWith('.m3u8')) return route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: MEDIA_PL, headers });
        return route.fulfill({ status: 404, body: '', headers });
    });
    await page.addInitScript(() => {
        const orig = HTMLMediaElement.prototype.canPlayType;
        HTMLMediaElement.prototype.canPlayType = function (t) {
            return /mpegurl/i.test(t) ? 'maybe' : orig.call(this, t);
        };
    });
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    await page.evaluate(() => { document.getElementById('player').options = { src: 'https://hls-q.example.test/master.m3u8', muted: true }; });
    await page.waitForFunction(() => document.getElementById('player').playbackEngine?.engine === 'hls.js', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(800);
    const engine = await page.evaluate(() => document.getElementById('player').playbackEngine);
    ok(engine?.engine === 'hls.js', `Chrome'da hls.js seçildi (${JSON.stringify(engine)})`);
    const q = await qualityMenu(page);
    ok(JSON.stringify(q) === JSON.stringify(['Oto', '480p', '360p', '240p']), `kalite menüsü: ${JSON.stringify(q)}`);
    await page.close();
}

async function testHlsCorsFallsBackToNative(browser) {
    console.log('\n[4f] CORS izni olmayan HLS: hls.js indiremeyince native HLS\'e düşüyor, oynuyor ve eski kalite listesi kalmıyor mu?');
    if (!only(['chromium'], 'yalnızca hem hls.js hem tarayıcının yerel HLS oynatıcısı olan motorda anlamlı (Firefox yerel HLS içermez)')) return;
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    let jsFetch = 0;
    // hls.js (fetch/XHR) isteğine CORS başlığı yok → engellenir; native medya isteği (CORS'a tabi değil) geçer.
    await page.route('https://hls-nocors.example.test/**', (route) => {
        const req = route.request();
        const isMedia = req.resourceType() === 'media';
        if (!isMedia) jsFetch++;
        const u = req.url();
        const body = u.endsWith('master.m3u8') ? MASTER_3 : u.endsWith('.m3u8') ? MEDIA_PL : '';
        return route.fulfill({ status: body ? 200 : 404, contentType: 'application/vnd.apple.mpegurl', body, headers: isMedia ? {} : { 'access-control-allow-origin': 'denied' } });
    });
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    // Önce çok kaliteli MP4 kaynağı (menüde "Kalite" olsun), sonra CORS'suz HLS.
    await page.evaluate(() => { document.getElementById('player').options = { sources: [{ src: '/sample.mp4', label: '720p', selected: true }, { src: '/sample.mp4', label: '360p' }], muted: true }; });
    await page.waitForTimeout(300);
    await page.evaluate(() => { document.getElementById('player').options = { src: 'https://hls-nocors.example.test/master.m3u8', muted: true }; });
    await page.waitForFunction(() => document.getElementById('player').playbackEngine?.reason === 'hlsjs-failed', { timeout: 10000 }).catch(() => {});
    const engine = await page.evaluate(() => document.getElementById('player').playbackEngine);
    ok(jsFetch > 0 && engine?.engine === 'native-hls' && engine?.reason === 'hlsjs-failed', `hls.js CORS'a takıldı → native HLS (${JSON.stringify(engine)})`);
    const q = await qualityMenu(page);
    ok(q === null, `önceki MP4 kaynağının kalite listesi menüde kalmadı (${JSON.stringify(q)})`);
    await page.close();
}

const MASTER_AV =
    '#EXTM3U\n' +
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="stream_1",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,URI="a-en.m3u8"\n' +
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Türkçe dublaj",LANGUAGE="tr",DEFAULT=NO,AUTOSELECT=YES,URI="a-tr.m3u8"\n' +
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="sub_0",LANGUAGE="de",DEFAULT=NO,AUTOSELECT=YES,URI="s-de.m3u8"\n' +
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Español",LANGUAGE="es",DEFAULT=NO,AUTOSELECT=YES,URI="s-es.m3u8"\n' +
    '#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=854x480,AUDIO="aud",SUBTITLES="subs"\nv480.m3u8\n' +
    '#EXT-X-STREAM-INF:BANDWIDTH=450000,RESOLUTION=426x240,AUDIO="aud",SUBTITLES="subs"\nv240.m3u8\n';
const SUB_PL = '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:4,\ns0.vtt\n#EXT-X-ENDLIST\n';

async function openHlsMock(browser, options) {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    const requests = [];
    await page.route('https://hls-av.example.test/**', (route) => {
        const u = route.request().url();
        requests.push(u.split('/').pop());
        const headers = { 'access-control-allow-origin': route.request().headers()['origin'] ?? '*', 'access-control-allow-credentials': 'true' };
        if (u.endsWith('master.m3u8')) return route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: MASTER_AV, headers });
        if (/\/s-[a-z]+\.m3u8$/.test(u)) return route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: SUB_PL, headers });
        if (u.endsWith('.m3u8')) return route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: MEDIA_PL, headers });
        if (u.endsWith('.vtt')) return route.fulfill({ status: 200, contentType: 'text/vtt', body: 'WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nHallo\n', headers });
        return route.fulfill({ status: 404, body: '', headers });
    });
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    await page.evaluate((options) => { document.getElementById('player').options = { src: 'https://hls-av.example.test/master.m3u8', muted: true, ...options }; }, options);
    await page.waitForFunction(() => document.getElementById('player').hls?.audioTracks?.length === 2, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    return { page, requests };
}

/** Ayarlar → `row` alt menüsünün satırları; `pick` verilirse o satıra tıklar. */
async function settingsSubmenu(page, row, pick) {
    return page.evaluate(async ({ row, pick }) => {
        const root = document.getElementById('player').shadowRoot;
        const wait = () => new Promise((r) => setTimeout(r, 120));
        root.querySelector('[aria-label="Ayarlar"]').click();
        await wait();
        const btn = Array.from(root.querySelectorAll('.hp-chip-panel button')).find((b) => b.textContent.trim().startsWith(row));
        if (!btn) {
            root.querySelector('[aria-label="Ayarlar"]').click();
            return null;
        }
        btn.click();
        await wait();
        const items = Array.from(root.querySelectorAll('.hp-chip-panel button')).slice(1);
        const labels = items.map((b) => b.textContent.trim());
        if (pick) items.find((b) => b.textContent.trim().startsWith(pick))?.click();
        await wait();
        if (!root.querySelector('.hp-chip-panel').classList.contains('hp:hidden')) root.querySelector('[aria-label="Ayarlar"]').click();
        return labels;
    }, { row, pick });
}

async function testHlsAudioAndSubtitleMenus(browser) {
    console.log('\n[4g] HLS: alternatif ses izleri "Ses" menüsünde, manifest altyazıları altyazı menüsünde (<track> olmadan), seçim hls.js\'e gidiyor');
    if (!only(['chromium', 'firefox'], 'Playwright WebKit derlemesinde HLS yok (MSE de Apple yerel HLS oynatıcısı da yok); gerçek Safari ayrıca doğrulanır')) return;
    const { page } = await openHlsMock(browser, {});
    try {
        const audio = await settingsSubmenu(page, 'Ses');
        ok(JSON.stringify(audio) === JSON.stringify(['İngilizce', 'Türkçe dublaj']), `ses menüsü: teknik ad dil adına çevrildi, gerçek ad korundu ${JSON.stringify(audio)}`);
        await settingsSubmenu(page, 'Ses', 'Türkçe dublaj');
        const audioTrack = await page.evaluate(() => document.getElementById('player').hls.audioTrack);
        ok(audioTrack === 1, `"Türkçe dublaj" seçilince hls.audioTrack = 1 (${audioTrack})`);

        const subs = await settingsSubmenu(page, 'Altyazı');
        ok(JSON.stringify(subs) === JSON.stringify(['Kapalı', 'Almanca', 'Español']), `altyazı menüsü: manifest altyazıları ${JSON.stringify(subs)}`);
        await settingsSubmenu(page, 'Altyazı', 'Español');
        let st = await page.evaluate(() => {
            const el = document.getElementById('player');
            const v = el.shadowRoot.querySelector('video');
            const es = Array.from(v.textTracks).find((t) => t.label === 'Español');
            return { sub: el.hls.subtitleTrack, mode: es?.mode, trackEls: v.querySelectorAll('track').length };
        });
        ok(st.sub === 1 && st.mode === 'hidden' && st.trackEls === 0, `"Español" seçildi → hls.subtitleTrack 1, iz hidden (bizim katman çizer), <track> yok ${JSON.stringify(st)}`);
        await settingsSubmenu(page, 'Altyazı', 'Kapalı');
        st = await page.evaluate(() => ({ sub: document.getElementById('player').hls.subtitleTrack }));
        ok(st.sub === -1, `altyazı kapatılınca hls.subtitleTrack -1 (${st.sub})`);

        // Altyazısız/tek sesli kaynağa geçince menüler temizleniyor.
        await page.evaluate(() => { document.getElementById('player').options = { src: '/sample.mp4', muted: true }; });
        await page.waitForTimeout(400);
        ok((await settingsSubmenu(page, 'Ses')) === null && (await settingsSubmenu(page, 'Altyazı')) === null, 'MP4\'e geçince "Ses" ve "Altyazı" menüleri kalktı');
    } finally {
        await page.close();
    }
}

async function testHlsLightBuild(browser) {
    console.log('\n[4k] hls.build: "light" — hafif hls.js paketi iniyor (tam paket inmiyor), kalite menüsü çalışıyor, ses/altyazı menüsü yok');
    if (!only(['chromium', 'firefox'], 'Playwright WebKit derlemesinde HLS yok (MSE de Apple yerel HLS oynatıcısı da yok)')) return;
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    const chunks = [];
    page.on('request', (r) => {
        // Vite dev sunucusu değişen dosyaya ?t=… ekleyebilir.
        const m = /\/chunks\/(hls(?:Light)?)-[\w-]+\.js(?:\?.*)?$/.exec(r.url());
        if (m) chunks.push(m[1]);
    });
    await page.route('https://hls-av.example.test/**', (route) => {
        const u = route.request().url();
        const headers = { 'access-control-allow-origin': '*' };
        if (u.endsWith('master.m3u8')) return route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: MASTER_AV, headers });
        if (u.endsWith('.m3u8')) return route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: /\/s-/.test(u) ? SUB_PL : MEDIA_PL, headers });
        return route.fulfill({ status: 404, body: '', headers });
    });
    try {
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.evaluate(() => { document.getElementById('player').options = { src: 'https://hls-av.example.test/master.m3u8', muted: true, hls: { build: 'light' } }; });
        await page.waitForFunction(() => (document.getElementById('player').hls?.levels?.length ?? 0) === 2, { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(400);
        const info = await page.evaluate(() => document.getElementById('player').playbackEngine);
        ok(info.engine === 'hls.js' && info.build === 'light', `playbackEngine hafif paketi bildiriyor ${JSON.stringify(info)}`);
        ok(chunks.includes('hlsLight') && !chunks.includes('hls'), `yalnızca hafif paket indi (${chunks.join(', ') || 'hiçbiri'})`);
        const q = await qualityMenu(page);
        ok(Array.isArray(q) && q.length >= 2, `kalite menüsü çalışıyor ${JSON.stringify(q)}`);
        // qualityMenu paneli açık bırakıyor — kapat ki aşağıdaki menü kontrolü panelin açılışını görsün.
        await page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            if (!root.querySelector('.hp-chip-panel')?.classList.contains('hp:hidden')) root.querySelector('[aria-label="Ayarlar"]').click();
        });
        await page.waitForTimeout(150);
        const opened = await page.evaluate(async () => {
            const root = document.getElementById('player').shadowRoot;
            root.querySelector('[aria-label="Ayarlar"]').click();
            await new Promise((r) => setTimeout(r, 120));
            const rows = Array.from(root.querySelectorAll('.hp-chip-panel button')).map((b) => b.textContent.trim());
            root.querySelector('[aria-label="Ayarlar"]').click();
            return rows;
        });
        ok(opened.some((r) => r.startsWith('Kalite')), `ayarlar paneli açıldı ${JSON.stringify(opened)}`);
        await page.waitForTimeout(150);
        const audio = await settingsSubmenu(page, 'Ses');
        const subs = await settingsSubmenu(page, 'Altyazı');
        ok(audio === null && subs === null, `hafif pakette yayın ses izi / altyazı menüsü yok (beklenen) ses=${JSON.stringify(audio)} altyazı=${JSON.stringify(subs)}`);
    } finally {
        await page.close();
    }
}

async function testHlsOptions(browser) {
    console.log('\n[4h] options.hls: config hls.js\'e aynen geçiyor, withCredentials, engine: "native"');
    if (!only(['chromium', 'firefox'], 'Playwright WebKit derlemesinde HLS yok (MSE de Apple yerel HLS oynatıcısı da yok); gerçek Safari ayrıca doğrulanır')) return;
    let { page } = await openHlsMock(browser, { hls: { config: { maxBufferLength: 12, backBufferLength: 30, capLevelToPlayerSize: true }, withCredentials: true } });
    try {
        const cfg = await page.evaluate(() => {
            const c = document.getElementById('player').hls.config;
            return { maxBufferLength: c.maxBufferLength, backBufferLength: c.backBufferLength, cap: c.capLevelToPlayerSize, native: c.renderTextTracksNatively, xhr: typeof c.xhrSetup, fetch: typeof c.fetchSetup, liveInf: c.liveDurationInfinity };
        });
        ok(cfg.maxBufferLength === 12 && cfg.backBufferLength === 30 && cfg.cap === true, `buffer/ABR ayarları hls.js'te ${JSON.stringify(cfg)}`);
        ok(cfg.native === false && cfg.xhr === 'function' && cfg.fetch === 'function', 'hls.js <track> oluşturmuyor (renderTextTracksNatively: false), withCredentials istek kancaları kurulu');
        ok(cfg.liveInf === true, 'hls.js canlıda duration = Infinity veriyor (liveDurationInfinity) — canlı rozeti / duvar saati / DVR buna bağlı');
    } finally {
        await page.close();
    }

    // engine: 'native' — tarayıcı "maybe" diyorsa hls.js yerine native HLS.
    page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    try {
        await page.addInitScript(() => {
            const orig = HTMLMediaElement.prototype.canPlayType;
            HTMLMediaElement.prototype.canPlayType = function (t) {
                return /mpegurl/i.test(t) ? 'maybe' : orig.call(this, t);
            };
        });
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.evaluate(() => { document.getElementById('player').options = { src: 'https://hls-av.example.test/master.m3u8', muted: true, hls: { engine: 'native' } }; });
        await page.waitForTimeout(500);
        const engine = await page.evaluate(() => ({ info: document.getElementById('player').playbackEngine, hls: document.getElementById('player').hls }));
        ok(engine.info.engine === 'native-hls' && engine.info.reason === 'option' && engine.hls === null, `engine: 'native' → native HLS, player.hls null ${JSON.stringify(engine)}`);
    } finally {
        await page.close();
    }
}

async function testLiveDvrSeekBar(browser) {
    console.log('\n[4l] Canlı DVR: seek bar geri sarma penceresinde çalışıyor (tıklama, hover "-0:45"), canlıdayken thumb en sağda, pencere kısaysa pasif, liveSeekBar: false gizliyor');
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    try {
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video')?.readyState >= 1);
        const setWindow = (start, end, t) =>
            page.evaluate(({ start, end, t }) => {
                const video = document.getElementById('player').shadowRoot.querySelector('video');
                let current = t;
                Object.defineProperty(video, 'duration', { value: Infinity, configurable: true });
                Object.defineProperty(video, 'seekable', { value: { length: 1, start: () => start, end: () => end }, configurable: true });
                Object.defineProperty(video, 'buffered', { value: { length: 1, start: () => start, end: () => end }, configurable: true });
                Object.defineProperty(video, 'currentTime', { get: () => current, set: (v) => { current = v; }, configurable: true });
                video.dispatchEvent(new Event('durationchange'));
                video.dispatchEvent(new Event('timeupdate'));
            }, { start, end, t });
        const state = () =>
            page.evaluate(() => {
                const root = document.getElementById('player').shadowRoot;
                const bar = root.querySelector('[part="seek-bar"]');
                return {
                    active: !bar.hasAttribute('data-no-duration'),
                    t: Math.round(root.querySelector('video').currentTime * 10) / 10,
                    hover: root.querySelector('[part="seek-time"]')?.hasAttribute('data-visible') ? root.querySelector('[part="seek-time"]').textContent : null,
                    behind: root.querySelector('[part="live-badge"]').hasAttribute('data-behind'),
                    // Thumb'ın seek bar üzerindeki yeri (0 = sol, 1 = sağ uç).
                    thumb: (() => {
                        const r = bar.getBoundingClientRect();
                        const t = root.querySelector('[part="seek-thumb"]').getBoundingClientRect();
                        return Math.round(((t.left + t.width / 2 - r.left) / r.width) * 100) / 100;
                    })(),
                    hidden: getComputedStyle(bar).display === 'none',
                };
            });
        const box = await page.evaluate(() => { const r = document.getElementById('player').shadowRoot.querySelector('[part="seek-bar"]').getBoundingClientRect(); return { x: r.left, w: r.width, y: r.top + r.height / 2 }; });

        await setWindow(100, 160, 158);
        let s = await state();
        ok(s.active && !s.behind, `60 sn'lik pencere → seek bar aktif, uçta "canlı" ${JSON.stringify(s)}`);
        // Canlıyı izlerken (uçtan 2 sn geride — HLS'in doğal gecikmesi) thumb sağ uçta: rozet "canlı" derken seek bar "geride" göstermesin.
        ok(s.thumb >= 0.98, `canlıdayken thumb en sağda (${s.thumb})`);
        await page.mouse.move(box.x + box.w * 0.25, box.y);
        await page.waitForTimeout(150);
        s = await state();
        ok(s.hover === '-0:45', `hover: canlıdan ne kadar geride (${s.hover})`);
        await page.mouse.click(box.x + box.w * 0.25, box.y);
        // Taklit currentTime gerçek video gibi timeupdate göndermiyor.
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').dispatchEvent(new Event('timeupdate')));
        await page.waitForTimeout(150);
        s = await state();
        ok(Math.abs(s.t - 115) < 1 && s.behind, `%25'e tıklayınca pencere içinde 115. saniyeye gidildi, rozet "geride" ${JSON.stringify(s)}`);
        // Atlamada thumb 100 ms kayar — yavaş makinede (Docker WebKit) bitmesini bekle.
        for (let i = 0; i < 15 && Math.abs(s.thumb - 0.25) >= 0.04; i++) {
            await page.waitForTimeout(100);
            s = await state();
        }
        ok(Math.abs(s.thumb - 0.25) < 0.04, `geride → thumb pencerede doğru yerde (${s.thumb})`);
        await page.mouse.click(box.x + box.w - 1, box.y);
        await page.waitForTimeout(150);
        s = await state();
        ok(s.t <= 159.1 && s.t > 158, `en sağa tıklama tam uca değil 1 sn gerisine (${s.t})`);

        await setWindow(155, 160, 159);
        s = await state();
        ok(!s.active && s.hover === null, `5 sn'lik pencere (geri sarmasız yayın) → seek bar pasif, hover zamanı gizli ${JSON.stringify(s)}`);

        // liveSeekBar: false → canlıda seek bar gizli; VOD'a dönünce görünür.
        await page.evaluate(() => {
            const el = document.getElementById('player');
            el.options = { ...el.options, liveSeekBar: false };
        });
        await page.waitForTimeout(200);
        await setWindow(100, 160, 158);
        s = await state();
        ok(s.hidden && !(await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="live-badge"]').style.display === 'none')), `liveSeekBar: false → canlıda seek bar gizli, CANLI rozeti duruyor `);
        await page.evaluate(() => {
            const video = document.getElementById('player').shadowRoot.querySelector('video');
            Object.defineProperty(video, 'duration', { value: 60, configurable: true });
            video.dispatchEvent(new Event('durationchange'));
            video.dispatchEvent(new Event('timeupdate'));
        });
        s = await state();
        ok(!s.hidden, 'liveSeekBar: false VOD\'u etkilemiyor (seek bar görünür)');
    } finally {
        await page.close();
    }
}

async function testHlsFatalErrorScreen(browser) {
    console.log('\n[4j] hls.js kurtarılamayan ağ hatası (kalite listesi 404) → hata ekranı açılıyor (video.error oluşmasa da)');
    if (!only(['chromium', 'firefox'], 'Playwright WebKit derlemesinde HLS yok (MSE de Apple yerel HLS oynatıcısı da yok); gerçek Safari ayrıca doğrulanır')) return;
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    try {
        await page.route('https://hls-dead.example.test/**', (route) => {
            const u = route.request().url();
            const headers = { 'access-control-allow-origin': '*' };
            if (u.endsWith('master.m3u8')) return route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: MASTER_3, headers });
            return route.fulfill({ status: 404, body: '', headers });
        });
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.evaluate(() => {
            document.getElementById('player').options = { src: 'https://hls-dead.example.test/master.m3u8', muted: true, hls: { config: { levelLoadingMaxRetry: 0, levelLoadingRetryDelay: 50 } } };
        });
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('[part="error-screen"]').hasAttribute('data-visible'), { timeout: 15000 }).catch(() => {});
        const r = await page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const e = root.querySelector('[part="error-screen"]');
            return { visible: e.hasAttribute('data-visible'), code: root.querySelector('.hp-error-code').textContent, videoError: root.querySelector('video').error };
        });
        ok(r.visible && r.code === 'Hata kodu 2' && r.videoError === null, `hata ekranı açıldı: "${r.code}" (video.error: ${r.videoError})`);
        await page.evaluate(() => { document.getElementById('player').options = { src: '/sample.mp4', muted: true }; });
        await page.waitForTimeout(300);
        const closed = await page.evaluate(() => !document.getElementById('player').shadowRoot.querySelector('[part="error-screen"]').hasAttribute('data-visible'));
        ok(closed, 'yeni kaynak yüklenince hata ekranı kapandı');
    } finally {
        await page.close();
    }
}

async function testNativeHlsFallsBackToHlsJs(browser) {
    console.log('\n[4d] Safari: HLS varsayılanda hls.js (kalite menüsü); DRM (FairPlay) ve engine: "native" ile kendi oynatıcısı');
    if (!only(['chromium', 'firefox'], 'Playwright WebKit derlemesinde HLS yok (MSE de Apple yerel HLS oynatıcısı da yok); gerçek Safari ayrıca doğrulanır')) return;
    const page = await browser.newPage({
        viewport: { width: 800, height: 600 },
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    });
    await page.route('https://hls.example.test/**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\nseg0.ts\n#EXT-X-ENDLIST\n' })
    );
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    // Her çağrıda farklı adres — aynı kaynak yeniden yüklenmez.
    let n = 0;
    const engineFor = async (extra) => {
        n++;
        // İlk karar kaydedilir: kendi oynatıcısı bu sahte yayını oynatamayınca yedek olarak hls.js'e geçilebilir.
        return page.evaluate(
            ({ extra, n }) =>
                new Promise((res) => {
                    const el = document.getElementById('player');
                    el.options = { src: `https://hls.example.test/live/index.m3u8?v=${n}`, muted: true, ...extra };
                    const t0 = performance.now();
                    const poll = () => {
                        const e = el.playbackEngine;
                        if ((e?.engine === 'hls.js' || e?.engine === 'native-hls') && el.shadowRoot.querySelector('video').src) return res(e);
                        if (performance.now() - t0 > 3000) return res(e);
                        setTimeout(poll, 5);
                    };
                    setTimeout(poll, 5);
                }),
            { extra, n }
        );
    };
    const auto = await engineFor({});
    ok(auto.engine === 'hls.js', `Safari + MSE, varsayılan → hls.js (${JSON.stringify(auto)})`);
    // Kendi HLS oynatıcısı olmayan tarayıcıda (Firefox) bu iki yol yok — hls.js'te kalınır.
    const canNative = await page.evaluate(() => document.createElement('video').canPlayType('application/vnd.apple.mpegurl') !== '');
    if (canNative) {
        const drm = await engineFor({ drm: { fairplay: { licenseUrl: 'https://license.example.test/fps', certificateUrl: 'https://license.example.test/cert' } } });
        ok(drm.engine === 'native-hls' && drm.reason === 'apple-native', `Safari + DRM → kendi oynatıcısı (${JSON.stringify(drm)})`);
        const native = await engineFor({ hls: { engine: 'native' } });
        ok(native.engine === 'native-hls' && native.reason === 'option', `engine: 'native' → kendi oynatıcısı (${JSON.stringify(native)})`);
    }
    await page.close();
}

async function testLiveWallClockNativeHlsEmptySeekable(browser) {
    console.log('\n[4b] KRİTİK REGRESYON: native HLS (güncel Chromium) — canlıda `seekable` BOŞ, yalnızca `buffered` dolu: saat yine gösteriliyor mu?');
    const page = await openFeature(browser, 'live-clock');
    // Gerçek bug (bulundu — docs canlı demosu): Chromium HLS'i native
    // oynatınca DVR'sız canlı yayında seekable boş kalıyor; eski isLive()
    // seekable.length > 0 şart koştuğu için saat hiç görünmüyordu.
    await page.evaluate(() => {
        const video = document.getElementById('player').shadowRoot.querySelector('video');
        Object.defineProperty(video, 'duration', { value: Infinity, configurable: true });
        Object.defineProperty(video, 'seekable', { value: { length: 0, start: () => 0, end: () => 0 }, configurable: true });
        Object.defineProperty(video, 'buffered', { value: { length: 1, start: () => 0, end: () => 30 }, configurable: true });
        Object.defineProperty(video, 'currentTime', { value: 25, writable: true, configurable: true });
    });
    await page.waitForTimeout(1200);
    const clock = await page.evaluate(() => {
        const el = document.getElementById('player').shadowRoot.querySelector('[part="live-clock"]');
        return { text: el?.textContent ?? '', hidden: el?.className.includes('hp:hidden') };
    });
    ok(!clock.hidden && /^\d{2}:\d{2}:\d{2}$/.test(clock.text.trim()), `seekable boşken de saat görünüyor ("${clock.text}")`);
    await page.close();
}

async function testDai(browser) {
    console.log('\n[5] DAI: requestStream doğru assetKey ile çağrılıyor, LOADED → stream URL yükleniyor, AD_BREAK_STARTED/ENDED seekbar\'ı kilitliyor/açıyor mu?');
    const page = await openFeature(browser, 'dai', { initScripts: [MOCK_DAI] });
    await page.waitForFunction(() => window.__daiLog?.some((e) => e.ev === 'requestStream'), { timeout: 2000 });

    const log1 = await page.evaluate(() => window.__daiLog);
    ok(log1.some((e) => e.ev === 'requestStream' && e.assetKey === 'test-asset-key'), 'requestStream doğru assetKey ile çağrıldı');

    await page.evaluate(() => {
        const sm = window.__mockDai.streamManagerInstances[0];
        sm.dispatch('loaded', new window.google.ima.dai.api.StreamEvent('loaded', { streamId: 's1', url: '/sample.mp4' }));
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').currentSrc.includes('sample.mp4'), { timeout: 2000 });
    ok(true, 'LOADED event sonrası stream URL video kaynağına yüklendi');

    const seekBarBefore = await page.evaluate(() => getComputedStyle(document.getElementById('player').shadowRoot.querySelector('[part="seek-bar"]')).pointerEvents);
    ok(seekBarBefore !== 'none', 'reklam arası öncesi seek bar normal (tıklanabilir)');

    await page.evaluate(() => {
        const sm = window.__mockDai.streamManagerInstances[0];
        sm.dispatch('adBreakStarted', new window.google.ima.dai.api.StreamEvent('adBreakStarted'));
    });
    const seekBarDuring = await page.evaluate(() => getComputedStyle(document.getElementById('player').shadowRoot.querySelector('[part="seek-bar"]')).pointerEvents);
    ok(seekBarDuring === 'none', 'AD_BREAK_STARTED → seek bar kilitlendi (DAI reklamının içine seek edilemiyor)');

    const logText = await page.evaluate(() => document.getElementById('log')?.textContent ?? '');
    ok(logText.includes('adstart:midroll'), 'hp:adstart event\'i yayıldı');

    await page.evaluate(() => {
        const sm = window.__mockDai.streamManagerInstances[0];
        sm.dispatch('adBreakEnded', new window.google.ima.dai.api.StreamEvent('adBreakEnded'));
    });
    const seekBarAfter = await page.evaluate(() => getComputedStyle(document.getElementById('player').shadowRoot.querySelector('[part="seek-bar"]')).pointerEvents);
    ok(seekBarAfter !== 'none', 'AD_BREAK_ENDED → seek bar tekrar açıldı');
    await page.close();
}

async function testDaiDash(browser) {
    console.log("\n[5b] DAI DASH: format 'dash' isteğe gidiyor, dönen adres dash.js ile oynuyor");
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.addInitScript(MOCK_DAI);
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    await page.evaluate(() => (document.getElementById('player').options = { muted: true, dai: { assetKey: 'dash-key', format: 'dash' } }));
    await page.waitForFunction(() => window.__daiLog?.some((e) => e.ev === 'requestStream'), null, { timeout: 5000 });
    const req = await page.evaluate(() => window.__daiLog.find((e) => e.ev === 'requestStream'));
    ok(req?.assetKey === 'dash-key' && req.format === 'dash', `requestStream format: 'dash' (${req?.format})`);
    await page.evaluate(() => {
        const sm = window.__mockDai.streamManagerInstances[0];
        sm.dispatch('loaded', new window.google.ima.dai.api.StreamEvent('loaded', { streamId: 's2', url: '/dash/clear.mpd?dai=1' }));
    });
    await page.waitForFunction(() => document.getElementById('player').sourceManager.engine.engine === 'dash.js', null, { timeout: 8000 }).catch(() => {});
    ok((await page.evaluate(() => document.getElementById('player').sourceManager.engine.engine)) === 'dash.js', 'DAI DASH adresi dash.js ile yüklendi');
    await page.close();
}

(async () => {
    const browser = await launchBrowser();
    try {
        await testPluginIsolation(browser);
        await testScte35(browser);
        await testScte35Timeout(browser);
        await testLiveWallClock(browser);
        await testLiveWallClockNativeHlsEmptySeekable(browser);
        await testLiveBadge(browser);
        await testNativeHlsFallsBackToHlsJs(browser);
        await testHlsQualityMenuInChrome(browser);
        await testHlsCorsFallsBackToNative(browser);
        await testHlsAudioAndSubtitleMenus(browser);
        await testHlsOptions(browser);
        await testHlsLightBuild(browser);
        await testLiveDvrSeekBar(browser);
        await testHlsFatalErrorScreen(browser);
        await testDai(browser);
        await testDaiDash(browser);
    } finally {
        await browser.close();
    }
    console.log(`\n${failures === 0 ? 'TÜM TESTLER GEÇTİ' : `${failures} TEST BAŞARISIZ`}`);
    process.exit(failures === 0 ? 0 : 1);
})();
