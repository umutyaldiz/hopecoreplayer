// HopeCorePlayer — mobil / küçük player düzeni Playwright doğrulama scripti.
// Gerçek dokunmatik emülasyonu (isMobile + hasTouch → `(hover: none) and
// (pointer: coarse)`) ve gerçek viewport boyutlarıyla, mock'suz:
// kompakt düzen (sağ grup üst sağda, tam ekran altta, taşma yok), dokunmatikte
// ses butonunun gizlenmesi + sessiz videoda "Sesi aç" rozeti, masaüstünde
// normal düzen, canlı yeniden boyutlandırma ve altyazının kontroller
// gizlenince en alta inmesi.
import { launchBrowser, only } from './_browser.mjs';

const BASE = `http://localhost:${process.env.HOPE_TEST_PORT ?? 5183}`;
let failures = 0;
const ok = (cond, msg) => {
    if (cond) console.log(`  OK  ${msg}`);
    else {
        console.log(`  FAIL ${msg}`);
        failures++;
    }
};

async function openPlayer(browser, { width, touch }) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, isMobile: touch, hasTouch: touch });
    const page = await context.newPage();
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => {
        const el = document.getElementById('player');
        return !!(el && el.shadowRoot && el.shadowRoot.querySelector('video') && el.shadowRoot.querySelector('video').readyState >= 1);
    });
    await page.waitForTimeout(200);
    return { context, page };
}

const layout = (page) =>
    page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const host = root.host.getBoundingClientRect();
        const inside = (el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.left >= host.left - 1 && r.right <= host.right + 1;
        };
        const settings = root.querySelector('[aria-label="Ayarlar"]');
        const fullscreen = root.querySelector('[aria-label="Tam ekran"]');
        const volume = root.querySelector('[part="volume-button"]');
        return {
            compact: root.querySelector('[part="control-bar"]').hasAttribute('data-compact'),
            settingsInTop: !!settings.closest('[part="top-bar"]'),
            fullscreenInBottom: !!fullscreen.closest('[part="control-bar"]'),
            fullscreenInside: inside(fullscreen),
            allGroupsInside: Array.from(root.querySelectorAll('.hp-group')).filter((g) => g.getBoundingClientRect().width > 0).every(inside),
            volumeVisible: getComputedStyle(volume.parentElement).display !== 'none' && volume.getBoundingClientRect().width > 0,
            sliderHidden: getComputedStyle(root.querySelector('[part="volume-slider"]')).display === 'none',
            badgeVisible: getComputedStyle(root.querySelector('[part="unmute-badge"]')).display !== 'none',
        };
    });

async function testCompactTouchLayout(browser) {
    console.log('\n[1] Mobil (360px, dokunmatik): sağ grup üst sağda, tam ekran altta, hiçbir buton taşmıyor, ses butonu sessize alıyor');
    const { context, page } = await openPlayer(browser, { width: 360, touch: true });
    const l = await layout(page);
    ok(l.compact, 'küçük player kompakt düzene geçti');
    ok(l.settingsInTop, 'ayarlar butonu üst sağdaki bara taşındı');
    ok(l.fullscreenInBottom && l.fullscreenInside, 'tam ekran altta kaldı ve player içinde (eskiden ekran dışına taşıyordu)');
    ok(l.allGroupsInside, 'hiçbir buton grubu player sınırlarını aşmıyor');
    ok(l.volumeVisible && l.sliderHidden, 'dokunmatikte ses butonu görünür, ses çubuğu yok (seviye donanım tuşlarıyla)');
    // Dokunmak sessize alır / açar; çubuk açılmaz.
    const volPos = await page.evaluate(() => {
        const r = document.getElementById('player').shadowRoot.querySelector('[part="volume-button"]').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    const mutedBefore = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').muted);
    await page.touchscreen.tap(volPos.x, volPos.y);
    await page.waitForTimeout(200);
    const mutedAfter = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').muted);
    ok(mutedAfter === !mutedBefore, `dokununca sessiz durumu değişti (${mutedBefore} → ${mutedAfter})`);
    await page.touchscreen.tap(volPos.x, volPos.y);

    // Butona dokununca tooltip boşuna açılmamalı (hover yok).
    const settingsPos = await page.evaluate(() => {
        const r = document.getElementById('player').shadowRoot.querySelector('[aria-label="Ayarlar"]').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.touchscreen.tap(settingsPos.x, settingsPos.y);
    await page.waitForTimeout(700); // tooltip gecikmesi (450ms) geçsin
    const tipVisible = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="tooltip"]').style.visibility === 'visible');
    ok(!tipVisible, 'dokunmatikte butona dokununca/odaklanınca tooltip açılmıyor');
    await context.close();
}

async function testSettingsMenuStaysInside(browser) {
    console.log('\n[1b] Mobil: üst bardaki ayarlar menüsü AŞAĞI açılıyor ve player içinde kalıyor; masaüstünde yukarı açılıyor');
    const read = (page) =>
        page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const area = root.querySelector('.video-area').getBoundingClientRect();
            const btn = root.querySelector('[aria-label="Ayarlar"]').getBoundingClientRect();
            const panel = root.querySelector('.hp-chip-panel').getBoundingClientRect();
            return {
                below: panel.top >= btn.bottom - 1,
                above: panel.bottom <= btn.top + 1,
                inside: panel.top >= area.top - 1 && panel.bottom <= area.bottom + 1 && panel.left >= area.left - 1 && panel.right <= area.right + 1,
                h: Math.round(panel.height),
            };
        });
    {
        const { context, page } = await openPlayer(browser, { width: 360, touch: true });
        const pos = await page.evaluate(() => {
            const r = document.getElementById('player').shadowRoot.querySelector('[aria-label="Ayarlar"]').getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        await page.touchscreen.tap(pos.x, pos.y);
        await page.waitForTimeout(250);
        const m = await read(page);
        ok(m.inside && !m.above, `mobil: menü yukarı (ekran dışına) değil, tamamen player içinde açılıyor (içeride=${m.inside}, h=${m.h}px)`);
        await context.close();
    }
    {
        const { context, page } = await openPlayer(browser, { width: 1000, touch: false });
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[aria-label="Ayarlar"]').click());
        await page.waitForTimeout(250);
        const d = await read(page);
        ok(d.above && d.inside, `masaüstü: menü butonun üstünde ve player içinde (yukarı=${d.above}, içeride=${d.inside})`);
        await context.close();
    }
}

async function testChromeStaysWhileMenuOpen(browser) {
    console.log('\n[1c] Mobil: ayarlar menüsü açıkken kontroller (ve menü) otomatik gizlenmiyor');
    const { context, page } = await openPlayer(browser, { width: 360, touch: true });
    await page.evaluate(async () => { const v = document.getElementById('player').shadowRoot.querySelector('video'); v.muted = true; await v.play().catch(() => {}); });
    const pos = await page.evaluate(() => { const r = document.getElementById('player').shadowRoot.querySelector('[aria-label="Ayarlar"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.touchscreen.tap(pos.x, pos.y);
    await page.waitForTimeout(2500);
    const st = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        return { chrome: getComputedStyle(root.querySelector('[part="control-bar"]').parentElement).opacity, menuOpen: !root.querySelector('.hp-chip-panel').classList.contains('hp:hidden') };
    });
    ok(st.chrome === '1' && st.menuOpen, `2,5 sn sonra kontroller ve menü hâlâ açık (opacity ${st.chrome}, menü ${st.menuOpen})`);
    await context.close();
}

async function testIphoneFullscreenFallback(browser) {
    console.log('\n[1d] iPhone: element tam ekranı yoksa tam ekran butonu <video>\'nun kendi tam ekranını açıyor');
    const { context, page } = await openPlayer(browser, { width: 390, touch: true });
    await page.evaluate(() => {
        const host = document.getElementById('player');
        const v = host.shadowRoot.querySelector('video');
        // iPhone Safari: element tam ekranı yok, yalnızca video.webkitEnterFullscreen var.
        Object.defineProperty(host, 'requestFullscreen', { value: undefined, configurable: true });
        Object.defineProperty(host, 'webkitRequestFullscreen', { value: undefined, configurable: true });
        v.webkitEnterFullscreen = () => {
            window.__iosFs = true;
            Object.defineProperty(v, 'webkitDisplayingFullscreen', { value: true, configurable: true });
            v.dispatchEvent(new Event('webkitbeginfullscreen'));
        };
    });
    const pos = await page.evaluate(() => { const r = document.getElementById('player').shadowRoot.querySelector('[aria-label="Tam ekran"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.touchscreen.tap(pos.x, pos.y);
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => ({ called: !!window.__iosFs, exitLabel: !!document.getElementById('player').shadowRoot.querySelector('[aria-label="Tam ekrandan çık"]') }));
    ok(r.called, 'tam ekran butonu video.webkitEnterFullscreen() çağırdı');
    ok(r.exitLabel, 'tam ekran durumu algılandı — buton "Tam ekrandan çık" oldu');
    await context.close();
}

async function testBrowserFullscreen(browser) {
    console.log("\n[1e] fullscreenMode: 'browser' — iPhone'da native oynatıcı yerine player pencereyi kaplıyor, Escape / buton çıkarıyor");
    const { context, page } = await openPlayer(browser, { width: 390, touch: true });
    await page.evaluate(() => {
        const host = document.getElementById('player');
        const v = host.shadowRoot.querySelector('video');
        Object.defineProperty(host, 'requestFullscreen', { value: undefined, configurable: true });
        Object.defineProperty(host, 'webkitRequestFullscreen', { value: undefined, configurable: true });
        v.webkitEnterFullscreen = () => (window.__iosFs = true);
        document.body.style.overflow = 'auto';
        // Sayfanın inline aspect-ratio'su tam ekranda yüksekliği kısmamalı.
        host.style.aspectRatio = '16 / 9';
        window.__fsEvents = 0;
        document.addEventListener('fullscreenchange', () => window.__fsEvents++);
        host.options = { ...host.options, fullscreenMode: 'browser' };
    });
    await page.waitForTimeout(150);
    const btn = async (label) =>
        page.evaluate((label) => {
            const r = document.getElementById('player').shadowRoot.querySelector(`[aria-label="${label}"]`).getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }, label);
    let pos = await btn('Tam ekran');
    await page.touchscreen.tap(pos.x, pos.y);
    await page.waitForTimeout(250);
    const on = await page.evaluate(() => {
        const host = document.getElementById('player');
        const r = host.getBoundingClientRect();
        const area = host.shadowRoot.querySelector('.video-area').getBoundingClientRect();
        return {
            native: !!window.__iosFs,
            attr: host.hasAttribute('data-hp-fullscreen'),
            cover: Math.round(r.left) === 0 && Math.round(r.top) === 0 && Math.round(r.width) === innerWidth && Math.round(r.height) === innerHeight,
            areaH: Math.round(area.height),
            exitLabel: !!host.shadowRoot.querySelector('[aria-label="Tam ekrandan çık"]'),
            scrollLocked: getComputedStyle(document.documentElement).overflow === 'hidden',
            events: window.__fsEvents,
        };
    });
    ok(!on.native && on.attr, `native tam ekran açılmadı, tarayıcı içi tam ekran açıldı ${JSON.stringify(on)}`);
    ok(on.cover && on.areaH >= 700, 'player pencerenin tamamını kaplıyor (video alanı da)');
    ok(on.exitLabel && on.events === 1, 'buton "Tam ekrandan çık" oldu, fullscreenchange yayınlandı');
    ok(on.scrollLocked, 'sayfa kaydırması kilitlendi');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const off = await page.evaluate(() => {
        const host = document.getElementById('player');
        return {
            attr: host.hasAttribute('data-hp-fullscreen'),
            enterLabel: !!host.shadowRoot.querySelector('[aria-label="Tam ekran"]'),
            html: document.documentElement.style.overflow,
            body: document.body.style.overflow,
        };
    });
    ok(!off.attr && off.enterLabel, `Escape tam ekrandan çıkardı ${JSON.stringify(off)}`);
    ok(off.html === '' && off.body === 'auto', 'sayfanın overflow değerleri geri yüklendi');
    pos = await btn('Tam ekran');
    await page.touchscreen.tap(pos.x, pos.y);
    await page.waitForTimeout(250);
    pos = await btn('Tam ekrandan çık');
    await page.touchscreen.tap(pos.x, pos.y);
    await page.waitForTimeout(250);
    ok(await page.evaluate(() => !document.getElementById('player').hasAttribute('data-hp-fullscreen')), 'butonla girip butonla çıkıldı');
    await context.close();
}

async function testSeekBarAtBottom(browser) {
    console.log('\n[1f] Mobil: seek bar en altta kenardan kenara, dokunma alanı korunuyor, butonlarla çakışmıyor');
    for (const width of [320, 390]) {
        const { context, page } = await openPlayer(browser, { width, touch: true });
        try {
            const r = await page.evaluate(() => {
                const root = document.getElementById('player').shadowRoot;
                const area = root.querySelector('.video-area').getBoundingClientRect();
                const seek = root.querySelector('[part="seek-bar"]').getBoundingClientRect();
                const track = root.querySelector('[part="seek-bar"] > :first-child').getBoundingClientRect();
                const groups = Array.from(root.querySelectorAll('[part="control-bar"] .hp-group')).filter((g) => g.getBoundingClientRect().width > 0);
                return {
                    trackGap: Math.round(area.bottom - track.bottom),
                    edges: Math.round(track.left - area.left) === 0 && Math.round(area.right - track.right) === 0,
                    hitH: Math.round(seek.height),
                    clear: groups.every((g) => g.getBoundingClientRect().bottom <= seek.top + 0.5),
                };
            });
            ok(r.trackGap === 0 && r.edges, `${width}px: çizgi alt kenara yapışık, kenardan kenara ${JSON.stringify(r)}`);
            ok(r.hitH >= 22 && r.clear, `${width}px: dokunma alanı ${r.hitH}px, buton grupları seek bar'ın üstünde`);
            // Alt kenarın 2px üstüne ve dokunma alanının üst kısmına dokunuş sarıyor.
            for (const [frac, dy] of [[0.75, 2], [0.25, 18]]) {
                const t = await page.evaluate(([frac, dy]) => {
                    const root = document.getElementById('player').shadowRoot;
                    const area = root.querySelector('.video-area').getBoundingClientRect();
                    return { x: area.left + area.width * frac, y: area.bottom - dy };
                }, [frac, dy]);
                await page.touchscreen.tap(t.x, t.y);
                await page.waitForTimeout(250);
                const ct = await page.evaluate(() => { const v = document.getElementById('player').shadowRoot.querySelector('video'); return v.currentTime / v.duration; });
                ok(Math.abs(ct - frac) < 0.06, `${width}px: alttan ${dy}px'e dokunuş %${Math.round(frac * 100)}'e sardı (%${Math.round(ct * 100)})`);
            }
        } finally {
            await context.close();
        }
    }
}

async function testIosNativeFullscreenCaptions(browser) {
    console.log('\n[5] iPhone native tam ekran: altyazı iOS\'a devrediliyor, dönüşte seçim bize aktarılıyor ve çift altyazı olmuyor');
    const { context, page } = await openPlayer(browser, { width: 390, touch: true });
    await page.evaluate(() => {
        document.getElementById('player').options = {
            src: '/sample.mp4',
            muted: true,
            subtitles: [
                { src: '/sample.vtt', label: 'Türkçe', srclang: 'tr', default: true },
                { src: '/sample.en.vtt', label: 'English', srclang: 'en' },
            ],
        };
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1);
    await page.waitForTimeout(600);
    await page.evaluate(() => { document.getElementById('player').shadowRoot.querySelector('video').currentTime = 4; });
    await page.waitForTimeout(400);
    const state = () =>
        page.evaluate(async () => {
            const root = document.getElementById('player').shadowRoot;
            const v = root.querySelector('video');
            const modes = Array.from(v.textTracks).filter((t) => t.kind === 'subtitles').map((t) => `${t.language}:${t.mode}`);
            root.querySelector('[aria-label="Ayarlar"]').click();
            await new Promise((r) => setTimeout(r, 120));
            const row = Array.from(root.querySelectorAll('.hp-chip-panel button')).find((b) => /Altyazı/.test(b.textContent));
            const menu = row?.textContent.replace('Altyazı', '').trim();
            root.querySelector('[aria-label="Ayarlar"]').click();
            await new Promise((r) => setTimeout(r, 120));
            const bubble = root.querySelector('.hp-caption-bubble');
            return { modes, menu, caption: bubble.classList.contains('hp-caption-visible') ? bubble.textContent.trim() : null };
        });
    const fire = (type) =>
        page.evaluate((type) => {
            const v = document.getElementById('player').shadowRoot.querySelector('video');
            Object.defineProperty(v, 'webkitDisplayingFullscreen', { value: type === 'webkitbeginfullscreen', configurable: true });
            v.dispatchEvent(new Event(type));
        }, type);
    const nativePick = (lang) =>
        page.evaluate((lang) => {
            const v = document.getElementById('player').shadowRoot.querySelector('video');
            for (const t of v.textTracks) if (t.kind === 'subtitles') t.mode = t.language === lang ? 'showing' : 'disabled';
        }, lang);

    let st = await state();
    ok(JSON.stringify(st.modes) === '["tr:hidden","en:disabled"]' && /kedisi/.test(st.caption ?? ''), `başlangıç: tr bizim katmanda (${JSON.stringify(st)})`);

    await fire('webkitbeginfullscreen');
    st = await state();
    ok(st.modes[0] === 'tr:showing', `tam ekrana girince seçili iz iOS'a devredildi (showing) ${JSON.stringify(st.modes)}`);

    // Kullanıcı iOS menüsünde İngilizceyi seçti, sonra tam ekrandan çıktı.
    await nativePick('en');
    await fire('webkitendfullscreen');
    await page.waitForTimeout(300);
    st = await state();
    ok(JSON.stringify(st.modes) === '["tr:disabled","en:hidden"]', `dönüşte hiçbir iz showing değil — çift altyazı yok ${JSON.stringify(st.modes)}`);
    ok(st.menu === 'English' && /cat/.test(st.caption ?? ''), `iOS'ta seçilen İngilizce bize aktarıldı (menü: ${st.menu}, altyazı: ${st.caption})`);

    // Tam ekranda altyazıyı kapatıp çıktı.
    await fire('webkitbeginfullscreen');
    await nativePick('none');
    await fire('webkitendfullscreen');
    await page.waitForTimeout(300);
    st = await state();
    ok(JSON.stringify(st.modes) === '["tr:disabled","en:disabled"]' && st.menu === 'Kapalı' && st.caption === null, `iOS'ta kapatılan altyazı bizde de kapalı (${JSON.stringify(st)})`);
    await context.close();
}

async function testCenterPlayAboveCaptions(browser) {
    console.log('\n[6] Büyük play butonu altyazının üstünde kalıyor');
    const { context, page } = await openPlayer(browser, { width: 390, touch: true });
    await page.evaluate(() => {
        document.getElementById('player').options = { src: '/sample.mp4', muted: true, subtitles: [{ src: '/sample.vtt', label: 'Türkçe', srclang: 'tr', default: true }] };
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1);
    await page.waitForTimeout(500);
    await page.evaluate(() => { document.getElementById('player').shadowRoot.querySelector('video').currentTime = 4; });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-caption-bubble.hp-caption-visible'), { timeout: 5000 });
    const r = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const chip = root.querySelector('.hp-center-play > .hp-chip');
        const bubble = root.querySelector('.hp-caption-bubble');
        const c = chip.getBoundingClientRect();
        // Altyazı balonunu butonun tam üstüne taşı (küçük ekranda üst üste binme durumu).
        const area = root.querySelector('.video-area').getBoundingClientRect();
        bubble.style.bottom = `${area.bottom - (c.top + c.height / 2) - bubble.offsetHeight / 2}px`;
        const b = bubble.getBoundingClientRect();
        const overlaps = b.top < c.bottom && b.bottom > c.top;
        const top = root.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
        return { overlaps, onChip: !!top?.closest('.hp-chip') && !!top.closest('.hp-center-play') };
    });
    ok(r.overlaps && r.onChip, `altyazı butonla çakışınca en üstte play butonu (${JSON.stringify(r)})`);
    await context.close();
}

async function testTapGestures(browser) {
    console.log('\n[7] İstek üzerine: tapGestures — sağa/sola çift dokunma sarma (zincirleme), tek dokunuş oynat/duraklat');
    const { context, page } = await openPlayer(browser, { width: 390, touch: true });
    try {
        // 10 sn'lik sarmaları ölçmek için 30 sn'lik sürüm (örnek video 10 sn).
        await page.evaluate(() => { document.getElementById('player').options = { src: '/sample-30s.mp4', muted: true, tapGestures: true, tapToPlay: true }; });
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1);
        await page.waitForTimeout(400);
        const area = await page.evaluate(() => {
            const r = document.getElementById('player').shadowRoot.querySelector('.video-area').getBoundingClientRect();
            return { left: r.left, width: r.width, y: r.top + r.height * 0.4 };
        });
        const right = { x: area.left + area.width * 0.85, y: area.y };
        const left = { x: area.left + area.width * 0.15, y: area.y };
        const center = { x: area.left + area.width * 0.5, y: area.y };
        const state = () =>
            page.evaluate(() => {
                const root = document.getElementById('player').shadowRoot;
                const v = root.querySelector('video');
                const fb = root.querySelector('[part="seek-feedback"]');
                return { t: Math.round(v.currentTime * 10) / 10, paused: v.paused, fb: fb.hasAttribute('data-visible') ? fb.querySelector('.hp-seek-fb-value').textContent : null };
            });
        const tap = async (p, gap = 90) => {
            await page.touchscreen.tap(p.x, p.y);
            await page.waitForTimeout(gap);
        };

        await page.evaluate(() => { document.getElementById('player').shadowRoot.querySelector('video').currentTime = 2; });
        await page.waitForTimeout(150);
        await tap(right);
        await tap(right);
        let s = await state();
        ok(s.t === 12 && s.paused && s.fb === '+10sn', `sağa çift dokunma → +10 sn, oynat/duraklat tetiklenmedi ${JSON.stringify(s)}`);
        await tap(right);
        s = await state();
        ok(s.t === 14.5 || s.t === 15.5 || s.t >= 15, `zincir: üçüncü dokunuş sarmaya devam etti (süre sonunda durur) ${JSON.stringify(s)}`);

        await page.waitForTimeout(900);
        await page.evaluate(() => { document.getElementById('player').shadowRoot.querySelector('video').currentTime = 12; });
        await page.waitForTimeout(150);
        await tap(left);
        await tap(left);
        s = await state();
        ok(s.t === 2 && s.fb === '−10sn', `sola çift dokunma → −10 sn ${JSON.stringify(s)}`);

        await page.waitForTimeout(900);
        await tap(right, 50);
        s = await state();
        ok(s.paused, 'tek dokunuş hareket penceresi bitene kadar bekletildi');
        await page.waitForTimeout(450);
        s = await state();
        ok(!s.paused, `ikinci dokunuş gelmeyince tek dokunuş oynattı ${JSON.stringify(s)}`);

        // Ortada hareket tanımlı değil → tek dokunuş beklemeden.
        await tap(center, 60);
        s = await state();
        ok(s.paused, `ortada tek dokunuş hemen duraklattı ${JSON.stringify(s)}`);
    } finally {
        await context.close();
    }
}

async function testTapToPlayCompact(browser) {
    console.log('\n[8] İstek üzerine: dar (mobil) player\'da videoya dokunmak oynat/duraklat yapmıyor, kontrolleri açıp kapatıyor; büyük player\'da yapıyor');
    const tapState = (page) =>
        page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            return { paused: root.querySelector('video').paused, chrome: root.querySelector('.hp-chrome').style.opacity || '1' }; // hedef durum (200 ms solma geçişinin ara karesi değil)
        });
    const setup = async (width, extra = {}) => {
        const { context, page } = await openPlayer(browser, { width, touch: true });
        await page.evaluate((extra) => { document.getElementById('player').options = { src: '/sample.mp4', muted: true, ...extra }; }, extra);
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1);
        await page.waitForTimeout(300);
        const r = await page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const a = root.querySelector('.video-area').getBoundingClientRect();
            const chip = root.querySelector('.hp-center-play > .hp-chip').getBoundingClientRect();
            return { bg: { x: a.left + a.width * 0.2, y: a.top + a.height * 0.35 }, chip: { x: chip.left + chip.width / 2, y: chip.top + chip.height / 2 }, compact: root.querySelector('.video-area').hasAttribute('data-compact') };
        });
        return { context, page, ...r };
    };

    // Dar player, varsayılan (auto).
    let { context, page, bg, chip, compact } = await setup(360);
    try {
        await page.touchscreen.tap(bg.x, bg.y);
        await page.waitForTimeout(250);
        let s = await tapState(page);
        ok(compact && s.paused, `dar player, duraklatılmış: boş alana dokunmak oynatmadı ${JSON.stringify(s)}`);
        await page.touchscreen.tap(chip.x, chip.y);
        await page.waitForTimeout(400);
        s = await tapState(page);
        ok(!s.paused, `ortadaki play butonuna dokunmak oynattı ${JSON.stringify(s)}`);
        await page.touchscreen.tap(bg.x, bg.y);
        await page.waitForTimeout(250);
        s = await tapState(page);
        ok(!s.paused && s.chrome === '0', `oynarken dokunmak duraklatmadı, kontrolleri gizledi ${JSON.stringify(s)}`);
        await page.touchscreen.tap(bg.x, bg.y);
        await page.waitForTimeout(250);
        s = await tapState(page);
        ok(!s.paused && s.chrome === '1', `tekrar dokunmak kontrolleri gösterdi ${JSON.stringify(s)}`);
    } finally {
        await context.close();
    }

    // Dar player, tapToPlay: true → eski davranış.
    ({ context, page, bg } = await setup(360, { tapToPlay: true }));
    try {
        await page.touchscreen.tap(bg.x, bg.y);
        await page.waitForTimeout(400);
        ok(!(await tapState(page)).paused, 'tapToPlay: true → dar player\'da dokunmak oynattı');
    } finally {
        await context.close();
    }

    // Büyük player (kompakt değil), dokunmatik.
    ({ context, page, bg, compact } = await setup(900));
    try {
        await page.touchscreen.tap(bg.x, bg.y);
        await page.waitForTimeout(400);
        let s = await tapState(page);
        ok(!compact && !s.paused, `büyük player'da dokunmak oynattı ${JSON.stringify(s)}`);
        await page.touchscreen.tap(bg.x, bg.y);
        await page.waitForTimeout(300);
        s = await tapState(page);
        ok(s.paused, 'büyük player\'da tekrar dokunmak duraklattı');
    } finally {
        await context.close();
    }
}

async function testCenterPlayClearOfSeekBar(browser) {
    console.log('\n[9] Dar player\'da ortadaki play butonu seek bar\'la / üst barla çakışmıyor, dokunuş butona gidiyor');
    for (const width of [320, 360, 390, 430]) {
        const { context, page } = await openPlayer(browser, { width, touch: true });
        try {
            await page.waitForTimeout(400);
            const r = await page.evaluate(() => {
                const root = document.getElementById('player').shadowRoot;
                const chip = root.querySelector('.hp-center-play > .hp-chip').getBoundingClientRect();
                const seek = root.querySelector('[part="seek-bar"]').getBoundingClientRect();
                const top = root.querySelector('.hp-top-bar').getBoundingClientRect();
                const overlap = (a, b) => b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
                const groups = Array.from(root.querySelectorAll('[part="control-bar"] .hp-group'));
                const hit = root.elementFromPoint(chip.left + chip.width / 2, chip.top + chip.height / 2);
                return { seek: overlap(chip, seek), topBar: overlap(chip, top), row: groups.some((g) => overlap(chip, g.getBoundingClientRect())), hit: !!hit?.closest('.hp-center-play'), size: Math.round(chip.width) };
            });
            ok(!r.seek && !r.topBar && !r.row && r.hit && r.size >= 40, `${width}px: çakışma yok, dokunuş butona gidiyor (${r.size}px) ${JSON.stringify(r)}`);
        } finally {
            await context.close();
        }
    }
}

async function testAndroidJitterTap(browser) {
    console.log('\n[10] Android (Honor/Magic OS) titreyen dokunuş: kontroller yanıp sönmüyor, açılıp ~3 sn kalıyor; ikinci dokunuş kapatıyor');
    // Ham dokunma olaylarını CDP (Input.dispatchTouchEvent) üretiyor — yalnızca Chromium.
    if (!only(['chromium'], 'CDP ile dokunma olayları')) return;
    const { context, page } = await openPlayer(browser, { width: 360, touch: true });
    try {
        const cdp = await context.newCDPSession(page);
        await page.evaluate(() => { document.getElementById('player').options = { src: '/sample.mp4', muted: true, loop: true }; });
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 2);
        await page.evaluate(async () => { await document.getElementById('player').shadowRoot.querySelector('video').play(); });
        await page.waitForTimeout(2200);
        const pt = await page.evaluate(() => {
            const r = document.getElementById('player').shadowRoot.querySelector('.video-area').getBoundingClientRect();
            return { x: r.left + r.width * 0.3, y: r.top + r.height * 0.3 };
        });
        const chrome = () => page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-chrome').style.opacity);
        // Parmak dokunurken 1-2px kayıyor → pointermove (gerçek Android cihazlardaki gibi).
        const jitterTap = async () => {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] });
            await page.waitForTimeout(30);
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pt.x + 1, y: pt.y + 1, id: 1 }] });
            await page.waitForTimeout(20);
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pt.x + 2, y: pt.y + 1, id: 1 }] });
            await page.waitForTimeout(30);
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        };

        ok((await chrome()) === '0', 'başlangıç: oynarken kontroller gizli');
        await jitterTap();
        await page.waitForTimeout(300);
        const a = await chrome();
        await page.waitForTimeout(1500);
        const b = await chrome();
        ok(a === '1' && b === '1', `titreyen dokunuş kontrolleri açtı ve açık kaldı (300ms=${a}, 1800ms=${b})`);
        await jitterTap();
        await page.waitForTimeout(250);
        ok((await chrome()) === '0', 'açıkken ikinci dokunuş kontrolleri kapattı');
        const paused = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
        ok(!paused, 'dokunuşlar videoyu duraklatmadı (dar player)');
    } finally {
        await context.close();
    }
}

async function testTouchQuality(browser) {
    console.log('\n[11] Dokunmatik kalite: sayfa yakınlaşmıyor, iki parmak dokunuş sayılmıyor, sürükleme bitince kontroller gizleniyor');
    if (!only(['chromium'], 'CDP ile dokunma olayları')) return;
    const { context, page } = await openPlayer(browser, { width: 360, touch: true });
    try {
        const cdp = await context.newCDPSession(page);
        await page.evaluate(() => { document.getElementById('player').options = { src: '/sample.mp4', muted: true, loop: true }; });
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 2);
        const css = await page.evaluate(() => {
            const a = getComputedStyle(document.getElementById('player').shadowRoot.querySelector('.video-area'));
            return { touch: a.touchAction, select: a.userSelect || a.webkitUserSelect };
        });
        ok(css.touch === 'manipulation' && css.select === 'none', `video alanı: çift dokunuşta yakınlaşma ve seçim yok (${JSON.stringify(css)})`);

        await page.evaluate(async () => { await document.getElementById('player').shadowRoot.querySelector('video').play(); });
        await page.waitForTimeout(2200);
        const chrome = () => page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-chrome').style.opacity);
        const pt = await page.evaluate(() => {
            const r = document.getElementById('player').shadowRoot.querySelector('.video-area').getBoundingClientRect();
            return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.3 };
        });
        // İki parmak: dokunuş değil — kontroller açılmaz, video durmaz.
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x - 30, y: pt.y, id: 1 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x - 30, y: pt.y, id: 1 }, { x: pt.x + 30, y: pt.y, id: 2 }] });
        await page.waitForTimeout(60);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(400);
        const pinch = { chrome: await chrome(), paused: await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused) };
        ok(pinch.chrome === '0' && !pinch.paused, `iki parmak dokunuşu yok sayıldı (${JSON.stringify(pinch)})`);

        // Kontrolleri aç, seek bar'da parmakla sürükle, bırak: oynamaya döner ve kontroller birkaç sn sonra gizlenir.
        await page.touchscreen.tap(pt.x, pt.y);
        await page.waitForTimeout(300);
        const bar = await page.evaluate(() => {
            const r = document.getElementById('player').shadowRoot.querySelector('[part="seek-bar"]').getBoundingClientRect();
            return { x: r.left, y: r.top + r.height / 2, w: r.width };
        });
        // Titreşim sayacı (Android'de gerçek titreşim; burada sayılır).
        await page.evaluate(() => {
            window.__vib = 0;
            navigator.vibrate = () => {
                window.__vib++;
                return true;
            };
        });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bar.x + bar.w * 0.2, y: bar.y, id: 1 }] });
        for (let i = 1; i <= 5; i++) {
            await page.waitForTimeout(40);
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: bar.x + bar.w * (0.2 + i * 0.06), y: bar.y, id: 1 }] });
        }
        const dragging = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="seek-bar"]').hasAttribute('data-dragging'));
        await page.waitForTimeout(1500);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        ok(dragging, 'parmakla sürüklerken seek bar sürükleme durumunda (thumb büyük)');
        ok((await page.evaluate(() => window.__vib)) === 1, 'parmakla bırakınca tek kısa titreşim');
        await page.waitForTimeout(600);
        const resumed = await page.evaluate(() => !document.getElementById('player').shadowRoot.querySelector('video').paused);
        await page.waitForTimeout(3600);
        ok(resumed && (await chrome()) === '0', `bırakınca oynamaya döndü ve kontroller gizlendi (oynuyor=${resumed})`);

        // Dokunma hedefi: seek bar en az 28px; basılan buton hover rengiyle yapışık kalmaz.
        const hit = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="seek-bar"]').getBoundingClientRect().height);
        ok(hit >= 28, `seek bar dokunma alanı ${hit}px`);
        await page.touchscreen.tap(pt.x, pt.y);
        await page.waitForTimeout(300);
        const btnState = () => page.evaluate(() => {
            const b = document.getElementById('player').shadowRoot.querySelector('[aria-label="Resim içinde resim"]');
            const r = b.getBoundingClientRect();
            return { bg: getComputedStyle(b).backgroundColor, hover: b.matches(":hover"), x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        const before = await btnState();
        await page.evaluate(() => {
            // PiP açılmasın: yalnızca basma görünümü ölçülüyor.
            document.getElementById('player').shadowRoot.querySelector('[aria-label="Resim içinde resim"]').addEventListener('click', (e) => e.stopImmediatePropagation(), { capture: true });
        });
        await page.touchscreen.tap(before.x, before.y);
        await page.waitForTimeout(400);
        const after = await btnState();
        ok(after.bg === before.bg, `basılan buton vurgulu kalmadı (${before.bg} → ${after.bg}, :hover=${after.hover})`);
    } finally {
        await context.close();
    }
}

async function testUnmuteBadge(browser) {
    console.log('\n[2] Mobil: sessiz oynayan videoda "Sesi aç" rozeti görünüyor, dokununca ses açılıyor ve rozet kayboluyor');
    const { context, page } = await openPlayer(browser, { width: 360, touch: true });
    ok(!(await layout(page)).badgeVisible, 'duraklatılmış videoda rozet yok');
    await page.evaluate(async () => {
        const v = document.getElementById('player').shadowRoot.querySelector('video');
        v.muted = true;
        await v.play().catch(() => {});
    });
    await page.waitForTimeout(300);
    ok((await layout(page)).badgeVisible, 'sessiz oynarken "Sesi aç" rozeti görünüyor');
    // Kontroller otomatik gizlense bile rozet görünür kalmalı (chrome katmanının dışında).
    await page.waitForTimeout(1600);
    const stillVisible = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const badge = root.querySelector('[part="unmute-badge"]');
        return getComputedStyle(badge).display !== 'none' && getComputedStyle(badge).opacity !== '0';
    });
    ok(stillVisible, 'kontroller otomatik gizlendikten sonra da rozet görünür');
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="unmute-badge"]').click());
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => {
        const v = document.getElementById('player').shadowRoot.querySelector('video');
        return { muted: v.muted, paused: v.paused };
    });
    ok(!after.muted, 'rozete dokununca ses açıldı');
    ok(!after.paused, 'rozete dokunmak oynatmayı duraklatmadı (videoya dokunma olarak sayılmadı)');
    ok(!(await layout(page)).badgeVisible, 'ses açılınca rozet kayboldu');
    await context.close();
}

async function testDesktopLayoutAndResize(browser) {
    console.log('\n[3] Masaüstü: normal düzen, rozet yok; pencere daraltılınca kompakta, genişletilince geri dönüyor');
    const { context, page } = await openPlayer(browser, { width: 1000, touch: false });
    let l = await layout(page);
    ok(!l.compact && !l.settingsInTop, 'geniş player normal düzende (ayarlar altta)');
    ok(l.volumeVisible, 'masaüstünde ses butonu görünür');
    await page.evaluate(async () => {
        const v = document.getElementById('player').shadowRoot.querySelector('video');
        v.muted = true;
        await v.play().catch(() => {});
    });
    await page.waitForTimeout(300);
    ok(!(await layout(page)).badgeVisible, 'masaüstünde (fare) sessizken bile rozet çıkmıyor — ses butonu zaten var');

    await page.setViewportSize({ width: 400, height: 800 });
    await page.waitForTimeout(300);
    l = await layout(page);
    ok(l.compact && l.settingsInTop && l.allGroupsInside, 'pencere daraltılınca kompakt düzene geçti (player genişliğine göre)');
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.waitForTimeout(300);
    l = await layout(page);
    ok(!l.compact && !l.settingsInTop && l.fullscreenInBottom, 'genişletilince normal düzene döndü');
    await context.close();
}

async function testCaptionsDropToBottom(browser) {
    console.log('\n[4] Altyazı: kontroller görünürken seek bar\'ın üstünde, gizlenince en altta (mobilde ortada kalmıyor)');
    const { context, page } = await openPlayer(browser, { width: 360, touch: true });
    await page.evaluate(() => {
        document.getElementById('player').options = {
            src: '/sample.mp4',
            muted: true,
            subtitles: [{ src: '/sample.vtt', label: 'Türkçe', srclang: 'tr', default: true }],
        };
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1);
    await page.evaluate(() => {
        document.getElementById('player').shadowRoot.querySelector('video').currentTime = 4;
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-caption-bubble.hp-caption-visible'), { timeout: 5000 });
    await page.waitForTimeout(300);
    const read = () =>
        page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const area = root.querySelector('.video-area').getBoundingClientRect();
            const bubble = root.querySelector('.hp-caption-bubble').getBoundingClientRect();
            const seek = root.querySelector('[part="seek-bar"]').getBoundingClientRect();
            return { gapToBottom: Math.round(area.bottom - bubble.bottom), aboveSeek: bubble.bottom <= seek.top, areaH: area.height };
        });
    const visibleChrome = await read();
    ok(visibleChrome.aboveSeek, `kontroller görünürken altyazı seek bar'ın üstünde (alttan ${visibleChrome.gapToBottom}px)`);

    await page.evaluate(async () => {
        await document.getElementById('player').shadowRoot.querySelector('video').play().catch(() => {});
    });
    await page.waitForTimeout(1900); // otomatik gizleme (1200ms) + geçiş
    const hiddenChrome = await read();
    ok(hiddenChrome.gapToBottom <= Math.max(12, hiddenChrome.areaH * 0.05), `kontroller gizlenince altyazı en alta indi (alttan ${hiddenChrome.gapToBottom}px, eskiden ${visibleChrome.gapToBottom}px)`);
    await context.close();
}

async function testMobileLayout(browser) {
    console.log('\n[12] mobileLayout (varsayılan): dar + dokunmatikte ±10 yok, kenara yakın tek satır, nokta çizgide, çift dokunma sarar');
    const state = (page) =>
        page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const host = root.host.getBoundingClientRect();
            const play = root.querySelector("[part='play-pause-button']").getBoundingClientRect();
            const fs = root.querySelector("[data-ctrl='fullscreen']").getBoundingClientRect();
            return {
                mobile: root.querySelector("[part='control-bar']").hasAttribute('data-mobile'),
                skip: [...root.querySelectorAll('.hp-skip-btn')].some((b) => b.offsetParent),
                left: Math.round(play.left - host.left),
                right: Math.round(host.right - fs.right),
                dots: getComputedStyle(root.querySelector('.hp-seek-thumb')).display !== 'none',
                chrome: root.querySelector('.hp-chrome').style.opacity || '1',
                t: root.querySelector('video').currentTime,
            };
        });
    const { context, page } = await openPlayer(browser, { width: 360, touch: true });
    try {
        await page.evaluate(() => {
            const el = document.getElementById('player');
            // Kontroller kendiliğinden gizlenmesin — yalnızca dokunuşların etkisi ölçülsün.
            el.options = { src: '/sample-30s.mp4', muted: true, skipButtons: true, autoHideDelayMs: 600000 };
        });
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1);
        await page.waitForTimeout(400);
        let s = await state(page);
        ok(s.mobile && !s.skip, `dar + dokunmatik: mobil düzen açık, ±10 gizli ${JSON.stringify(s)}`);
        ok(s.left <= 6 && s.right <= 6, `butonlar kenara yakın (sol ${s.left}px, sağ ${s.right}px)`);
        ok(!s.dots, 'seek bar noktasız (konumu dolan çizgi gösteriyor)');

        // Çift dokunma: sağ taraf +10; tek dokunuşun açtığı kontroller geri alınır (durum değişmez). Oynarken —
        // duraklatılmışken kontroller zaten hep açık.
        await page.evaluate(async () => {
            const v = document.getElementById('player').shadowRoot.querySelector('video');
            await v.play();
            v.currentTime = 5;
        });
        await page.waitForTimeout(200);
        const before = (await state(page)).chrome;
        const pt = await page.evaluate(() => {
            const r = document.getElementById('player').shadowRoot.querySelector('.video-area').getBoundingClientRect();
            return { x: r.left + r.width * 0.85, y: r.top + r.height * 0.4 };
        });
        await page.touchscreen.tap(pt.x, pt.y);
        await page.waitForTimeout(80);
        await page.touchscreen.tap(pt.x, pt.y);
        await page.waitForTimeout(600);
        s = await state(page);
        ok(Math.abs(s.t - 15) < 1 && s.chrome === before, `sağa çift dokunma +10 sn (${s.t.toFixed(1)}), kontrol durumu korundu (${before} → ${s.chrome})`);

        // Tek dokunuş beklemeden kontrolleri açıp kapatır (sarma zinciri — 700 ms — bittikten sonra).
        await page.waitForTimeout(800);
        const c0 = (await state(page)).chrome;
        await page.touchscreen.tap(pt.x, pt.y);
        await page.waitForTimeout(120);
        const c1 = (await state(page)).chrome;
        ok(c1 !== c0, `tek dokunuş hemen kontrolleri değiştirdi (${c0} → ${c1}, 120 ms)`);

        await page.evaluate(() => {
            const el = document.getElementById('player');
            el.options = { ...el.options, mobileLayout: false };
        });
        await page.waitForTimeout(300);
        s = await state(page);
        ok(!s.mobile && s.skip, `mobileLayout: false → eski düzen, ±10 görünür ${JSON.stringify({ mobile: s.mobile, skip: s.skip })}`);
    } finally {
        await context.close();
    }
    const desk = await openPlayer(browser, { width: 360, touch: false });
    try {
        await desk.page.waitForTimeout(300);
        const isMobile = () => desk.page.evaluate(() => document.getElementById('player').shadowRoot.querySelector("[part='control-bar']").hasAttribute('data-mobile'));
        ok(await isMobile(), "varsayılan ('always'): fareli dar pencerede de sade düzen");
        // Fareyle üzerine gelince baştan imlece kadar dolgu (YouTube gibi); dar player'da nokta yok.
        const bar = await desk.page.evaluate(() => {
            const r = document.getElementById('player').shadowRoot.querySelector("[part='seek-bar']").getBoundingClientRect();
            return { x: r.left + r.width * 0.6, y: r.bottom - 4 };
        });
        await desk.page.mouse.move(bar.x, bar.y);
        await desk.page.waitForTimeout(250);
        const fill = await desk.page.evaluate(() => {
            const r = document.getElementById('player').shadowRoot;
            const f = [...r.querySelectorAll('.hp-seek-hover-fill, .hp-chapter-hover')].filter((x) => x.offsetParent);
            return { right: Math.max(...f.map((x) => x.getBoundingClientRect().right)), dot: getComputedStyle(r.querySelector('.hp-seek-thumb')).display };
        });
        ok(Math.abs(fill.right - bar.x) < 2 && fill.dot === 'none', `üzerine gelince dolgu imlece kadar (${Math.round(fill.right)} / ${Math.round(bar.x)}), nokta yok`);
        await desk.page.mouse.move(2, 2);
        await desk.page.evaluate(() => {
            const el = document.getElementById('player');
            el.options = { ...el.options, mobileLayout: true };
        });
        await desk.page.waitForTimeout(300);
        ok(!(await isMobile()), 'mobileLayout: true → fareli dar pencerede açılmıyor (yalnızca dokunmatik)');
        // Sonradan dokunmatiğe geçince (geliştirici araçlarında cihaz görünümü, tablete dokunmatik) düzen kendiliğinden açılır.
        if (only(['chromium'], 'CDP dokunma emülasyonu')) {
            const cdp = await desk.context.newCDPSession(desk.page);
            await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
            await desk.page.waitForTimeout(300);
            const live = await desk.page.evaluate(() => document.getElementById('player').shadowRoot.querySelector("[part='control-bar']").hasAttribute('data-mobile'));
            ok(live, 'sayfa açıkken dokunmatiğe geçince mobil düzen kendiliğinden açıldı');
        }
    } finally {
        await desk.context.close();
    }
}

(async () => {
    const browser = await launchBrowser();
    try {
        await testCompactTouchLayout(browser);
        await testSettingsMenuStaysInside(browser);
        await testChromeStaysWhileMenuOpen(browser);
        await testIphoneFullscreenFallback(browser);
        await testBrowserFullscreen(browser);
        await testSeekBarAtBottom(browser);
        await testUnmuteBadge(browser);
        await testDesktopLayoutAndResize(browser);
        await testCaptionsDropToBottom(browser);
        await testIosNativeFullscreenCaptions(browser);
        await testCenterPlayAboveCaptions(browser);
        await testTapGestures(browser);
        await testTapToPlayCompact(browser);
        await testCenterPlayClearOfSeekBar(browser);
        await testAndroidJitterTap(browser);
        await testTouchQuality(browser);
        await testMobileLayout(browser);
    } finally {
        await browser.close();
    }
    console.log(failures === 0 ? '\nTÜM TESTLER GEÇTİ' : `\n${failures} TEST BAŞARISIZ`);
    process.exit(failures === 0 ? 0 : 1);
})();
