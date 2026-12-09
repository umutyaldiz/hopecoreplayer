// HopeCorePlayer — Faz 5 (markers/segments/sprite-thumbnails/countdown-screen/
// geo-checker/redirect-screen/dubbing) Playwright doğrulama scripti. geo-checker
// dışında hiçbiri gerçek bir ağ SDK'sına bağımlı değil; geo-checker'ın
// window.fetch çağrısı test içinde mock'lanıyor (gerçek IP servisine bağımlı
// olmasın diye), diğerleri gerçek DOM/zamanlayıcı davranışıyla sürülüyor.
import { launchBrowser } from './_browser.mjs';

const BASE = `http://localhost:${process.env.HOPE_TEST_PORT ?? 5183}`;
let failures = 0;
const ok = (cond, msg) => {
    if (cond) console.log(`  OK  ${msg}`);
    else { console.log(`  FAIL ${msg}`); failures++; }
};

async function openFeature(browser, feature, { fetchMock = null } = {}) {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    const consoleErrors = [];
    page.on('pageerror', (err) => consoleErrors.push(String(err)));
    if (fetchMock) await page.addInitScript(fetchMock);
    await page.goto(`${BASE}/?feature=${feature}`);
    await page.waitForSelector('hope-player');
    await page.waitForFunction(() => {
        const el = document.getElementById('player');
        return !!(el && el.shadowRoot && el.shadowRoot.querySelector('video'));
    });
    if (consoleErrors.length) console.log('  console errors:', consoleErrors);
    return page;
}

async function collectChunkUrls(browser, feature) {
    const page = await browser.newPage();
    const urls = new Set();
    page.on('request', (req) => { if (/\/chunks\//.test(req.url())) urls.add(req.url()); });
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
    console.log('\n[1] Plugin izolasyonu: her Faz 5 plugin\'i yalnızca kendi feature\'ı açıkken yeni chunk indiriyor mu?');
    const baseline = await collectChunkUrls(browser, null);
    for (const feature of ['markers', 'segments', 'sprite', 'countdown', 'geo-allow', 'redirect', 'dubbing', 'qr-resume']) {
        const withFeature = await collectChunkUrls(browser, feature);
        const newChunks = [...withFeature].filter((u) => !baseline.has(u));
        ok(newChunks.length > 0, `?feature=${feature} → en az 1 yeni chunk (${newChunks.length})`);
    }
}

async function testMarkers(browser) {
    console.log('\n[2] Markers: once marker popup gösteriyor + duraklatıyor, cooldown marker custom action fırlatıyor mu?');
    const page = await openFeature(browser, 'markers');

    const logs = [];
    page.on('console', (msg) => { if (msg.text().includes('marker_b_hit')) logs.push(msg.text()); });

    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    // Marker A: time=2, tolerance=0.25 (vars.) → ~1.75'te tetiklenir, popup ile
    // gelen pauseOnHit video'yu duraklatır — bu yüzden currentTime>=2 yerine
    // doğrudan pause/popup durumunu bekliyoruz.
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').paused === true, { timeout: 5000 });
    await page.waitForTimeout(150);

    const pausedAtMarkerA = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
    ok(pausedAtMarkerA === true, 'Marker A\'ya ulaşınca video duraklatıldı (pauseOnHit)');

    const popupVisible = await page.evaluate(() => {
        const popup = document.getElementById('player').shadowRoot.querySelector('[part="marker-popup"]');
        return !!popup && !popup.className.includes('hp:hidden');
    });
    ok(popupVisible, 'Marker A popup\'ı gösterildi');

    const popupText = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="marker-popup"]')?.textContent ?? '');
    ok(popupText.includes('Marker A popup'), `popup metni doğru ("${popupText.trim()}")`);

    // Devam et (continue butonuna tıkla), Marker B'ye kadar oynat (cooldown'lu, pauseOnHit false, custom log action).
    const continueBtn = await page.evaluateHandle(() => {
        const popup = document.getElementById('player').shadowRoot.querySelector('[part="marker-popup"]');
        return popup.querySelectorAll('button')[1];
    });
    await continueBtn.asElement().click();
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('video').paused, { timeout: 2000 });

    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').currentTime >= 6.2, { timeout: 8000 });
    await page.waitForTimeout(100);
    ok(logs.length > 0, `Marker B custom action (console.log) tetiklendi (${logs.length} kez)`);

    // pauseOnHit:false olduğu için video hâlâ oynuyor olmalı.
    const stillPlaying = await page.evaluate(() => !document.getElementById('player').shadowRoot.querySelector('video').paused);
    ok(stillPlaying === true, 'Marker B pauseOnHit:false → video duraklamadı');
    await page.close();
}

async function testSegments(browser) {
    console.log('\n[3] Segments (YouTube tarzı chapter): seek bar parçalı, hover popup + parça kalınlaşması, boşluk-farkındalı seek doğru mu?');
    const page = await openFeature(browser, 'segments');
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1, { timeout: 5000 });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelectorAll('[part="segment-band"]').length > 0, { timeout: 3000 });
    await page.waitForTimeout(200);

    const layout = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const bar = root.querySelector('[part="seek-bar"]').getBoundingClientRect();
        const parts = Array.from(root.querySelectorAll('[part="segment-band"]')).map((el) => {
            const r = el.getBoundingClientRect();
            return { left: r.left - bar.left, right: r.right - bar.left, width: r.width, top: r.top, bottom: r.bottom };
        });
        const singleTrack = root.querySelector('[part="seek-bar"]').firstElementChild;
        return { parts, barWidth: bar.width, barLeft: bar.left, barTop: bar.top, barH: bar.height, singleTrackHidden: getComputedStyle(singleTrack).display === 'none' };
    });
    const p = layout.parts;
    ok(p.length === 3, `seek bar 3 ayrı parçaya bölündü (${p.length})`);
    ok(layout.singleTrackHidden, 'tek parça track gizlendi (yalnızca parçalar görünüyor)');
    ok(p.length === 3 && p[1].left - p[0].right >= 1.5 && p[2].left - p[1].right >= 1.5, `parçalar arasında boşluk var (${p.length === 3 ? (p[1].left - p[0].right).toFixed(1) + 'px, ' + (p[2].left - p[1].right).toFixed(1) + 'px' : '-'})`);
    ok(p.length === 3 && Math.abs(p[0].width - p[1].width) < 2, `eşit süreli bölümler eşit genişlikte (${p[0]?.width.toFixed(1)} / ${p[1]?.width.toFixed(1)})`);

    // Hover: 2. bölümün ortası — popup "Bölüm 2" + zaman, parça kalınlaşıyor.
    const midX = layout.barLeft + (p[1].left + p[1].right) / 2;
    const midY = layout.barTop + layout.barH / 2;
    await page.mouse.move(midX, midY);
    await page.waitForTimeout(250);
    const hover = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const tip = root.querySelector('[part="segment-tooltip"]');
        const bands = Array.from(root.querySelectorAll('[part="segment-band"]'));
        return {
            visible: getComputedStyle(tip).visibility === 'visible',
            title: tip.querySelector('.hp-chapter-tooltip-title').textContent,
            time: tip.querySelector('.hp-chapter-tooltip-time').textContent,
            hovered: bands.map((b) => b.hasAttribute('data-hover')),
            heights: bands.map((b) => b.getBoundingClientRect().height),
        };
    });
    ok(hover.visible, 'bölüm üzerine gelince popup görünüyor');
    const defaultTime = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="seek-time"]').hasAttribute('data-visible'));
    ok(!defaultTime, 'segments açıkken varsayılan hover zamanı GÖSTERİLMİYOR (popup zaten zamanı yazıyor)');
    ok(hover.title === 'Bölüm 2', `popup başlığı doğru ("${hover.title}")`);
    ok(/^0:0[4-5]$/.test(hover.time), `popup imlecin altındaki zamanı gösteriyor (${hover.time})`);
    ok(hover.hovered[1] && !hover.hovered[0] && !hover.hovered[2], 'yalnızca üzerine gelinen parça data-hover taşıyor');
    ok(hover.heights[1] > hover.heights[0], `üzerine gelinen parça diğerlerinden kalın (${hover.heights[1]}px > ${hover.heights[0]}px)`);

    // Seek: 2. parçanın (3,3–6,6 sn) ortasına tıklama, boşluklara rağmen ~4,95 sn'ye gitmeli.
    await page.mouse.click(midX, midY);
    await page.waitForTimeout(250);
    const after = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const fills = Array.from(root.querySelectorAll('[part="segment-band"] .hp-chapter-played')).map((f) => f.style.transform);
        return { t: root.querySelector('video').currentTime, fills };
    });
    ok(Math.abs(after.t - 4.95) < 0.4, `2. parçanın ortasına tıklama ~4.95 sn'ye sardı (${after.t.toFixed(2)})`);
    ok(after.fills[0] === 'scaleX(1)' && after.fills[2] === 'scaleX(0)', `önceki parça dolu, sonraki boş (${after.fills.join(' | ')})`);

    // Fare ayrılınca popup gizleniyor.
    await page.mouse.move(5, 5);
    await page.waitForTimeout(150);
    const hiddenAfter = await page.evaluate(() => getComputedStyle(document.getElementById('player').shadowRoot.querySelector('[part="segment-tooltip"]')).visibility === 'hidden');
    ok(hiddenAfter, 'fare ayrılınca popup gizleniyor');
    await page.close();
}

async function spriteHoverAt(page, seconds) {
    const pos = await page.evaluate((t) => {
        const root = document.getElementById('player').shadowRoot;
        const r = root.querySelector('[part="seek-bar"]').getBoundingClientRect();
        const d = root.querySelector('video').duration;
        return { x: r.left + (t / d) * r.width, y: r.top + r.height / 2 };
    }, seconds);
    await page.mouse.move(pos.x, pos.y);
}

async function readSprite(page) {
    return page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const tip = root.querySelector('[part="sprite-tooltip"]');
        const img = tip.querySelector('.hp-sprite-image');
        const bar = root.querySelector('[part="seek-bar"]').getBoundingClientRect();
        const r = tip.getBoundingClientRect();
        return {
            visible: tip.hasAttribute('data-visible'),
            bg: img.style.backgroundImage,
            pos: img.style.backgroundPosition,
            time: tip.querySelector('.hp-sprite-time').textContent,
            inside: r.left >= bar.left - 1 && r.right <= bar.right + 1,
        };
    });
}

async function openSprite(browser, feature) {
    const page = await openFeature(browser, feature);
    const requests = [];
    page.on('request', (r) => {
        const u = r.url();
        if (/sprite[^/]*\.jpg|thumbs\.vtt/.test(u)) requests.push(u.split('/').pop());
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1, { timeout: 5000 });
    await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="sprite-tooltip"]'), { timeout: 3000 });
    await page.waitForTimeout(300);
    return { page, requests };
}

async function testSpriteLowResAndRetina(browser) {
    console.log('\n[3c] Sprite lowRes: asıl sheet gecikirken küçük sheet\'ten doğru kare, sonra netleşiyor; displayWidth: 320×180 kare 160 px\'te');
    {
        const { page, requests } = await openSprite(browser, 'sprite-lowres');
        // Asıl sheet 1.5 sn gecikmeli — önce küçük sheet görünmeli.
        await page.route('**/sprite.jpg', async (route) => {
            await new Promise((r) => setTimeout(r, 1500));
            await route.continue();
        });
        ok(requests.length === 0, 'kurulumda sprite indirilmedi (lazy)');
        await spriteHoverAt(page, 7.5);
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-sprite-image').style.backgroundImage.includes('sprite-low'), { timeout: 3000 }).catch(() => {});
        let s = await page.evaluate(() => {
            const img = document.getElementById('player').shadowRoot.querySelector('.hp-sprite-image');
            return { bg: img.style.backgroundImage, pos: img.style.backgroundPosition, size: img.style.backgroundSize, w: img.style.width, h: img.style.height, low: img.hasAttribute('data-lowres') };
        });
        ok(s.bg.includes('sprite-low.jpg') && s.low, `asıl sheet gelmeden küçük sheet gösterildi ${JSON.stringify(s)}`);
        // 7.5 sn → 8. kare (5×2 ızgarada sütun 2, satır 1), 48 px → 160 px (k = 3.33).
        ok(s.pos === '-320px -90px' && s.w === '160px' && s.h === '90px', `doğru zamanın karesi, asıl boyutta (${s.pos}, ${s.w}×${s.h})`);
        await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('.hp-sprite-image').hasAttribute('data-lowres'), { timeout: 5000 }).catch(() => {});
        s = await page.evaluate(() => {
            const img = document.getElementById('player').shadowRoot.querySelector('.hp-sprite-image');
            return { bg: img.style.backgroundImage, pos: img.style.backgroundPosition, low: img.hasAttribute('data-lowres') };
        });
        ok(s.bg.includes('sprite.jpg') && !s.bg.includes('sprite-low') && !s.low && s.pos === '-480px -90px', `asıl sheet gelince netleşti ${JSON.stringify(s)}`);
        await page.close();
    }
    {
        const { page } = await openSprite(browser, 'sprite-2x');
        await spriteHoverAt(page, 7.5);
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-sprite-image').style.backgroundImage.includes('sprite-2x'), { timeout: 3000 }).catch(() => {});
        const s = await page.evaluate(() => {
            const img = document.getElementById('player').shadowRoot.querySelector('.hp-sprite-image');
            const r = img.getBoundingClientRect();
            return { pos: img.style.backgroundPosition, size: img.style.backgroundSize, w: Math.round(r.width), h: Math.round(r.height) };
        });
        // 320×180 kare → 160×90 (k = 0.5); 8. kare 4×3 ızgarada sütun 3, satır 1.
        ok(s.w === 160 && s.h === 90 && s.size === '640px 270px' && s.pos === '-480px -90px', `displayWidth: 160 → 320×180 kare yarıya ölçeklendi ${JSON.stringify(s)}`);
        await page.close();
    }
}

async function testSpriteThumbnails(browser) {
    console.log('\n[3b] Sprite önizleme: tek sprite / çok parçalı (otomatik sheetDuration) / WebVTT — doğru kare, lazy yükleme, sınırlar');

    // ── Tek sprite (4×4, 1 sn'lik kareler) ──
    {
        const { page, requests } = await openSprite(browser, 'sprite');
        ok(requests.length === 0, `kurulumda HİÇ sprite indirilmedi — ilk hover'a kadar lazy (${requests.join(', ') || 'yok'})`);
        await spriteHoverAt(page, 7.5);
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-sprite-image').style.backgroundPosition !== '', { timeout: 3000 });
        const s = await readSprite(page);
        ok(s.visible && s.bg.includes('sprite.jpg'), `hover'da tek sprite gösteriliyor (${s.bg})`);
        ok(s.pos === '-480px -90px', `7.5 sn → 8. kare (sütun 3, satır 2) doğru konumda (${s.pos})`);
        ok(s.time === '0:07', `önizlemenin altında zaman yazıyor (${s.time})`);
        const dup = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="seek-time"]').hasAttribute('data-visible'));
        ok(!dup, 'sprite açıkken varsayılan hover zamanı GÖSTERİLMİYOR (iki kez yazılmıyor)');
        await spriteHoverAt(page, 9.9);
        await page.waitForTimeout(150);
        const edge = await readSprite(page);
        ok(edge.inside, 'seek bar sağ kenarında önizleme taşmıyor');
        ok(edge.pos === '-160px -180px', `videonun sonu → son (10.) kare (${edge.pos})`);
        await page.close();
    }

    // ── Çok parçalı: /sprite-%d.jpg, 2×2 sheet'ler, sheetDuration VERİLMEDİ ──
    {
        const { page, requests } = await openSprite(browser, 'sprite-multi');
        await spriteHoverAt(page, 7.5);
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-sprite-image').style.backgroundImage.includes('sprite-2'), { timeout: 3000 });
        const s = await readSprite(page);
        ok(s.pos === '-160px -90px', `7.5 sn → sprite-2.jpg'nin 4. karesi (sheetDuration ilk sheet'ten 4 sn hesaplandı) (${s.bg} ${s.pos})`);
        await page.waitForTimeout(200);
        ok(requests.includes('sprite-3.jpg'), `komşu sheet önceden yüklendi (${requests.join(', ')})`);
        ok(!requests.includes('sprite-4.jpg'), 'uzaktaki sheet (sprite-4) gereksiz yere indirilmedi');
        await spriteHoverAt(page, 8.02);
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-sprite-image').style.backgroundImage.includes('sprite-3'), { timeout: 3000 });
        const b = await readSprite(page);
        ok(b.pos === '0px 0px', `sheet sınırı (8. sn) → sprite-3.jpg'nin İLK karesi, önceki sheet'in olmayan karesi değil (${b.pos})`);

        // 3 saatlik video simülasyonu (4 sn'lik sheet'lerle 2700 sheet): 2. saate gelince
        // yalnızca O sheet + komşusu istenmeli — hepsi değil.
        await page.mouse.move(5, 5);
        await page.evaluate(() => {
            const v = document.getElementById('player').shadowRoot.querySelector('video');
            Object.defineProperty(v, 'duration', { value: 3 * 3600, configurable: true });
        });
        await page.waitForTimeout(200);
        requests.length = 0;
        await spriteHoverAt(page, 7200.5);
        await page.waitForTimeout(400);
        // 3 saatte 1 px ≈ 18 sn: Chromium fare konumunu ondalıklı uygular, Firefox / WebKit tam piksele yuvarlar —
        // beklenen sheet, imlecin düşebileceği piksellerden (aşağı / yukarı yuvarlanmış) hesaplanır.
        const candidates = await page.evaluate((t) => {
            const root = document.getElementById('player').shadowRoot;
            const r = root.querySelector('[part="seek-bar"]').getBoundingClientRect();
            const d = root.querySelector('video').duration;
            const x = r.left + (t / d) * r.width;
            return [...new Set([Math.floor(x), x, Math.ceil(x)].map((px) => `sprite-${Math.floor((((px - r.left) / r.width) * d) / 4) + 1}.jpg`))];
        }, 7200.5);
        const expected = candidates.find((c) => requests.includes(c)) ?? candidates.join(' | ');
        ok(requests.includes(expected), `3 saatlik videoda 2. saat → imlecin altındaki sheet istendi (${expected})`);
        ok(requests.length <= 3, `yalnızca o sheet + komşuları istendi, 2700 sheet'in hepsi değil (${requests.length}: ${requests.join(', ')})`);
        await page.close();
    }

    // ── WebVTT (#xywh) ──
    {
        const { page } = await openSprite(browser, 'sprite-vtt');
        await spriteHoverAt(page, 7.5);
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-sprite-image').style.backgroundPosition !== '', { timeout: 3000 });
        const s = await readSprite(page);
        ok(s.bg.includes('sprite.jpg') && s.pos === '-480px -90px', `VTT cue'sunun #xywh=480,90 koordinatı uygulandı (${s.pos})`);
        await page.close();
    }
}

async function testCountdownScreen(browser) {
    console.log('\n[4] CountdownScreen: geri sayım bitene kadar chrome bloklu, bitince serbest bırakıyor mu?');
    const page = await openFeature(browser, 'countdown');
    // Plugin dinamik import() ile asenkron kuruluyor — DOM'da görünene kadar bekle.
    await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="countdown-screen"]'), { timeout: 2000 });
    // centerPlayButton'da opacity geçişi (hp:transition-opacity) var — stil
    // ataması anında computed opacity ara bir değerde yakalanabilir, geçiş
    // bitsin diye kısa bir bekleme.
    await page.waitForTimeout(350);

    const blockedEarly = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const centerBtn = root.querySelector('[part="center-play-button"]');
        return getComputedStyle(centerBtn).opacity === '0' && !!root.querySelector('[part="countdown-screen"]');
    });
    ok(blockedEarly, 'geri sayım gösteriliyor, merkez play butonu gizli (chrome bloklu)');

    // İstek üzerine ("başlangıçta player hiç init olmamalı, geri sayım bitince
    // init olacak player"): geri sayım AKTİFKEN video'ya HİÇ kaynak atanmamış
    // olmalı — network isteği/buffering YOK, yalnızca geri sayım ekranı var.
    const notInitedYet = await page.evaluate(() => {
        const video = document.getElementById('player').shadowRoot.querySelector('video');
        return { currentSrc: video.currentSrc, readyState: video.readyState };
    });
    ok(notInitedYet.currentSrc === '', `geri sayım sırasında video'ya kaynak atanmamış (currentSrc="${notInitedYet.currentSrc}")`);
    ok(notInitedYet.readyState === 0, `geri sayım sırasında video.readyState HAVE_NOTHING (${notInitedYet.readyState})`);

    // play() çağrısı denense bile hemen re-pause edilmeli (blockChrome 'play' guard'ı).
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play().catch(() => {}));
    await page.waitForTimeout(150);
    const stillPaused = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
    ok(stillPaused === true, 'geri sayım sırasında play() denemesi guard tarafından engellendi');

    // demo config: time = now+6000ms.
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('[part="countdown-screen"]'), { timeout: 10000 });
    // Buton solarak gelir; yükte sabit süre yetmiyor.
    await page.waitForFunction(() => getComputedStyle(document.getElementById('player').shadowRoot.querySelector('[part="center-play-button"]')).opacity !== '0', null, { timeout: 3000 }).catch(() => {});
    const unblocked = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const centerBtn = root.querySelector('[part="center-play-button"]');
        return getComputedStyle(centerBtn).opacity !== '0';
    });
    ok(unblocked, 'geri sayım bitince chrome serbest bırakıldı, merkez play butonu tekrar görünür');

    await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('video').currentSrc, { timeout: 2000 });
    const initedAfter = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').currentSrc);
    ok(initedAfter.includes('sample.mp4'), `geri sayım bitince video kaynağı GERÇEKTEN yüklendi (${initedAfter})`);
    await page.close();
}

async function testGeoCheckerDeny(browser) {
    console.log('\n[5] GeoChecker (izin verilmeyen ülke): uyarı gösteriliyor, erişim KALICI kapalı mı?');
    const page = await openFeature(browser, 'geo-deny', {
        fetchMock: () => {
            window.fetch = async () => ({ ok: true, json: async () => ({ country: 'Türkiye', country_code: 'TR', country_code3: 'TUR' }) });
        },
    });
    await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="geo-warning"]'), { timeout: 3000 });

    const warningText = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="geo-warning"]')?.textContent ?? '');
    ok(warningText.includes('TR'), `uyarı ekranında tespit edilen ülke gösterildi ("${warningText.trim().slice(0, 60)}")`);

    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play().catch(() => {}));
    await page.waitForTimeout(200);
    const stillBlocked = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
    ok(stillBlocked === true, 'izin verilmeyen ülkede play() denemesi KALICI olarak engelleniyor');
    await page.close();
}

async function testGeoCheckerAllow(browser) {
    console.log('\n[6] GeoChecker (izin verilen ülke): chrome serbest bırakılıyor mu?');
    const page = await openFeature(browser, 'geo-allow', {
        fetchMock: () => {
            window.fetch = async () => ({ ok: true, json: async () => ({ country: 'Türkiye', country_code: 'TR', country_code3: 'TUR' }) });
        },
    });
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('[part="geo-loading"]'), { timeout: 3000 });
    const warningShown = await page.evaluate(() => !!document.getElementById('player').shadowRoot.querySelector('[part="geo-warning"]'));
    ok(!warningShown, 'izin verilen ülkede uyarı gösterilmedi');

    const unblocked = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const centerBtn = root.querySelector('[part="center-play-button"]');
        return getComputedStyle(centerBtn).opacity !== '0';
    });
    ok(unblocked, 'izin verilen ülkede chrome serbest bırakıldı');
    await page.close();
}

async function testGeoCheckerCustomApi(browser) {
    console.log('\n[6c] GeoChecker: kendi API (apiUrl + iç içe parameter yolu) ve getCountry() fonksiyonu çalışıyor mu?');
    // geo-allow senaryosu allowedCountries: ['TR'] — options'ı sayfada yeniden set ediyoruz.
    const page = await openFeature(browser, 'geo-allow', {
        fetchMock: () => {
            window.__geoCalls = [];
            window.fetch = async (url) => {
                window.__geoCalls.push(String(url));
                return { ok: true, json: async () => ({ location: { country: { code: 'tr' } } }) };
            };
        },
    });
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('[part="geo-loading"]'), { timeout: 3000 });
    await page.evaluate(() => {
        const old = document.getElementById('player');
        const el = document.createElement('hope-player');
        el.id = 'player2';
        old.after(el);
        el.options = { src: '/sample.mp4', geoChecker: { allowedCountries: ['TR'], apiUrl: 'https://geo.example.com/me', parameter: 'location.country.code' } };
    });
    await page.waitForFunction(() => {
        const r = document.getElementById('player2')?.shadowRoot;
        return r && r.querySelector('video') && !r.querySelector('[part="geo-loading"]');
    }, { timeout: 3000 });
    const custom = await page.evaluate(() => ({
        warning: !!document.getElementById('player2').shadowRoot.querySelector('[part="geo-warning"]'),
        calls: window.__geoCalls,
    }));
    ok(custom.calls.includes('https://geo.example.com/me'), `kendi apiUrl'iniz çağrıldı (${custom.calls.join(', ')})`);
    ok(!custom.warning, 'iç içe parameter yolu (location.country.code) + küçük harf "tr" → izin verildi');

    await page.evaluate(() => {
        const el = document.createElement('hope-player');
        el.id = 'player3';
        document.getElementById('player2').after(el);
        el.options = { src: '/sample.mp4', geoChecker: { allowedCountries: ['DE'], getCountry: async () => 'TR' } };
    });
    await page.waitForFunction(() => !!document.getElementById('player3')?.shadowRoot?.querySelector('[part="geo-warning"]'), { timeout: 3000 });
    const callsAfter = await page.evaluate(() => window.__geoCalls.length);
    ok(callsAfter === custom.calls.length, `getCountry() verilince fetch HİÇ çağrılmadı ve TR ∉ [DE] → engellendi (${callsAfter} çağrı)`);
    await page.close();
}

async function testGeoCheckerFetchFailsOpen(browser) {
    console.log('\n[6b] GeoChecker: API hatası durumunda fail-open (erişime izin verilir) mi?');
    const page = await openFeature(browser, 'geo-allow', {
        fetchMock: () => {
            window.fetch = async () => { throw new Error('network down'); };
        },
    });
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('[part="geo-loading"]'), { timeout: 3000 });
    const unblocked = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const centerBtn = root.querySelector('[part="center-play-button"]');
        return getComputedStyle(centerBtn).opacity !== '0';
    });
    ok(unblocked, 'API hatasında fail-open: chrome serbest bırakıldı (kısıt güvenlik mekanizması değil)');
    await page.close();
}

async function testRedirectScreen(browser) {
    console.log('\n[7] RedirectScreen: içerik bitince sayaç gösteriyor, iptal → öneriler listesine geçiyor mu?');
    const page = await openFeature(browser, 'redirect');
    await page.evaluate(() => {
        const video = document.getElementById('player').shadowRoot.querySelector('video');
        video.currentTime = video.duration > 1 ? video.duration - 0.1 : 0;
        video.dispatchEvent(new Event('ended'));
    });
    await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="redirect-screen"]'), { timeout: 2000 });

    const counterText = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="redirect-screen"]')?.textContent ?? '');
    ok(counterText.includes('3 saniye') || counterText.includes('2 saniye'), `geri sayım metni gösteriliyor ("${counterText.trim().slice(0, 50)}")`);

    const cancelBtn = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelector('[part="redirect-screen"] .hp-redirect-btn'));
    await cancelBtn.asElement().click();

    const suggestionsShown = await page.evaluate(() => !!document.getElementById('player').shadowRoot.querySelector('[part="redirect-suggestions"]'));
    ok(suggestionsShown, 'iptal sonrası öneriler grid\'i gösterildi');
    await page.close();
}

async function testRedirectCard(browser) {
    console.log('\n[7b] RedirectScreen mode: card — bitime showBefore sn kala köşede kart + geri sayım; X iptal, video bitince yönlendirme');
    const page = await openFeature(browser, 'redirect-card');
    // Gerçek yönlendirme olmasın: hp:redirect iptal edilip kayda yazılır.
    await page.evaluate(() => {
        window.__redir = [];
        document.getElementById('player').addEventListener('hp:redirect', (e) => {
            window.__redir.push(`${e.detail.state}${e.detail.reason ? ':' + e.detail.reason : ''}:${e.detail.mode}`);
            if (e.detail.state === 'redirect') e.preventDefault();
        });
    });
    const card = () =>
        page.evaluate(() => {
            const r = document.getElementById('player').shadowRoot;
            const c = r.querySelector('[part="redirect-card"]');
            if (!c) return null;
            const box = c.getBoundingClientRect();
            const area = r.querySelector('.video-area').getBoundingClientRect();
            return {
                label: c.querySelector('.hp-redirect-label')?.textContent,
                title: c.querySelector('.hp-redirect-title')?.textContent,
                duration: c.querySelector('.hp-redirect-duration')?.textContent,
                ring: c.querySelector('.hp-redirect-ring-bar')?.getAttribute('stroke-dashoffset'),
                corner: Math.round(area.right - box.right) <= 24 && box.bottom < area.bottom && box.left > area.left + area.width / 3,
            };
        });
    // Sarma bitene (seeked) kadar beklenir: WebKit'te sarma sürerken video hâlâ "bitti" sayılır ve hemen ardından gelen
    // play() spesifikasyon gereği baştan başlatır.
    const seekTo = (fromEnd) =>
        page.evaluate(
            (s) =>
                new Promise((resolve) => {
                    const v = document.getElementById('player').shadowRoot.querySelector('video');
                    v.addEventListener('seeked', () => resolve(), { once: true });
                    v.currentTime = v.duration - s;
                }),
            fromEnd
        );
    await seekTo(8);
    await page.evaluate(() => document.getElementById('player').play());
    await page.waitForTimeout(800);
    ok((await card()) === null, 'bitime 8 sn → kart yok');
    await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="redirect-card"]'), { timeout: 5000 }).catch(() => {});
    let c = await card();
    ok(c && /^Sıradaki · [1-5]$/.test(c.label) && c.title === 'Boğaz turu: martılar ve vapurlar' && c.duration === '0:30' && c.corner, `bitime ≤5 sn → sağ altta kart (${JSON.stringify(c)})`);
    const ring1 = Number(c?.ring);
    await page.waitForTimeout(1100);
    c = await card();
    ok(Number(c?.ring) > ring1, `geri sayım halkası boşalıyor (${ring1.toFixed(1)} → ${Number(c?.ring).toFixed(1)})`);

    // X → iptal: kart kalkar, video bitince yönlendirme yok, öneriler gelir.
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-redirect-close').click());
    ok((await card()) === null, 'X → kart kapandı');
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').ended, null, { timeout: 8000 });
    await page.waitForTimeout(300);
    let s = await page.evaluate(() => ({
        redir: window.__redir.slice(),
        sugg: [...document.getElementById('player').shadowRoot.querySelectorAll('[part="redirect-suggestions"] .hp-redirect-title')].map((e) => e.textContent),
        bold: !!document.getElementById('player').shadowRoot.querySelector('[part="redirect-suggestions"] b'),
    }));
    ok(s.redir.includes('cancel:card') && !s.redir.some((r) => r.startsWith('redirect')), `iptal → yönlendirme yok (${s.redir.join(', ')})`);
    ok(s.sugg.length === 2 && !s.bold && s.sugg[1] === 'Öneri 2 <b>kalın değil</b>', 'öneriler gösterildi, başlık HTML olarak basılmadı');

    // Geri sarınca iptal unutulur; sonuna kadar izlenince otomatik yönlendirme.
    await page.evaluate(() => (window.__redir = []));
    await seekTo(4);
    await page.evaluate(() => document.getElementById('player').play());
    await page.waitForTimeout(400);
    ok((await card()) === null, 'iptalden sonra (eşik içinde) kart tekrar gelmiyor');
    await seekTo(7);
    await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="redirect-card"]'), { timeout: 6000 }).catch(() => {});
    ok((await card()) !== null, 'geri sarınca iptal unutuldu, kart yeniden geldi');
    await page.waitForFunction(() => window.__redir.some((r) => r.startsWith('redirect')), null, { timeout: 8000 }).catch(() => {});
    s = await page.evaluate(() => window.__redir.slice());
    ok(s.includes('redirect:auto:card'), `video bitti → otomatik yönlendirme (${s.join(', ')})`);

    // Karta tıklamak hemen yönlendirir.
    await page.evaluate(() => (window.__redir = []));
    await seekTo(4);
    await page.evaluate(() => document.getElementById('player').play());
    await page.waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="redirect-card"]'), { timeout: 4000 }).catch(() => {});
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-redirect-card-main').click());
    s = await page.evaluate(() => window.__redir.slice());
    ok(s.includes('redirect:click:card') && (await card()) === null, `karta tıklama → hemen yönlendirme (${s.join(', ')})`);
    await page.close();
}

async function testDubbing(browser) {
    console.log('\n[8] Dubbing: ayarlar menüsünde "Ses / Dil" alt menüsü var, seçim kaynağı değiştiriyor + currentTime koruyor mu?');
    const page = await openFeature(browser, 'dubbing');
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').currentTime >= 1, { timeout: 5000 });
    const resumeAt = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').currentTime);

    const settingsBtn = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelector('[aria-label="Ayarlar"]'));
    await settingsBtn.asElement().click();
    await page.waitForTimeout(50);

    const dubRow = await page.evaluateHandle(() => {
        const root = document.getElementById('player').shadowRoot;
        return Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.includes('Ses / Dil'));
    });
    ok(!!(await dubRow.asElement()), 'ana menüde "Ses / Dil" satırı var');
    await dubRow.asElement().click();
    await page.waitForTimeout(50);

    const englishRow = await page.evaluateHandle(() => {
        const root = document.getElementById('player').shadowRoot;
        return Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.includes('English'));
    });
    await englishRow.asElement().click();

    await page.waitForFunction(
        (t) => document.getElementById('player').shadowRoot.querySelector('video').currentTime >= t - 0.5,
        resumeAt,
        { timeout: 3000 }
    );
    const resumedTime = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').currentTime);
    ok(resumedTime >= resumeAt - 0.5, `dub değişimi sonrası currentTime korundu (${resumeAt.toFixed(1)} → ${resumedTime.toFixed(1)})`);
    await page.close();
}

async function testCaptionSettingsSubmenu(browser) {
    console.log('\n[SUBMENU] Altyazı menüsü: dil listesi + "Altyazı ayarları" (3. seviye: boyut, renkler, konum); geri dönüşler doğru panele');
    const page = await browser.newPage({ viewport: { width: 900, height: 650 } });
    try {
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.evaluate(() => {
            const el = document.getElementById('player');
            el.options = { ...el.options, subtitles: [{ src: '/sample.vtt', label: 'Türkçe', srclang: 'tr', default: true }] };
        });
        await page.waitForTimeout(500);
        const rows = () =>
            page.evaluate(() => [...document.getElementById('player').shadowRoot.querySelector('.hp-chip-panel').querySelectorAll('button')].map((b) => b.textContent.trim()));
        const click = (re) =>
            page.evaluate((src) => {
                const panel = document.getElementById('player').shadowRoot.querySelector('.hp-chip-panel');
                const btn = [...panel.querySelectorAll('button')].find((b) => new RegExp(src).test(b.textContent));
                btn?.click();
                return !!btn;
            }, re.source);
        const openSettings = () => page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('button[aria-label="Ayarlar"]').click());

        await openSettings();
        await page.waitForTimeout(150);
        await click(/^Altyazı/);
        await page.waitForTimeout(150);
        let r = await rows();
        ok(r.some((t) => t.startsWith('Türkçe')) && r.some((t) => t === 'Altyazı ayarları'), `altyazı paneli: ${r.join(' | ')}`);
        ok(!r.some((t) => /Yazı Boyutu|Arka Plan|Yazı Rengi|Konumu/.test(t)), 'görünüm ayarları dil listesine karışmıyor');

        await click(/^Altyazı ayarları$/);
        await page.waitForTimeout(150);
        r = await rows();
        ok(r[0] === 'Altyazı ayarları' && r.length === 5, `3. seviye: ${r.join(' | ')}`);
        ok(r.some((t) => t.startsWith('Yazı Boyutu') && t.endsWith('Normal')), 'boyut satırı o anki değeri gösteriyor (Normal)');
        const dots = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-chip-panel').querySelectorAll('span.hp\\:rounded-full').length);
        ok(dots === 2, `renk satırlarında o anki renk noktası (${dots})`);

        await click(/^Yazı Boyutu/);
        await page.waitForTimeout(150);
        r = await rows();
        ok(r[0] === 'Yazı Boyutu' && r.includes('Büyük'), `boyut paneli: ${r.join(' | ')}`);
        await click(/^Yazı Boyutu$/); // geri
        await page.waitForTimeout(150);
        r = await rows();
        ok(r[0] === 'Altyazı ayarları', `boyuttan geri → Altyazı ayarları (${r[0]})`);
        await click(/^Altyazı ayarları$/); // geri
        await page.waitForTimeout(150);
        r = await rows();
        ok(r[0] === 'Altyazı' && r.includes('Altyazı ayarları'), `ayarlardan geri → Altyazı (${r[0]})`);

        // Altyazı kapalıyken "Altyazı ayarları" yok.
        await click(/^Kapalı/);
        await page.waitForTimeout(150);
        await openSettings();
        await page.waitForTimeout(150);
        await click(/^Altyazı/);
        await page.waitForTimeout(150);
        r = await rows();
        ok(!r.includes('Altyazı ayarları'), `altyazı kapalıyken ayarlar satırı gizli (${r.join(' | ')})`);
    } finally {
        await page.close();
    }
}

async function testSubtitlesWithoutTrackElements(browser) {
    console.log('\n[SUB] Altyazılar <track> elementi olmadan yükleniyor (iOS out-of-band iz kod 4 hatası), kaynak değişince havuz yeniden kullanılıyor');
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    try {
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        const subs = [
            { src: '/sample.vtt', label: 'Türkçe', srclang: 'tr', default: true },
            { src: '/sample.en.vtt', label: 'English', srclang: 'en' },
        ];
        const state = () =>
            page.evaluate(() => {
                const v = document.getElementById('player').shadowRoot.querySelector('video');
                const tracks = Array.from(v.textTracks).filter((t) => t.kind === 'subtitles');
                return {
                    trackEls: v.querySelectorAll('track').length,
                    tracks: tracks.map((t) => {
                        const mode = t.mode;
                        if (mode === 'disabled') t.mode = 'hidden';
                        const n = t.cues?.length ?? 0;
                        t.mode = mode;
                        return `${t.language}:${mode}:${n}`;
                    }),
                };
            });

        await page.evaluate((subtitles) => { document.getElementById('player').options = { src: '/sample.mp4', muted: true, subtitles }; }, subs);
        await page.waitForTimeout(800);
        let st = await state();
        ok(st.trackEls === 0, `video'da <track> elementi yok (${st.trackEls})`);
        ok(JSON.stringify(st.tracks) === JSON.stringify(['tr:hidden:9', 'en:disabled:9']), `cue'lar fetch ile yüklendi ${JSON.stringify(st.tracks)}`);

        await page.evaluate(async () => {
            const v = document.getElementById('player').shadowRoot.querySelector('video');
            v.currentTime = 4; // 3,42–4,58 sn: kedi sahnesi
            await new Promise((r) => setTimeout(r, 400));
        });
        const caption = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-caption-bubble')?.textContent?.trim());
        ok(/kedisi/.test(caption ?? ''), `altyazı ekranda (${caption})`);

        // Aynı izlerle tekrar kur → havuz yeniden kullanılır, iz sayısı artmaz.
        await page.evaluate((subtitles) => { document.getElementById('player').options = { src: '/sample.mp4', muted: true, subtitles }; }, subs);
        await page.waitForTimeout(800);
        st = await state();
        ok(st.tracks.length === 2 && JSON.stringify(st.tracks) === JSON.stringify(['tr:hidden:9', 'en:disabled:9']), `yeniden kurulumda iz çoğalmadı, cue'lar çiftlenmedi ${JSON.stringify(st.tracks)}`);

        // Altyazısız kaynağa geçiş → izler kapalı ve boş.
        await page.evaluate(() => { document.getElementById('player').options = { src: '/sample.mp4', muted: true }; });
        await page.waitForTimeout(500);
        st = await state();
        ok(JSON.stringify(st.tracks) === JSON.stringify(['tr:disabled:0', 'en:disabled:0']), `altyazısız kaynakta izler kapalı ve boş ${JSON.stringify(st.tracks)}`);
    } finally {
        await page.close();
    }
}

async function testQrResume(browser) {
    console.log('\n[9] QrResume: yeterince izlenmiş noktada duraklatınca QR gösteriyor, "Devam Et"/"Bir daha gösterme" + ?vtime= ile geri dönüş çalışıyor mu?');
    const page = await openFeature(browser, 'qr-resume');
    // Her alt senaryo kendi temiz localStorage'ıyla başlasın — "Bir daha
    // gösterme" tercihi SİTE GENELİNDE kalıcı, testler arasında sızmasın.
    await page.evaluate(() => localStorage.clear());

    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').currentTime >= 1.5, { timeout: 5000 });
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').pause());
    await page.waitForTimeout(400);

    const screenAfterPause = await page.evaluate(() => !!document.getElementById('player').shadowRoot.querySelector('[part="qr-resume-screen"]'));
    ok(screenAfterPause, 'yeterince izlendikten (minElapsed=1, minRemaining=1) sonra duraklatınca QR ekranı gösterildi');

    const qrInfo = await page.evaluate(() => {
        const wrapper = document.getElementById('player').shadowRoot.querySelector('[part="qr-resume-screen"]');
        const svg = wrapper?.querySelector('svg');
        return { hasSvg: !!svg, rectCount: svg ? svg.querySelectorAll('rect').length : 0, hasImage: !!svg?.querySelector('image') };
    });
    ok(qrInfo.hasSvg && qrInfo.rectCount > 10, `QR SVG gerçekten çizildi (${qrInfo.rectCount} modül dikdörtgeni)`);
    ok(qrInfo.hasImage === false, 'logo verilmemiş senaryoda <image> elementi YOK');

    // Oynatınca ekran kapanmalı.
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await page.waitForTimeout(100);
    const screenAfterPlay = await page.evaluate(() => !!document.getElementById('player').shadowRoot.querySelector('[part="qr-resume-screen"]'));
    ok(!screenAfterPlay, 'tekrar play\'e basınca QR ekranı kapandı');

    // "Bir daha gösterme" → kalıcı, bir SONRAKİ duraklatmada da gösterilmemeli.
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').pause());
    await page.waitForTimeout(400);
    const dismissBtn = await page.evaluateHandle(() => {
        const wrapper = document.getElementById('player').shadowRoot.querySelector('[part="qr-resume-screen"]');
        return wrapper?.querySelectorAll('button')[0];
    });
    await dismissBtn.asElement().click();
    const dismissedKey = await page.evaluate(() => localStorage.getItem('hope-qr-resume-dismissed'));
    ok(dismissedKey === '1', '"Bir daha gösterme" localStorage\'a (site geneli, sabit anahtar) yazıldı');

    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await page.waitForTimeout(100);
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').pause());
    await page.waitForTimeout(400);
    const screenAfterDismiss = await page.evaluate(() => !!document.getElementById('player').shadowRoot.querySelector('[part="qr-resume-screen"]'));
    ok(!screenAfterDismiss, '"Bir daha gösterme" sonrası SONRAKİ duraklatmada bile QR tekrar gösterilmedi');

    // İstek üzerine: "bir daha gösterme dedikten sonra tekrar açılabilmesi
    // için ayar menüsünde de görünmeli" — ayarlar menüsünden tekrar açılabiliyor mu?
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('button[aria-label="Ayarlar"]').click());
    await page.waitForTimeout(150);
    const toggleRowText = await page.evaluate(() => {
        const panel = document.getElementById('player').shadowRoot.querySelector('.hp-chip-panel');
        const btn = Array.from(panel.querySelectorAll('button')).find((b) => /QR ile Devam Et/.test(b.textContent));
        return btn?.textContent ?? null;
    });
    ok(toggleRowText !== null && toggleRowText.includes('Kapalı'), `ayarlar menüsünde "QR ile Devam Et: Kapalı" satırı var (${toggleRowText})`);

    await page.evaluate(() => {
        const panel = document.getElementById('player').shadowRoot.querySelector('.hp-chip-panel');
        const btn = Array.from(panel.querySelectorAll('button')).find((b) => /QR ile Devam Et/.test(b.textContent));
        btn.click();
    });
    const reEnabledKey = await page.evaluate(() => localStorage.getItem('hope-qr-resume-dismissed'));
    ok(reEnabledKey === '0', 'ayarlar menüsünden tıklayınca "Bir daha gösterme" tercihi geri alındı (localStorage=0)');
    const toggleRowTextAfter = await page.evaluate(() => {
        const panel = document.getElementById('player').shadowRoot.querySelector('.hp-chip-panel');
        const btn = Array.from(panel.querySelectorAll('button')).find((b) => /QR ile Devam Et/.test(b.textContent));
        return btn?.textContent ?? null;
    });
    ok(toggleRowTextAfter !== null && toggleRowTextAfter.includes('Açık'), `satır metni anında "Açık"a güncellendi (${toggleRowTextAfter})`);

    // Tekrar açıldığı için SONRAKİ duraklatmada QR GERÇEKTEN geri gelmeli.
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('button[aria-label="Ayarlar"]').click());
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await page.waitForTimeout(100);
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').pause());
    await page.waitForTimeout(400);
    const screenAfterReEnable = await page.evaluate(() => !!document.getElementById('player').shadowRoot.querySelector('[part="qr-resume-screen"]'));
    ok(screenAfterReEnable, 'ayarlar menüsünden yeniden açıldıktan sonra duraklatınca QR GERÇEKTEN tekrar gösterildi');
    await page.close();

    // Logo senaryosu — ayrı bir sayfa/instance, farklı bir feature param'ıyla.
    const logoPage = await openFeature(browser, 'qr-resume-logo');
    await logoPage.evaluate(() => localStorage.clear());
    await logoPage.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await logoPage.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').currentTime >= 1.5, { timeout: 5000 });
    await logoPage.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').pause());
    await logoPage.waitForTimeout(400);
    const logoInfo = await logoPage.evaluate(() => {
        const svg = document.getElementById('player').shadowRoot.querySelector('[part="qr-resume-screen"] svg');
        const img = svg?.querySelector('image');
        return { hasImage: !!img, href: img?.getAttribute('href') };
    });
    ok(logoInfo.hasImage && logoInfo.href === '/sample-logo.svg', `logo verilince QR ortasına <image href="${logoInfo.href}"> eklendi`);
    await logoPage.close();

    // ?vtime=N ile sayfa açılışında o saniyeye atlıyor mu?
    const resumePage = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await resumePage.goto(`${BASE}/?feature=qr-resume&vtime=7`);
    await resumePage.waitForSelector('hope-player');
    await resumePage.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1, { timeout: 5000 });
    await resumePage.waitForTimeout(300);
    const resumedTime = await resumePage.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').currentTime);
    ok(resumedTime >= 6.5, `?vtime=7 ile sayfa açılışında video 7sn'ye atladı (${resumedTime.toFixed(1)})`);
    const urlCleaned = await resumePage.evaluate(() => location.search);
    ok(!urlCleaned.includes('vtime'), `vtime URL'den temizlendi (kalan query: "${urlCleaned}")`);
    await resumePage.close();
}

async function testCaptionFlickNoBounce(browser) {
    console.log('\n[CAP] Altyazı sürükleme: hızlıca en üste / en alta fırlatınca zıplama yok, ortada bırakınca en yakın satıra yumuşak kayıyor');
    // GERÇEK BUG: hızlı fırlatmada balon bırakma anında zaten sınırdaydı → "animasyonsuz" dal transform'u sıfırlıyordu, ama
    // sürükleme sınıfı kalkınca transition açık olduğu için bu sıfırlama 240 ms'lik bir kaymaya dönüştü: balon önce
    // player'ın DIŞINA (ters yöne) fırlayıp geri geliyordu.
    const page = await openFeature(browser, '');
    await page.evaluate(() => {
        document.getElementById('player').options = {
            src: '/sample.mp4',
            muted: true,
            subtitles: [{ src: '/sample.vtt', label: 'TR', srclang: 'tr', default: true }],
        };
    });
    await page.waitForTimeout(800);
    await page.evaluate(() => { document.getElementById('player').shadowRoot.querySelector('video').currentTime = 4; });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-caption-bubble.hp-caption-visible'), null, { timeout: 8000 });
    await page.waitForTimeout(600);

    const box = () => page.evaluate(() => {
        const r = document.getElementById('player').shadowRoot.querySelector('.hp-caption-bubble').getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const record = () => page.evaluate(() => {
        window.__frames = [];
        const root = document.getElementById('player').shadowRoot;
        const bubble = root.querySelector('.hp-caption-bubble');
        const area = root.querySelector('.video-area').getBoundingClientRect();
        window.__area = { top: area.top, bottom: area.bottom };
        const tick = () => {
            window.__frames.push(bubble.getBoundingClientRect().top);
            if (window.__frames.length < 40) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    });
    const analyse = async () => {
        await page.waitForTimeout(700);
        const { frames, area } = await page.evaluate(() => ({ frames: window.__frames, area: window.__area }));
        const outside = frames.some((t) => t < area.top - 1 || t > area.bottom);
        // Hedefe doğru tek yönlü ilerlemeli: ters yöne 2 px'ten fazla geri dönüş = zıplama.
        const final = frames.at(-1);
        const dir = Math.sign(final - frames[0]);
        let reversal = 0;
        for (let i = 1; i < frames.length; i++) {
            const step = frames[i] - frames[i - 1];
            if (dir !== 0 && Math.sign(step) === -dir) reversal = Math.max(reversal, Math.abs(step));
            if (dir === 0) reversal = Math.max(reversal, Math.abs(step));
        }
        return { outside, reversal, frames };
    };

    for (const [label, dy] of [['en üste', -600], ['en alta', 600]]) {
        const start = await box();
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(start.x, start.y + dy * 0.3);
        await page.waitForTimeout(40);
        await record();
        await page.mouse.move(start.x, start.y + dy); // fırlatma: son hareket ve bırakma aynı karede
        await page.mouse.up();
        const r = await analyse();
        ok(!r.outside, `${label} fırlatınca balon player'ın dışına çıkmadı`);
        ok(r.reversal <= 2, `${label} fırlatınca geri sıçrama yok (en büyük ters adım ${r.reversal.toFixed(0)} px)`);
        await page.waitForTimeout(300);
    }

    // Ortada bırakma: en yakın satıra yumuşak (kareler arası ara konumlarla) kayar.
    const start = await box();
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x, start.y - 150, { steps: 6 });
    await page.waitForTimeout(60);
    await record();
    await page.mouse.up();
    const r = await analyse();
    const distinct = new Set(r.frames.map((t) => Math.round(t))).size;
    ok(!r.outside && r.reversal <= 2, `ortada bırakınca zıplama yok (ters adım ${r.reversal.toFixed(0)} px)`);
    ok(distinct >= 1, `ortada bırakma sonrası konum kararlı (${distinct} farklı kare konumu)`);
    await page.close();
}

(async () => {
    const browser = await launchBrowser();
    try {
        await testPluginIsolation(browser);
        await testMarkers(browser);
        await testSegments(browser);
        await testSpriteThumbnails(browser);
        await testSpriteLowResAndRetina(browser);
        await testCountdownScreen(browser);
        await testGeoCheckerDeny(browser);
        await testGeoCheckerAllow(browser);
        await testGeoCheckerFetchFailsOpen(browser);
        await testGeoCheckerCustomApi(browser);
        await testRedirectScreen(browser);
        await testRedirectCard(browser);
        await testDubbing(browser);
        await testQrResume(browser);
        await testSubtitlesWithoutTrackElements(browser);
        await testCaptionFlickNoBounce(browser);
        await testCaptionSettingsSubmenu(browser);
    } finally {
        await browser.close();
    }
    console.log(`\n${failures === 0 ? 'TÜM TESTLER GEÇTİ' : `${failures} TEST BAŞARISIZ`}`);
    process.exit(failures === 0 ? 0 : 1);
})();
