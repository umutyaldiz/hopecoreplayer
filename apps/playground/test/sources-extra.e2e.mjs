// HopeCorePlayer — YouTube kaynağı (player'ın kendi kontrolleriyle), bölüm dosyaları, ek diller ve sağdan sola.
// İnternete çıkılmaz: YouTube iframe API'si sahte bir betikle, bölüm dosyaları page.route ile verilir.
// Playground çalışıyor olmalı (npm run dev --workspace=apps/playground, port HOPE_TEST_PORT ya da 5183).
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

/** Sahte YT.Player: 120 sn'lik video, durum değişikliklerini gerçeği gibi bildirir. */
const FAKE_YT = `
(() => {
    class Player {
        constructor(el, o) {
            this.o = o; this.t = o.playerVars.start || 0; this.state = -1; this.vol = 100; this.m = false; this.rate = 1;
            window.__yt = this; window.__ytVars = o.playerVars; window.__ytHost = o.host; window.__ytId = o.videoId;
            const f = document.createElement('iframe'); el.replaceWith(f);
            setTimeout(() => o.events.onReady({ target: this }), 30);
        }
        set(s) { this.state = s; this.o.events.onStateChange({ data: s }); }
        playVideo() { setTimeout(() => this.set(1), 20); this.timer ??= setInterval(() => { if (this.state === 1) this.t += 0.25 * this.rate; }, 250); }
        pauseVideo() { this.set(2); }
        seekTo(t) { this.t = t; }
        setVolume(v) { this.vol = v; } mute() { this.m = true; } unMute() { this.m = false; }
        setPlaybackRate(r) { this.rate = r; this.o.events.onPlaybackRateChange({ data: r }); }
        getCurrentTime() { return this.t; } getDuration() { return 120; } getVideoLoadedFraction() { return 0.5; }
        getVolume() { return this.vol; } isMuted() { return this.m; }
        destroy() { clearInterval(this.timer); window.__ytDestroyed = true; }
    }
    window.YT = { Player };
    window.onYouTubeIframeAPIReady?.();
})();`;

async function open(browser) {
    const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
    await page.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_YT }));
    await page.route('**/chapters.vtt', (r) =>
        r.fulfill({ status: 200, contentType: 'text/vtt', body: 'WEBVTT\n\n00:00.000 --> 00:03.000\nGiriş\n\n00:03.000 --> 00:10.000\nAna bölüm\n' })
    );
    await page.route('**/chapters.json', (r) =>
        r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ version: '1.2.0', chapters: [{ startTime: 0, title: 'Bir' }, { startTime: 5, title: 'İki' }] }) })
    );
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => !!document.getElementById('player')?.shadowRoot?.querySelector('video'), null, { timeout: 8000 });
    await page.waitForTimeout(600);
    return page;
}

const video = (page, fn) => page.evaluate(fn);

async function testYouTube(browser) {
    console.log('\n[1] YouTube adresi: iframe videonun arkasında, kontroller iframe oynatıcıyı yönetir');
    const page = await open(browser);
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { src: 'https://youtu.be/dQw4w9WgXcQ?t=5', muted: true };
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').duration === 120, null, { timeout: 8000 });
    const info = await page.evaluate(() => ({ id: window.__ytId, host: window.__ytHost, vars: window.__ytVars, engine: document.getElementById('player').engineInfo?.engine, iframe: !!document.getElementById('player').shadowRoot.querySelector('.hp-embed iframe') }));
    ok(info.id === 'dQw4w9WgXcQ' && info.host.includes('youtube-nocookie.com') && info.vars.controls === 0, `video kimliği, çerezsiz alan adı, YouTube kontrolleri kapalı (${JSON.stringify({ id: info.id, host: info.host })})`);
    ok(info.iframe, 'iframe gölge DOM içinde');
    const t0 = await video(page, () => document.getElementById('player').shadowRoot.querySelector('video').currentTime);
    ok(Math.abs(t0 - 5) < 0.5, `başlangıç ?t=5 (${t0})`);

    await page.evaluate(() => document.getElementById('player').play());
    await page.waitForTimeout(800);
    const playing = await page.evaluate(() => ({ paused: document.getElementById('player').shadowRoot.querySelector('video').paused, yt: window.__yt.state, t: document.getElementById('player').shadowRoot.querySelector('video').currentTime }));
    ok(!playing.paused && playing.yt === 1 && playing.t > 5, `oynat → YouTube oynuyor, süre ilerliyor (${playing.t.toFixed(2)})`);

    await page.evaluate(() => (document.getElementById('player').shadowRoot.querySelector('video').currentTime = 60));
    await page.waitForTimeout(400);
    ok(Math.abs((await page.evaluate(() => window.__yt.t)) - 60) < 1, 'sarma YouTube\'a iletildi');
    const vt = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-seekbar').getAttribute('aria-valuetext'));
    ok(/1 dakika/.test(vt ?? '') && /2 dakika/.test(vt ?? ''), `seek bar YouTube süresini okuyor: "${vt}"`);

    await page.evaluate(() => {
        const v = document.getElementById('player').shadowRoot.querySelector('video');
        v.muted = false;
        v.volume = 0.4;
        v.playbackRate = 1.5;
    });
    await page.waitForTimeout(200);
    const yt = await page.evaluate(() => ({ vol: window.__yt.vol, m: window.__yt.m, rate: window.__yt.rate }));
    ok(yt.vol === 40 && !yt.m && yt.rate === 1.5, `ses / hız iletildi ${JSON.stringify(yt)}`);

    await page.evaluate(() => document.getElementById('player').pause());
    await page.waitForTimeout(200);
    ok((await page.evaluate(() => window.__yt.state)) === 2, 'duraklat → YouTube duraklıyor');

    await page.evaluate(() => (document.getElementById('player').options = { src: 'https://cdn.example.invalid/x.mp4', autoplay: false }));
    await page.waitForTimeout(500);
    const back = await page.evaluate(() => {
        const r = document.getElementById('player').shadowRoot;
        const v = r.querySelector('video');
        return { destroyed: !!window.__ytDestroyed, iframe: !!r.querySelector('.hp-embed'), own: Object.getOwnPropertyNames(v).filter((k) => ['currentTime', 'play', 'paused'].includes(k)) };
    });
    ok(back.destroyed && !back.iframe && back.own.length === 0, `başka kaynağa geçince iframe kalktı, video elemanı eski haline döndü (${JSON.stringify(back)})`);
    await page.close();
}

async function testChapters(browser) {
    console.log('\n[2] Bölümler dosyadan: WebVTT ve podcast JSON → seek bar bölümleri');
    const page = await open(browser);
    for (const [file, n] of [
        ['/chapters.vtt', 2],
        ['/chapters.json', 2],
    ]) {
        await page.evaluate((f) => {
            const el = document.getElementById('player');
            el.options = { ...el.options, chapters: f };
        }, file);
        await page.waitForFunction((count) => document.getElementById('player').shadowRoot.querySelectorAll('.hp-chapter').length >= count, n, { timeout: 6000 }).catch(() => {});
        const parts = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelectorAll('.hp-chapter').length);
        ok(parts >= n, `${file}: seek bar ${parts} parçaya bölündü`);
    }
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { ...el.options, chapters: false };
    });
    await page.waitForTimeout(300);
    ok((await page.evaluate(() => document.getElementById('player').shadowRoot.querySelectorAll('.hp-chapter').length)) === 0, 'chapters: false → bölümler kalktı');
    await page.close();
}

async function testLocales(browser) {
    console.log('\n[3] Ek diller: seçilince iner, ilk yüklemede yok; Arapça sağdan sola');
    const page = await open(browser);
    const before = await page.evaluate(() => performance.getEntriesByType('resource').filter((r) => /\/locales\/extra\/|\/(de|ar)-[\w-]+\.js/.test(r.name)).length);
    ok(before === 0, 'sayfa açılırken ek dil dosyası inmedi');
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { ...el.options, locale: 'de' };
    });
    await page.waitForFunction(() => document.getElementById('player').getAttribute('aria-label') === 'Videoplayer' || document.getElementById('player').shadowRoot.querySelector('button[aria-keyshortcuts~="K"]')?.getAttribute('aria-label') !== 'Play', null, { timeout: 6000 }).catch(() => {});
    const de = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('button[aria-keyshortcuts~="K"]')?.getAttribute('aria-label'));
    ok(!!de && de !== 'Play' && de !== 'Oynat', `locale: 'de' → oynat düğmesi "${de}"`);
    // Uzun Almanca etiketler: ayarlar paneli taşmaz, "Kapalı" Almanca.
    const menu = await page.evaluate(async () => {
        const r = document.getElementById('player').shadowRoot;
        r.querySelector('.hp-settings button').click();
        await new Promise((res) => setTimeout(res, 300));
        const rows = [...r.querySelectorAll('.hp-settings .hp-chip-panel button')].filter((b) => b.offsetParent);
        return { overflow: rows.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent), text: rows.map((b) => b.textContent).join(' | ') };
    });
    ok(menu.overflow.length === 0 && !/\bOff\b/.test(menu.text), `ayarlar menüsü Almancada sığıyor (${menu.text})`);
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { ...el.options, locale: 'ar' };
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-root').getAttribute('dir') === 'rtl', null, { timeout: 6000 }).catch(() => {});
    const ar = await page.evaluate(() => {
        const r = document.getElementById('player').shadowRoot;
        return { dir: r.querySelector('.hp-root').getAttribute('dir'), seek: getComputedStyle(r.querySelector('.hp-seekbar')).direction };
    });
    ok(ar.dir === 'rtl' && ar.seek === 'ltr', `locale: 'ar' → dir=rtl, seek bar soldan sağa (${JSON.stringify(ar)})`);
    // Sağdan solda ayarlar düğmesi solda — panel player'ın dışına taşmamalı.
    const inside = async () =>
        page.evaluate(async () => {
            const el = document.getElementById('player');
            const r = el.shadowRoot;
            const panel = r.querySelector('.hp-settings .hp-chip-panel');
            // Önceki adım menüyü açık bırakmış olabilir — kapalıysa aç.
            if (panel.classList.contains('hp:hidden')) r.querySelector('.hp-settings button').click();
            await new Promise((res) => setTimeout(res, 300));
            const p = panel.getBoundingClientRect();
            const box = el.getBoundingClientRect();
            r.querySelector('.hp-settings button').click();
            return { left: Math.round(p.left - box.left), right: Math.round(box.right - p.right) };
        });
    const wide = await inside();
    await page.setViewportSize({ width: 390, height: 700 });
    await page.waitForTimeout(400);
    const narrow = await inside();
    await page.setViewportSize({ width: 900, height: 600 });
    ok(wide.left >= 0 && wide.right >= 0 && narrow.left >= 0 && narrow.right >= 0, `Arapçada ayarlar paneli player'ın içinde (geniş ${JSON.stringify(wide)}, dar ${JSON.stringify(narrow)})`);
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { ...el.options, locale: 'xx-unknown' };
    });
    await page.waitForTimeout(400);
    const xx = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('button[aria-keyshortcuts~="K"]')?.getAttribute('aria-label'));
    ok(xx === 'Play', `bilinmeyen dil → İngilizce ("${xx}")`);
    await page.close();
}

(async () => {
    const browser = await launchBrowser({ autoplay: true });
    try {
        await testYouTube(browser);
        await testChapters(browser);
        await testLocales(browser);
    } finally {
        await browser.close();
    }
    console.log(failures ? `\n${failures} test başarısız` : '\nTümü geçti');
    process.exit(failures ? 1 : 0);
})();
