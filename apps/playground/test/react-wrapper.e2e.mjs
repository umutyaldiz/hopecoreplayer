// @hopeplayer/react: useHopeState — dışarıdaki bileşen player durumunu okur, yalnızca seçilen değer değişince çizer.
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

(async () => {
    const browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
    try {
        console.log('\n[1] useHopeState: hazır olunca durum gelir, oynatma / duraklatma yansır, gereksiz çizim yok');
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
        await page.goto(`${BASE}/react-wrapper.html`);
        const text = () => page.evaluate(() => document.getElementById('react-state')?.textContent);
        const ready = await page.waitForFunction(() => document.getElementById('react-state')?.textContent === 'true|0', null, { timeout: 15000 }).then(() => true, () => false);
        ok(ready, `hazır: duraklatılmış, 0. saniye (${await text()})${ready ? '' : ` — sayfa hataları: ${errors.join(' | ').slice(0, 400)}`}`);
        await page.waitForFunction(() => document.querySelector('hope-player').shadowRoot.querySelector('video').readyState >= 2, null, { timeout: 10000 });
        const before = await page.evaluate(() => window.__renders);
        await page.evaluate(() => document.querySelector('hope-player').play());
        const playing = await page.waitForFunction(() => /^false\|[2-9]/.test(document.getElementById('react-state')?.textContent ?? ''), null, { timeout: 6000 }).then(() => true, () => false);
        ok(playing, `oynarken paused false, saniye ilerliyor (${await text()})`);
        const renders = (await page.evaluate(() => window.__renders)) - before;
        // ~2 sn: oynat + saniye başına bir çizim (timeupdate 4 / sn gelse de).
        ok(renders <= 6, `yalnızca seçilen değer değişince çizdi (${renders} çizim)`);
        await page.evaluate(() => document.querySelector('hope-player').pause());
        const stopped = await page.waitForFunction(() => document.getElementById('react-state')?.textContent.startsWith('true|'), null, { timeout: 3000 }).then(() => true, () => false);
        ok(stopped, `duraklatınca paused true (${await text()})`);
        ok(errors.length === 0, `sayfa hatası yok (${errors.join(' | ')})`);
    } finally {
        await page.close();
        await browser.close();
    }
    console.log(`\n${failures === 0 ? 'TÜM TESTLER GEÇTİ' : `${failures} TEST BAŞARISIZ`}`);
    process.exit(failures === 0 ? 0 : 1);
})();
