// Ayarlar menüsü en üst katmanda (Popover + Anchor Positioning): sayfa kırpması / z-index, Esc, tam ekran, taşıma, eski tarayıcı.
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

async function open(browser, { url = '/', vp = { width: 1000, height: 700 }, noAnchor = false } = {}) {
    const context = await browser.newContext({ viewport: vp });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    if (noAnchor) {
        await page.addInitScript(() => {
            const orig = CSS.supports.bind(CSS);
            CSS.supports = (...a) => (/anchor/.test(a.join(' ')) ? false : orig(...a));
        });
    }
    await page.goto(BASE + url);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('.hp-settings button'));
    await page.waitForTimeout(300);
    return { context, page, errors };
}

const click = (page) => page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-settings button').click());
/** Panel açık mı, en üst katmanda mı, ortasında görünen eleman player mı. */
const state = (page) =>
    page.evaluate(() => {
        const host = document.getElementById('player');
        const root = host.shadowRoot;
        const p = root.querySelector('.hp-chip-panel');
        const r = p.getBoundingClientRect();
        const b = root.querySelector('.hp-settings button').getBoundingClientRect();
        const hit = r.width ? document.elementFromPoint(r.left + r.width / 2, r.top + 10) : null;
        return {
            popover: p.hasAttribute('popover'),
            top: p.matches(':popover-open'),
            open: !p.classList.contains('hp:hidden'),
            shown: getComputedStyle(p).display !== 'none',
            visible: hit === host,
            above: r.bottom <= b.top + 1,
            rightAligned: Math.abs(r.right - b.right) < 1,
            focusOnButton: root.activeElement === root.querySelector('.hp-settings button'),
        };
    });

async function testTopLayer(browser) {
    console.log('\n[1] En üst katman: aynı yer, sayfadaki overflow: hidden ve z-index menüyü kesmez');
    const { context, page, errors } = await open(browser);
    await click(page);
    await page.waitForTimeout(300);
    let s = await state(page);
    ok(s.popover && s.top && s.open, `popover açık (${JSON.stringify(s)})`);
    ok(s.above && s.rightAligned && s.visible, 'butonun üstünde, sağa hizalı, görünür');
    await click(page);
    await page.waitForTimeout(300);
    s = await state(page);
    ok(!s.top && !s.open && !s.shown, 'ikinci tıkla kapandı');

    // Ses çubuğu (taşan menü) overflow: hidden bir kutunun içinde; üstünde z-index'li sabit bir şerit.
    await page.goto(`${BASE}/?feature=audio&layout=compact`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('.hp-bar-meta'));
    await page.evaluate(() => {
        const host = document.getElementById('player');
        const box = document.createElement('div');
        box.style.cssText = 'overflow:hidden;position:relative;z-index:1;border-radius:12px';
        host.before(box);
        box.appendChild(host);
        const bar = document.createElement('div');
        bar.style.cssText = 'position:fixed;left:0;right:0;z-index:99999;background:#c00';
        document.body.appendChild(bar);
        const r = host.getBoundingClientRect();
        Object.assign(bar.style, { top: `${r.top - 60}px`, height: '50px' });
    });
    await page.waitForTimeout(300);
    await click(page);
    await page.waitForTimeout(300);
    s = await state(page);
    ok(s.top && s.visible, `kırpan kutu ve üstteki z-index şeridi menüyü örtmedi (görünür=${s.visible})`);
    ok(!errors.length, `sayfa hatası yok ${errors.join(' | ')}`);
    await context.close();
}

async function testKeyboardAndFade(browser) {
    console.log('\n[2] Esc kapatır (odak ayarlar butonuna döner); kapanırken kısa solma');
    const { context, page } = await open(browser);
    await click(page);
    await page.waitForTimeout(300);
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-chip-panel button').focus());
    await page.keyboard.press('Escape');
    await page.waitForTimeout(40);
    const mid = await page.evaluate(() => {
        const p = document.getElementById('player').shadowRoot.querySelector('.hp-chip-panel');
        return { display: getComputedStyle(p).display, opacity: +getComputedStyle(p).opacity, overlay: CSS.supports('overlay: auto') };
    });
    await page.waitForTimeout(300);
    const s = await state(page);
    ok(!s.open && !s.top && !s.shown, 'Esc ile kapandı');
    ok(s.focusOnButton, 'odak ayarlar butonunda');
    // Solma en üst katmanda `overlay` ister (yalnızca Chromium); Firefox / Safari'de menü eskisi gibi anında kapanır.
    if (mid.overlay) ok(mid.display !== 'none' && mid.opacity < 1, `kapanış anında hâlâ görünür ve soluyor (opacity ${mid.opacity.toFixed(2)})`);
    else console.log('  --  overlay yok: solma atlandı, menü anında kapandı');
    await context.close();
}

async function testFullscreenAndMove(browser) {
    console.log('\n[3] Tam ekranda ve player taşınınca menü üstte ve açık kalır');
    const { context, page } = await open(browser);
    await click(page);
    await page.waitForTimeout(300);
    await page.evaluate(() => document.getElementById('player').requestFullscreen());
    await page.waitForTimeout(600);
    let s = await state(page);
    const fs = await page.evaluate(() => !!document.fullscreenElement);
    ok(fs && s.open && s.top && s.visible, `tam ekranda menü görünür (fs=${fs}, ${JSON.stringify(s)})`);
    await page.evaluate(() => document.exitFullscreen());
    await page.waitForTimeout(600);
    s = await state(page);
    ok(s.open && s.visible, 'tam ekrandan çıkınca da görünür');

    await page.evaluate(() => {
        const box = document.createElement('div');
        document.body.prepend(box);
        box.appendChild(document.getElementById('player'));
    });
    await page.waitForTimeout(500);
    s = await state(page);
    ok(s.open === s.top && (!s.open || s.visible), `taşındıktan sonra durum tutarlı (${JSON.stringify(s)})`);
    const hasMove = await page.evaluate(() => typeof Element.prototype.moveBefore === 'function');
    if (hasMove) {
        await page.evaluate(() => {
            const host = document.getElementById('player');
            if (!host.shadowRoot.querySelector('.hp-chip-panel:popover-open')) host.shadowRoot.querySelector('.hp-settings button').click();
        });
        await page.waitForTimeout(300);
        await page.evaluate(() => {
            const box = document.createElement('div');
            document.body.appendChild(box);
            box.moveBefore(document.getElementById('player'), null);
        });
        await page.waitForTimeout(500);
        s = await state(page);
        ok(s.open === s.top && (!s.open || s.visible), `moveBefore sonrası durum tutarlı (${JSON.stringify(s)})`);
    }
    await context.close();
}

async function testFallback(browser) {
    console.log('\n[4] Anchor Positioning yoksa eski yerleşim (player içinde)');
    const { context, page, errors } = await open(browser, { noAnchor: true });
    await click(page);
    await page.waitForTimeout(300);
    const s = await state(page);
    ok(!s.popover && s.open && s.above && s.rightAligned && s.visible, `popover yok, butonun üstünde (${JSON.stringify(s)})`);
    await page.keyboard.press('Escape');
    ok(!errors.length, `sayfa hatası yok ${errors.join(' | ')}`);
    await context.close();
}

async function testNarrowPhone(browser) {
    console.log('\n[5] Dar telefon (320px): Oynatma Hızı alt menüsü player\'ın dışına taşmaz (popover ve eski yol)');
    for (const noAnchor of [false, true]) {
        const { context, page } = await open(browser, { vp: { width: 320, height: 640 }, noAnchor });
        await click(page);
        await page.waitForTimeout(300);
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-chip-panel button').click());
        await page.waitForTimeout(700);
        const r = await page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const p = root.querySelector('.hp-chip-panel').getBoundingClientRect();
            const a = root.querySelector('.video-area').getBoundingClientRect();
            return { left: Math.round(p.left - a.left), right: Math.round(a.right - p.right), top: Math.round(p.top - a.top), bottom: Math.round(a.bottom - p.bottom) };
        });
        ok(r.left >= 0 && r.right >= 0 && r.top >= 0 && r.bottom >= 0, `${noAnchor ? 'eski yol' : 'popover'}: player içinde (${JSON.stringify(r)})`);
        await context.close();
    }
}

const browser = await launchBrowser();
try {
    await testTopLayer(browser);
    await testKeyboardAndFade(browser);
    await testFullscreenAndMove(browser);
    await testFallback(browser);
    await testNarrowPhone(browser);
} finally {
    await browser.close();
}
console.log(failures ? `\n${failures} FAIL` : '\nHepsi geçti');
process.exit(failures ? 1 : 0);
