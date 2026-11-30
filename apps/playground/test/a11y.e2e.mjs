// HopeCorePlayer — erişilebilirlik (WCAG 2.1 A/AA): axe-core taraması (player'ın açık / etkileşimli durumları dahil),
// klavyeyle Tab sırası ve odak göstergesi.
// Playground çalışıyor olmalı (npm run dev --workspace=apps/playground, port HOPE_TEST_PORT ya da 5183).
import { launchBrowser } from './_browser.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const AXE = require.resolve('axe-core/axe.min.js');
const BASE = `http://localhost:${process.env.HOPE_TEST_PORT ?? 5183}`;
let failures = 0;
const ok = (cond, msg) => {
    if (cond) console.log(`  OK  ${msg}`);
    else {
        console.log(`  FAIL ${msg}`);
        failures++;
    }
};

/** Player'daki WCAG 2.1 A/AA ihlalleri (sayfa düzeyi kurallar — landmark, başlık — playground'a ait, sayılmaz). */
async function violations(page) {
    await page.addScriptTag({ path: AXE });
    return page.evaluate(async () => {
        const res = await window.axe.run(document.getElementById('player'), {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        });
        return res.violations.map((v) => `${v.id} (${v.impact}) ×${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' > ')).join(' | ')}`);
    });
}

async function open(browser, query = '') {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    await page.goto(`${BASE}/${query}`);
    await page.waitForFunction(() => !!document.getElementById('player')?.shadowRoot?.querySelector('video'), null, { timeout: 8000 });
    await page.waitForTimeout(800);
    await page.mouse.move(450, 300); // kontroller görünür
    return page;
}

const shadow = (page, fn) => page.evaluate(fn);

async function testStates(browser) {
    console.log('\n[1] axe-core: player\'ın durumlarında WCAG 2.1 A/AA ihlali yok');
    const states = [
        ['varsayılan player', '', null],
        ['ayarlar menüsü açık', '', () => document.getElementById('player').shadowRoot.querySelector('button[aria-label="Ayarlar"]').click()],
        ['ses modu (plak)', '?feature=audio', null],
        ['ses modu (kompakt)', '?feature=audio&layout=compact', null],
        ['ödüllü reklam penceresi', '?feature=rewarded', () => document.getElementById('player').shadowRoot.querySelector('[part="rewarded-button"]').click()],
        ['TV\'ye yayın butonu', '?feature=cast', null],
        [
            'yönlendirme kartı',
            '?feature=redirect-card',
            () => {
                const el = document.getElementById('player');
                el.addEventListener('hp:redirect', (e) => e.preventDefault());
                const v = el.shadowRoot.querySelector('video');
                v.currentTime = v.duration - 4;
                void v.play();
            },
        ],
        ['yönlendirme ekranı', '?feature=redirect', () => document.getElementById('player').shadowRoot.querySelector('video').dispatchEvent(new Event('ended'))],
        ['sponsorluk', '?feature=sponsorship', () => void document.getElementById('player').play()],
    ];
    for (const [name, query, action] of states) {
        const page = await open(browser, query);
        if (action) {
            await shadow(page, action);
            await page.waitForTimeout(1200);
        }
        const v = await violations(page);
        ok(v.length === 0, `${name}${v.length ? ': ' + v.join('; ') : ''}`);
        await page.close();
    }
}

async function testKeyboard(browser) {
    console.log('\n[2] Klavye: Tab ile tüm kontrollere ulaşılıyor, odak görünür');
    const page = await open(browser);
    const stops = [];
    for (let i = 0; i < 16; i++) {
        await page.keyboard.press('Tab');
        const f = await shadow(page, () => {
            const a = document.getElementById('player').shadowRoot.activeElement;
            if (!a) return null;
            const cs = getComputedStyle(a);
            const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
            return { name: a.getAttribute('aria-label') || a.textContent.trim(), ring };
        });
        if (f) stops.push(f);
    }
    const names = stops.map((s) => s.name);
    for (const want of ['Oynat', 'Video konumu', 'Sesi aç', 'Ayarlar', 'Tam ekran']) ok(names.includes(want), `Tab ile "${want}" kontrolüne ulaşıldı`);
    const invisible = stops.filter((s) => !s.ring).map((s) => s.name);
    ok(invisible.length === 0, `her odakta görünür odak göstergesi var${invisible.length ? ' — eksik: ' + invisible.join(', ') : ''}`);
    await page.close();
}

async function testHostTabindex(browser) {
    console.log('\n[3] Host tabindex: varsayılan 0 (negatif olursa tüm kontroller Tab sırasından çıkar); sayfanın verdiği değer korunur');
    const page = await open(browser);
    const r = await page.evaluate(() => {
        const a = document.createElement('hope-player');
        document.body.appendChild(a);
        const b = document.createElement('hope-player');
        b.setAttribute('tabindex', '-1');
        document.body.appendChild(b);
        return { auto: a.getAttribute('tabindex'), own: b.getAttribute('tabindex'), page: document.getElementById('player').getAttribute('tabindex') };
    });
    ok(r.auto === '0' && r.page === '0', `tabindex verilmeyen player → "0" (${r.auto}, ${r.page})`);
    ok(r.own === '-1', 'sayfanın verdiği tabindex="-1" korunuyor');
    await page.close();
}

const say = (page) => page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.video-area > [role="status"]')?.textContent ?? null);
const press = async (page, key) => {
    await page.evaluate(() => document.getElementById('player').focus());
    await page.keyboard.press(key);
    await page.waitForTimeout(450);
};

async function testAnnouncements(browser) {
    console.log('\n[4] Ekran okuyucu: kapsayıcı rolü / adı, seek bar sesli okunuşu, kullanıcı değişikliklerinin duyurulması');
    const page = await open(browser);
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').duration > 0, null, { timeout: 8000 });
    const host = await page.evaluate(() => {
        const el = document.getElementById('player');
        return { role: el.getAttribute('role'), label: el.getAttribute('aria-label') };
    });
    ok(host.role === 'group' && host.label === 'Video oynatıcı', `<hope-player role="group" aria-label="Video oynatıcı"> (${JSON.stringify(host)})`);
    const vt = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-seekbar').getAttribute('aria-valuetext'));
    ok(/saniye|dakika/.test(vt ?? '') && vt.includes(' / '), `seek bar aria-valuetext okunur süre: "${vt}"`);
    ok((await say(page)) === '', 'sayfa açılırken duyuru yok');

    await press(page, 'm');
    const muted = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').muted);
    ok((await say(page)) === (muted ? 'Ses kapatıldı' : 'Ses açıldı'), `M → "${await say(page)}"`);

    await press(page, '5');
    const half = await page.evaluate(() => {
        const v = document.getElementById('player').shadowRoot.querySelector('video');
        return Math.abs(v.currentTime - v.duration / 2) < 1.5;
    });
    ok(half, '5 → videonun %50 noktası');
    ok(/^Konum /.test((await say(page)) ?? ''), `rakamla atlama duyuruluyor: "${await say(page)}"`);

    await press(page, 'Home');
    ok((await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').currentTime)) < 1, 'Home → başa');

    await press(page, '>');
    const rate = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').playbackRate);
    ok(rate === 1.25 && (await say(page)) === 'Hız 1,25x', `> → hız ${rate}, "${await say(page)}"`);
    await press(page, '<');
    ok((await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').playbackRate)) === 1, '< → hız 1');

    const keys = await page.evaluate(() => {
        const r = document.getElementById('player').shadowRoot;
        const play = r.querySelector('[part="play-button"]') ?? r.querySelector('button[data-shortcut="K"]');
        return { play: play?.getAttribute('aria-keyshortcuts'), mute: r.querySelector('[part="volume-button"]').getAttribute('aria-keyshortcuts') };
    });
    ok(keys.play === 'Space K' && keys.mute === 'M', `aria-keyshortcuts: oynat "${keys.play}", ses "${keys.mute}"`);
    await page.close();
}

async function testHotkeys(browser) {
    console.log('\n[5] options.hotkeys: tuşlar değişir, kapatılan eylem çalışmaz, ipuçları güncellenir');
    const page = await open(browser);
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { ...el.options, hotkeys: { togglePlay: 'p', toggleMute: false, seekForward: 'Shift+ArrowRight' } };
    });
    await page.waitForTimeout(600);
    const before = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').muted);
    await press(page, 'm');
    ok((await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').muted)) === before, 'kapatılan M çalışmıyor');
    const paused = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
    await press(page, 'p');
    ok((await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused)) !== paused, 'P oynat / duraklat');
    const tips = await page.evaluate(() => {
        const r = document.getElementById('player').shadowRoot;
        const play = r.querySelector('button[aria-keyshortcuts="P"]');
        return { play: play?.dataset.shortcut, mute: r.querySelector('[part="volume-button"]').hasAttribute('aria-keyshortcuts') };
    });
    ok(tips.play === 'P' && !tips.mute, `ipuçları: oynat "${tips.play}", ses kısayolu kaldırıldı`);
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { ...el.options, hotkeys: false };
    });
    await page.waitForTimeout(400);
    const p2 = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
    await press(page, 'k');
    ok((await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused)) === p2, 'hotkeys: false → K çalışmıyor');
    await page.close();
}

async function testSsrImport() {
    console.log('\n[6] SSR: paket Node\'da (DOM yokken) içe aktarılabiliyor');
    try {
        const m = await import('@hopeplayer/core');
        ok(typeof m.HopePlayerElement === 'function', 'import("@hopeplayer/core") Node\'da çalışıyor');
    } catch (e) {
        ok(false, `Node import hatası: ${e.message}`);
    }
}

(async () => {
    const browser = await launchBrowser({ autoplay: true });
    try {
        await testStates(browser);
        await testKeyboard(browser);
        await testHostTabindex(browser);
        await testAnnouncements(browser);
        await testHotkeys(browser);
        await testSsrImport();
    } finally {
        await browser.close();
    }
    console.log(failures ? `\n${failures} test başarısız` : '\nTümü geçti');
    process.exit(failures ? 1 : 0);
})();
