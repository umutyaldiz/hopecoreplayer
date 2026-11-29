// WebVTT: STYLE (::cue, sınıflar, etiketler, konuşmacı), REGION, line / position / size / align, karaoke, güvenlik,
// kullanıcı tercihinin önceliği. Altyazılar player'ın kendi katmanında çizilir — her tarayıcıda aynı.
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

const VTT = `WEBVTT

STYLE
::cue {
  color: #FFFFFF;
  background-color: rgba(0, 0, 0, 0.75);
  font-family: Arial, sans-serif;
  font-size: 20px;
  text-shadow: 2px 2px 4px #000000;
}

/* Özel sınıf tanımlamaları — boş satırdan sonra da STYLE sürer */
::cue(.sari) {
  color: #FFD700;
  font-weight: bold;
}

::cue(.kirmizi-kutu) {
  color: #FFFFFF;
  background-color: rgba(200, 0, 0, 0.85);
}
::cue(b) {
  color: #00FFFF;
}
::cue(v[voice="Spiker"]) {
  font-style: italic;
}
::cue(:future) {
  color: rgb(10, 20, 30);
}
::cue(.kotu) {
  background-image: url(http://127.0.0.1:9/track.png);
  position: fixed;
  color: rgb(1, 2, 3);
}
.hp-chrome { display: none; }

REGION
id:ust-bolge
width:80%
lines:2
regionanchor:50%,0%
viewportanchor:50%,10%

00:00:00.200 --> 00:00:01.040 line:85% position:50% size:80% align:center
<c.sari>Galata'nın</c> arnavut kaldırımlı sokakları

00:00:01.040 --> 00:00:02.250 line:10% position:50% align:center
İnce belli bardakta <b>demli bir çay</b>

00:00:02.250 --> 00:00:03.420 line:80% position:10% size:50% align:left
Martılar eşliğinde Boğaz'da vapur keyfi

00:00:03.420 --> 00:00:04.580 line:80% position:90% size:50% align:right
Kilim minderde uyuklayan bir <i>İstanbul kedisi</i>

00:00:04.580 --> 00:00:05.750 line:50% position:50% align:center
<c.kirmizi-kutu>Kırmızı nostaljik tramvay</c>

00:00:05.750 --> 00:00:06.960 region:ust-bolge
<u>Sıcacık, çıtır bir simit</u>

00:00:06.960 --> 00:00:08.080 line:90% align:center
<v Spiker>Kapalıçarşı'da rengârenk baharatlar

00:00:08.080 --> 00:00:09.080
Düz satır <c.kotu>kötü</c> <script>alert(1)</script>&amp; <img src=x onerror=alert(1)>

00:00:09.080 --> 00:00:10.000 line:20% position:50% align:center
Köprü <00:00:09.500>manzarasına <00:00:09.900>karşı`;

async function open(browser, init) {
    const context = await browser.newContext({ viewport: { width: 960, height: 640 } });
    const page = await context.newPage();
    const external = [];
    page.on('request', (r) => {
        if (r.url().includes('127.0.0.1:9')) external.push(r.url());
    });
    await page.route('**/styled.vtt', (route) => route.fulfill({ status: 200, contentType: 'text/vtt', body: VTT }));
    if (init) await page.addInitScript(init);
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { src: '/sample.mp4', muted: true, subtitles: [{ src: '/styled.vtt', label: 'TR', srclang: 'tr', default: true }] };
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 2, null, { timeout: 10000 });
    return { context, page, external };
}

/** t saniyesine gider, cue değişimini bekler, yerleşim ve stilleri okur. */
async function at(page, t) {
    await page.evaluate((t) => {
        const v = document.getElementById('player').shadowRoot.querySelector('video');
        v.pause();
        v.currentTime = t;
    }, t);
    await page.waitForFunction(
        (t) => {
            const r = document.getElementById('player').shadowRoot;
            const v = r.querySelector('video');
            return Math.abs(v.currentTime - t) < 0.05 && !v.seeking && r.querySelector('.hp-caption-layer .hp-cue');
        },
        t,
        { timeout: 5000 }
    ).catch(() => {});
    await page.waitForTimeout(150);
    return page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const v = root.querySelector('video');
        const vr = v.getBoundingClientRect();
        const scale = Math.min(vr.width / v.videoWidth, vr.height / v.videoHeight);
        const W = v.videoWidth * scale;
        const H = v.videoHeight * scale;
        const L = vr.left + (vr.width - W) / 2;
        const T = vr.top + (vr.height - H) / 2;
        const box = root.querySelector('.hp-cue-box, .hp-cue-region');
        const cue = root.querySelector('.hp-cue');
        const b = box?.getBoundingClientRect();
        const cs = (el) => (el ? getComputedStyle(el) : null);
        const pick = (sel) => {
            const el = root.querySelector(sel);
            const s = cs(el);
            return s ? { color: s.color, bg: s.backgroundColor, weight: s.fontWeight, style: s.fontStyle, image: s.backgroundImage, position: s.position, text: el.textContent } : null;
        };
        return {
            kind: box ? (box.classList.contains('hp-cue-region') ? 'region' : 'box') : root.querySelector('.hp-caption-bubble.hp-caption-visible') ? 'bubble' : 'none',
            text: cue?.textContent ?? '',
            // Görüntü alanına göre yüzdeler.
            left: b ? ((b.left - L) / W) * 100 : null,
            right: b ? ((b.right - L) / W) * 100 : null,
            top: b ? ((b.top - T) / H) * 100 : null,
            bottom: b ? ((b.bottom - T) / H) * 100 : null,
            width: b ? (b.width / W) * 100 : null,
            align: box ? cs(box.querySelector('.hp-cue-line') ?? box).textAlign : null,
            cue: cue ? { color: cs(cue).color, bg: cs(cue).backgroundColor, font: cs(cue).fontFamily, shadow: cs(cue).textShadow, size: parseFloat(cs(cue).fontSize) } : null,
            bubbleSize: parseFloat(cs(root.querySelector('.hp-caption-bubble')).fontSize),
            sari: pick('.hp-cue .sari'),
            b: pick('.hp-cue b'),
            red: pick('.hp-cue .kirmizi-kutu'),
            u: pick('.hp-cue u'),
            i: pick('.hp-cue i'),
            voice: pick('.hp-cue [data-voice]'),
            kotu: pick('.hp-cue .kotu'),
            scripts: root.querySelectorAll('.hp-caption-layer script, .hp-caption-layer img').length,
            future: [...root.querySelectorAll('.hp-cue .hp-ts')].map((s) => `${s.className}|${getComputedStyle(s).color}`),
            chromeDisplay: getComputedStyle(root.querySelector('.hp-chrome') ?? root.host).display,
            seekTop: ((root.querySelector('[part="seek-bar"]').getBoundingClientRect().top - T) / H) * 100,
            chromeHidden: root.querySelector('.video-area').hasAttribute('data-chrome-hidden'),
        };
    });
}

const near = (a, b, tol = 3) => a !== null && Math.abs(a - b) <= tol;

async function testStyles(browser) {
    console.log('\n[1] STYLE: ::cue kökü, sınıflar, etiketler; konum line / position / size / align');
    const { context, page, external } = await open(browser);
    let s = await at(page, 0.5);
    ok(s.kind === 'box' && /Galata/.test(s.text), `konumlu kutu (${s.kind}, "${s.text}")`);
    ok(s.cue.color === 'rgb(255, 255, 255)' && s.cue.bg === 'rgba(0, 0, 0, 0.75)' && /Arial/.test(s.cue.font) && s.cue.shadow.includes('2px 2px 4px'), `::cue kökü: renk, zemin, Arial, gölge (${JSON.stringify(s.cue)})`);
    ok(near(s.cue.size / s.bubbleSize, 1.25, 0.02), `20px → player ile ölçeklenen 1.25× (${(s.cue.size / s.bubbleSize).toFixed(2)})`);
    ok(s.sari?.color === 'rgb(255, 215, 0)' && Number(s.sari.weight) >= 700, `::cue(.sari) sarı + kalın (${JSON.stringify(s.sari)})`);
    ok(near(s.width, 80) && near((s.left + s.right) / 2, 50), `size:80% position:50% (genişlik ${s.width?.toFixed(1)}%, orta ${((s.left + s.right) / 2).toFixed(1)}%)`);
    // line:85% kontroller görünürken seek bar'ın üstüne itilir.
    ok(s.bottom <= s.seekTop + 0.5 || near(s.top, 85), `line:85% → seek bar'ın üstünde (alt ${s.bottom?.toFixed(1)}%, seek ${s.seekTop.toFixed(1)}%)`);
    ok(s.chromeDisplay !== 'none', 'dosyadaki ::cue dışı kural (.hp-chrome) uygulanmadı');

    s = await at(page, 1.5);
    ok(near(s.top, 10) && s.b?.color === 'rgb(0, 255, 255)', `line:10% üstte (${s.top?.toFixed(1)}%), ::cue(b) camgöbeği (${s.b?.color})`);

    s = await at(page, 2.8);
    ok(near(s.left, 10) && near(s.width, 50) && s.align === 'left', `position:10% size:50% align:left (sol ${s.left?.toFixed(1)}%, genişlik ${s.width?.toFixed(1)}%, ${s.align})`);

    s = await at(page, 4);
    ok(near(s.right, 90) && near(s.width, 50) && s.align === 'right' && s.i?.style === 'italic', `position:90% align:right (sağ ${s.right?.toFixed(1)}%, ${s.align}), <i> italik`);

    s = await at(page, 5.2);
    ok(near((s.top + s.bottom) / 2, 50, 8) && s.red?.bg === 'rgba(200, 0, 0, 0.85)', `line:50% ortada, ::cue(.kirmizi-kutu) kırmızı zemin (${s.red?.bg})`);

    s = await at(page, 6.3);
    ok(s.kind === 'region' && near(s.width, 80) && near(s.top, 10) && near((s.left + s.right) / 2, 50), `REGION: genişlik 80%, üst 10%, ortalı (${s.kind} ${s.width?.toFixed(1)}% ${s.top?.toFixed(1)}%)`);
    ok(!!s.u && /simit/.test(s.u.text), '<u> bölgede');

    s = await at(page, 7.5);
    ok(s.voice?.style === 'italic' && /baharat/.test(s.voice.text), `<v Spiker> + ::cue(v[voice="Spiker"]) italik (${s.voice?.style})`);

    s = await at(page, 8.5);
    ok(s.kind === 'bubble' && /Düz satır/.test(s.text), `konumsuz satır sürüklenebilir balonda (${s.kind})`);
    ok(s.scripts === 0, `cue içindeki HTML eleman olmadı (script/img ${s.scripts})`);
    ok(s.text.includes('&') && !s.text.includes('&amp;'), `&amp; çözüldü ("${s.text}")`);
    ok(s.kotu && s.kotu.image === 'none' && s.kotu.position !== 'fixed' && s.kotu.color === 'rgb(1, 2, 3)', `url() ve position atıldı, izinli renk kaldı (${JSON.stringify(s.kotu)})`);
    ok(external.length === 0, `dışarıya istek yok (${external.length})`);

    s = await at(page, 9.3);
    ok(s.future.length === 2 && s.future.every((f) => f.startsWith('hp-ts hp-future') && f.endsWith('rgb(10, 20, 30)')), `karaoke: gelecek parçalar ::cue(:future) (${s.future.join(' ; ')})`);
    s = await at(page, 9.95);
    ok(s.future.every((f) => f.includes('hp-past')), `karaoke: süre geçince :past (${s.future.join(' ; ')})`);
    await context.close();
}

async function testUserWins(browser) {
    console.log('\n[2] İzleyicinin ayarlar menüsü seçimi dosyanın stilinin önüne geçer');
    const { context, page } = await open(browser, () => {
        localStorage.setItem('hope-caption-text-color', '#18ffff');
        localStorage.setItem('hope-caption-bg-color', 'rgba(13, 71, 161, 0.8)');
    });
    const s = await at(page, 0.5);
    ok(s.sari?.color === 'rgb(24, 255, 255)' && s.cue.color === 'rgb(24, 255, 255)', `seçilen yazı rengi (${s.sari?.color})`);
    ok(s.cue.bg === 'rgba(13, 71, 161, 0.8)', `seçilen zemin (${s.cue.bg})`);
    await context.close();
}

async function testPlainUnchanged(browser) {
    console.log('\n[3] Ayarsız / STYLE\'sız dosya: eskisi gibi tek balon, varsayılan zemin');
    const { context, page } = await open(browser);
    await page.route('**/plain.vtt', (route) => route.fulfill({ status: 200, contentType: 'text/vtt', body: 'WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nMerhaba <b>dünya</b>\n' }));
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { src: '/sample.mp4', muted: true, subtitles: [{ src: '/plain.vtt', label: 'TR', srclang: 'tr', default: true }] };
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 2, null, { timeout: 10000 });
    await at(page, 1);
    const s = await page.evaluate(() => {
        const r = document.getElementById('player').shadowRoot;
        const bubble = r.querySelector('.hp-caption-bubble');
        return { text: bubble.textContent, bg: getComputedStyle(bubble).backgroundColor, boxes: r.querySelectorAll('.hp-cue-box, .hp-cue-region').length, bold: !!bubble.querySelector('b') };
    });
    ok(s.text === 'Merhaba dünya' && s.bg === 'rgba(0, 0, 0, 0.75)' && s.boxes === 0 && s.bold, `tek balon (${JSON.stringify(s)})`);
    await context.close();
}

const browser = await launchBrowser();
try {
    await testStyles(browser);
    await testUserWins(browser);
    await testPlainUnchanged(browser);
} finally {
    await browser.close();
}
console.log(failures ? `\n${failures} hata` : '\nhepsi geçti');
process.exit(failures ? 1 : 0);
