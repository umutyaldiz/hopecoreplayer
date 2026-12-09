// HopeCorePlayer — Faz 4 (playlist/story/sticky/in-view-autoplay/loop-section/
// gesture) Playwright doğrulama scripti. Bu plugin'lerin hiçbiri gerçek bir
// ağ SDK'sına bağımlı değil (yalnızca IntersectionObserver/pointer/scroll gibi
// gerçek tarayıcı API'leri), bu yüzden ads/prebid testlerinin aksine mock
// gerektirmiyor — gerçek DOM etkileşimleri ve gerçek scroll ile sürülüyor.
import { launchBrowser, BROWSER } from './_browser.mjs';

const BASE = `http://localhost:${process.env.HOPE_TEST_PORT ?? 5183}`;
let failures = 0;
const ok = (cond, msg) => {
    if (cond) console.log(`  OK  ${msg}`);
    else { console.log(`  FAIL ${msg}`); failures++; }
};

async function openFeature(browser, feature, { extraHtml = '' } = {}) {
    const page = await browser.newPage({ viewport: { width: 800, height: 700 } });
    const consoleErrors = [];
    page.on('pageerror', (err) => consoleErrors.push(String(err)));
    await page.goto(`${BASE}/?feature=${feature}`);
    if (extraHtml) {
        await page.evaluate((html) => {
            const spacerTop = document.createElement('div');
            spacerTop.id = 'spacer-top';
            spacerTop.style.height = '1200px';
            document.body.insertBefore(spacerTop, document.body.firstChild);
            const spacerBottom = document.createElement('div');
            spacerBottom.id = 'spacer-bottom';
            spacerBottom.style.height = '1200px';
            document.body.appendChild(spacerBottom);
        }, extraHtml);
    }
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
    console.log('\n[1] Plugin izolasyonu: her Faz 4 plugin\'i yalnızca kendi feature\'ı açıkken yeni chunk indiriyor mu?');
    const baseline = await collectChunkUrls(browser, null);
    for (const feature of ['gesture', 'loop', 'inview', 'sticky', 'playlist', 'story']) {
        const withFeature = await collectChunkUrls(browser, feature);
        const newChunks = [...withFeature].filter((u) => !baseline.has(u));
        ok(newChunks.length > 0, `?feature=${feature} → en az 1 yeni chunk (${newChunks.length})`);
    }
}

async function testGesture(browser) {
    console.log('\n[2] Gesture: basılı tutma → playbackRate değişiyor, bırakınca 1\'e dönüyor mu?');
    const page = await openFeature(browser, 'gesture');
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await page.waitForTimeout(100);

    const video = page.locator('hope-player').first();
    const box = await video.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    // holdDelayMs=50 (demo config) sonra hold başlar.
    await page.waitForTimeout(250);
    const rateDuringHold = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').playbackRate);
    await page.mouse.up();
    await page.waitForTimeout(50);
    const rateAfterRelease = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').playbackRate);

    ok(rateDuringHold === 2, `basılı tutarken playbackRate=2 (${rateDuringHold})`);
    ok(rateAfterRelease === 1, `bırakınca playbackRate 1'e döndü (${rateAfterRelease})`);
    await page.close();
}



async function testTapToTogglePlayPause(browser) {
    console.log('\n[2b] "Ekrana tıkla → oynat/duraklat" (YouTube tarzı): gesture plugin\'siz çalışıyor mu, gesture AÇIKKEN bir hold ile çakışmıyor mu?');

    // gesture plugin KURULU DEĞİLKEN de temel toggle çalışmalı — bu davranış
    // artık core'un kendisinde (HopePlayerElement), bir plugin'e bağlı değil.
    {
        const page = await openFeature(browser, 'none');
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
        await page.waitForTimeout(100);
        const box = await page.locator('hope-player').first().boundingBox();
        const click = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

        await click();
        await page.waitForTimeout(100);
        const pausedAfterClick = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
        ok(pausedAfterClick === true, `plugin'siz: oynarken videoya tıklayınca duraklatıldı (${pausedAfterClick})`);

        await click();
        await page.waitForTimeout(100);
        const playingAfterSecondClick = await page.evaluate(() => !document.getElementById('player').shadowRoot.querySelector('video').paused);
        ok(playingAfterSecondClick === true, `plugin'siz: tekrar tıklayınca (center button üzerinden) devam etti (${playingAfterSecondClick})`);
        await page.close();
    }

    // gesture plugin KURULUYKEN: kısa tık hâlâ toggle yapmalı (tek doğruluk
    // kaynağı artık core'da — GestureControls kendi toggle'ını kaldırdı), AMA
    // bir HOLD sırasında/sonrasında ASLA ek bir toggle TETİKLENMEMELİ — bu,
    // basılı tutma (sar/hızlandır) ile çakışmaması gereken asıl senaryo.
    {
        const page = await openFeature(browser, 'gesture');
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
        await page.waitForTimeout(100);
        const box = await page.locator('hope-player').first().boundingBox();
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;

        await page.mouse.click(cx, cy);
        await page.waitForTimeout(100);
        const pausedAfterShortClick = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
        ok(pausedAfterShortClick === true, `gesture AÇIKKEN: kısa tık hâlâ duraklatıyor (çifte tetiklenme/titreme yok) (${pausedAfterShortClick})`);
        await page.mouse.click(cx, cy); // resume
        await page.waitForTimeout(100);

        await page.mouse.move(cx, cy);
        await page.mouse.down();
        await page.waitForTimeout(250); // holdDelayMs=50 (demo config) aşılır
        const pausedWhileHolding = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
        ok(pausedWhileHolding === false, `gesture AÇIKKEN: basılı tutarken video DURAKLAMIYOR (${pausedWhileHolding})`);
        await page.mouse.up();
        await page.waitForTimeout(100);
        const pausedAfterHoldRelease = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
        ok(pausedAfterHoldRelease === false, `gesture AÇIKKEN: hold bırakılınca ek bir toggle tetiklenmedi, oynatma devam ediyor (${pausedAfterHoldRelease})`);
        await page.close();
    }

    // Kontrol çubuğu butonları (videoEl'in DIŞINDA, ayrı bir element) bu
    // dinleyiciyi hiç tetiklememeli — tek bir tıklama tek bir toggle yapmalı.
    {
        const page = await openFeature(browser, 'none');
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
        await page.waitForTimeout(100);
        const btn = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelector('[part="play-pause-button"]'));
        const box = await btn.asElement().boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(100);
        const paused = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
        ok(paused === true, `kontrol çubuğu play/pause butonu tek bir toggle yapıyor, videoEl'deki dinleyiciyle çakışmıyor (${paused})`);
        await page.close();
    }
}

async function testVolumePanel(browser) {
    console.log('\n[2c] VolumePanel (dikey): butondan panele hover geçişi kaybolmuyor mu (gerçek bug), scroll ile ses ayarlanıyor mu?');
    const page = await openFeature(browser, 'none');
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { ...el.options, volumeSlider: 'vertical' };
    });
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('.hp-volume')?.dataset.orientation === 'vertical');

    const btnHandle = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelector('[part="volume-button"]'));
    const sliderHandle = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelector('[part="volume-slider"]'));
    const btnBox = await btnHandle.asElement().boundingBox();
    const sliderOpacity = () =>
        page.evaluate(() => getComputedStyle(document.getElementById('player').shadowRoot.querySelector('[part="volume-slider"]')).opacity);

    // GERÇEK BUG (bulundu): eskiden butonla panel arasında 8px'lik gerçek bir
    // boşluk vardı (`mb-2`) — :hover/group-hover bu boşlukta kopuyor, panel
    // tam fareye ulaşmadan kayboluyordu. Şimdi sıfır boşluk + kısa bir JS
    // debounce var; fare butondan panele doğru YAVAŞÇA (çoklu ara adımla)
    // hareket ederken panel HİÇ kapanmamalı.
    await page.mouse.move(btnBox.x + btnBox.width / 2, btnBox.y + btnBox.height / 2);
    // Panel solarak açılır: ölçüm tam açıkken başlar (yükte 200 ms yetmiyor).
    await page.waitForFunction(() => getComputedStyle(document.getElementById('player').shadowRoot.querySelector('[part="volume-slider"]')).opacity === '1', null, { timeout: 3000 }).catch(() => {});
    const sliderBox = await sliderHandle.asElement().boundingBox();
    let everClosedDuringTransition = false;
    const seen = [await sliderOpacity()];
    for (let i = 1; i <= 10; i++) {
        const t = i / 10;
        const x = btnBox.x + btnBox.width / 2;
        const y = btnBox.y + btnBox.height / 2 - t * (btnBox.height / 2 + sliderBox.height / 2);
        await page.mouse.move(x, y, { steps: 1 });
        await page.waitForTimeout(15);
        const o = await sliderOpacity();
        seen.push(o);
        if (o !== '1') everClosedDuringTransition = true;
    }
    ok(!everClosedDuringTransition, `butondan panele hareket ederken panel hiç kapanmadı (hover-gap bug'ı yok) [${seen.join(' ')}]`);

    // Fare tamamen ayrılınca (debounce süresi sonunda) kapanmalı.
    await page.mouse.move(10, 10);
    await page.waitForTimeout(400);
    ok((await sliderOpacity()) === '0', 'fare tamamen ayrılınca (debounce sonrası) panel kapandı');

    // Scroll wheel (butonun/panelin üzerindeyken) ses seviyesini ayarlıyor mu?
    await page.evaluate(() => {
        const v = document.getElementById('player').shadowRoot.querySelector('video');
        v.volume = 0.5;
        v.muted = false;
    });
    await page.mouse.move(btnBox.x + btnBox.width / 2, btnBox.y + btnBox.height / 2);
    await page.waitForTimeout(150);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(150);
    const volAfterUp = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').volume);
    ok(volAfterUp > 0.5, `scroll yukarı → ses arttı (${volAfterUp.toFixed(2)})`);

    for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 100);
    await page.waitForTimeout(150);
    const mutedAtZero = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').muted);
    ok(mutedAtZero === true, 'scroll ile sesi tamamen kısınca otomatik mute oldu');

    await page.close();
}



async function testAutoHide(browser) {
    console.log('\n[2d] Auto-hide: fare ayrılınca kontrol çubuğunun kaybolma süresi `options.autoHideDelayMs` ile özelleştirilebiliyor mu?');

    // Özel (150ms) senaryo — istek üzerine eklendi: "bu da ayara bağlanabilir,
    // options'tan set edilebilmeli".
    const pageFast = await openFeature(browser, 'autohide-fast');
    const chromeOpacity = (page) =>
        page.evaluate(() => {
            const controlBar = document.getElementById('player').shadowRoot.querySelector('[part="control-bar"]');
            // Hedef durum (geçişin ara karesi değil): kontrol katmanı 200 ms'de solar.
            return controlBar.parentElement.style.opacity || '1';
        });

    await pageFast.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await pageFast.mouse.move(400, 300);
    await pageFast.waitForTimeout(100);
    ok((await chromeOpacity(pageFast)) === '1', 'fare player üzerindeyken kontrol çubuğu görünür');

    await pageFast.mouse.move(10, 500); // player'dan tamamen ayrıl
    await pageFast.waitForTimeout(150); // 400ms'den AZ — hâlâ görünür kalmalı
    ok((await chromeOpacity(pageFast)) === '1', '400ms dolmadan hâlâ görünür');

    await pageFast.waitForTimeout(400); // toplam ~550ms — 400ms'yi geçti, gizlenmiş olmalı
    ok((await chromeOpacity(pageFast)) === '0', 'özel 400ms süresi dolunca kontrol çubuğu gizlendi');
    await pageFast.close();

    // Varsayılan senaryo — istek üzerine 2500ms'den kısaltıldı (bkz.
    // HopePlayerElement.ts DEFAULT_AUTO_HIDE_DELAY_MS), ama hâlâ makul bir
    // süre: 150ms'de HENÜZ gizlenmemiş, ~1.3sn'de gizlenmiş olmalı.
    const pageDefault = await openFeature(browser, 'none');
    await pageDefault.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await pageDefault.mouse.move(400, 300);
    await pageDefault.waitForTimeout(100);
    await pageDefault.mouse.move(10, 500);
    await pageDefault.waitForTimeout(150);
    ok((await chromeOpacity(pageDefault)) === '1', 'varsayılan süre 150ms\'de henüz dolmadı, hâlâ görünür');
    await pageDefault.waitForTimeout(1200);
    ok((await chromeOpacity(pageDefault)) === '0', 'varsayılan süre (~1.3sn) dolunca kontrol çubuğu gizlendi');
    await pageDefault.close();
}

async function testLoopSection(browser) {
    console.log('\n[3] LoopSection: toggle → aktif + marker ekleniyor, tekrar toggle → kapanıyor mu?');
    const page = await openFeature(browser, 'loop');
    await page.evaluate(async () => {
        const video = document.getElementById('player').shadowRoot.querySelector('video');
        await video.play();
        video.currentTime = 20;
        await new Promise((r) => setTimeout(r, 150));
    });

    const loopBtn = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelector('[aria-label="Döngü"]'));
    await loopBtn.asElement().click();
    await page.waitForTimeout(50);

    const state1 = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const seekBar = root.querySelector('[part="seek-bar"]');
        return {
            btnActive: root.querySelector('[aria-label="Döngü"]').className.includes('text-accent'),
            markerCount: seekBar.querySelectorAll(':scope > div').length - 1, // track hariç
        };
    });
    ok(state1.btnActive, 'toggle sonrası buton aktif (hp:text-accent) sınıfını aldı');
    ok(state1.markerCount >= 2, `seek bar'da en az 2 marker eklendi (${state1.markerCount})`);

    await loopBtn.asElement().click();
    await page.waitForTimeout(50);
    const state2 = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        return root.querySelector('[aria-label="Döngü"]').className.includes('text-accent');
    });
    ok(!state2, 'tekrar toggle → buton pasif, döngü kapandı');
    await page.close();
}



async function testInViewAutoplay(browser) {
    console.log('\n[4] InViewAutoplay: viewport dışına çıkınca duraklatıyor, geri girince (yalnızca kendi duraklattıysa) devam ettiriyor mu?');
    const page = await openFeature(browser, 'inview', { extraHtml: true });

    // Önce viewport'a getir (IntersectionObserver inView=true kaydetsin), SONRA play.
    await page.evaluate(() => document.getElementById('player').scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(400);
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('video').paused, { timeout: 2000 });

    await page.evaluate(() => window.scrollTo(0, 0)); // player artık 1200px aşağıda → viewport dışı
    await page.waitForTimeout(600);
    const pausedWhenOut = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
    ok(pausedWhenOut === true, 'viewport dışına çıkınca otomatik duraklatıldı');

    await page.evaluate(() => document.getElementById('player').scrollIntoView({ block: 'center' }));
    // IntersectionObserver + play() yavaş CI makinesinde 600 ms'yi aşabiliyor — sabit bekleme yerine en fazla 5 sn bekle.
    const playingWhenBack = await page
        .waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('video').paused, null, { timeout: 5000 })
        .then(() => true, () => false);
    ok(playingWhenBack === true, 'viewport\'a geri girince (bu plugin duraklattığı için) devam etti');
    await page.close();
}



async function testSticky(browser) {
    console.log('\n[5] Sticky: oynatırken viewport dışına çıkınca köşeye sabitleniyor (data-sticky), geri girince kapanıyor mu?');
    const page = await openFeature(browser, 'sticky', { extraHtml: true });
    // Önce viewport'a getir (hasEverBeenInView/WhilePlaying kaydolsun), SONRA
    // user-gesture + play — aksi halde "hiç viewport'ta oynatılmadı" guard'ı
    // sticky'ye hiç izin vermez.
    await page.evaluate(() => document.getElementById('player').scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(400);
    await page.mouse.move(400, 300); // ilk gesture: "user etkileşimi" penceresi için
    await page.mouse.down();
    await page.mouse.up();
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').play());
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('video').paused, { timeout: 2000 });
    // minPlayMs:0 (demo config) → hemen sticky olabilir.
    await page.waitForTimeout(400);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(600);
    const sticky1 = await page.evaluate(() => document.getElementById('player').hasAttribute('data-sticky'));
    ok(sticky1 === true, 'viewport dışına çıkınca data-sticky eklendi');

    const logText1 = await page.evaluate(() => document.getElementById('log')?.textContent ?? '');
    ok(logText1.includes('sticky:true'), `hp:sticky(true) event'i yayıldı (log: "${logText1.slice(-60)}")`);

    // GERÇEK BUG (bulundu — "sticky-close-button görünmüyor"): kapat butonu
    // eskiden `wrapperEl`'e (host'un KENDİSİ) ekleniyordu — host'un shadow
    // root'unda hiç `<slot>` olmadığından light DOM child'ları flat tree'ye
    // hiç girmiyor, tamamen GÖRÜNMEZ oluyordu (z-index/CSS sorunu değil).
    // Şimdi `.video-area`'ya (shadow root İÇİNDE) ekleniyor — hem DOM'da
    // bulunmalı HEM DE gerçekten render edilen (sıfır olmayan) bir kutusu
    // olmalı.
    const closeBtnBox = await page.evaluate(() => {
        const btn = document.getElementById('player').shadowRoot.querySelector('[part="sticky-close-button"]');
        if (!btn) return null;
        const r = btn.getBoundingClientRect();
        return { width: r.width, height: r.height };
    });
    ok(closeBtnBox !== null, 'kapat butonu shadow root İÇİNDE (görünür ağaçta) bulundu');
    ok(!!closeBtnBox && closeBtnBox.width > 0 && closeBtnBox.height > 0, `kapat butonu GERÇEKTEN render ediliyor, sıfır boyutlu değil (${JSON.stringify(closeBtnBox)})`);

    // DİKKAT: stuck haldeyken player position:fixed — document.getElementById('player').scrollIntoView()
    // bu durumda NO-OP'tur (fixed element zaten "viewport'ta" sayılır, sayfa
    // kaymaz). Gerçek test, StickyManager'ın izlediği SENTINEL'in (player'ın
    // DOĞAL doküman-akışı konumunda duran görünmez işaretçi) tekrar viewport'a
    // girmesini sağlayacak şekilde sayfayı KENDİSİ kaydırmak — spacer-top
    // 1200px olduğundan oraya yakın bir scrollY bunu sağlar.
    await page.evaluate(() => window.scrollTo(0, 1100));
    await page.waitForTimeout(600);
    const sticky2 = await page.evaluate(() => document.getElementById('player').hasAttribute('data-sticky'));
    ok(sticky2 === false, 'sentinel viewport\'a geri girince data-sticky kaldırıldı (back_in_view)');
    await page.close();
}



async function testStickyWithAutoplayRace(browser) {
    console.log('\n[5b] GERÇEK BUG (bulundu — "ekrana giriyorum, bekliyorum, scroll ediyorum, sticky olmuyor"): `autoplay` ile StickyManager\'ın (dinamik import edilen) \'play\' dinleyicisi takılmadan video ZATEN oynamaya başlıyorsa sticky hâlâ tetikleniyor mu?');
    const page = await openFeature(browser, 'sticky-autoplay', { extraHtml: true });
    // KASITLI OLARAK video.play() ÇAĞRILMIYOR — `autoplay` attribute'u kendi
    // başına oynatıyor, StickyManager'ın plugin'i dinamik import edip 'play'
    // dinleyicisini bağlamasından ÇOK ÖNCE (gerçek bug buydu: native 'play'
    // event'i yalnızca BİR KEZ ateşlenir, geç bağlanan dinleyici onu kaçırır).
    await page.evaluate(() => document.getElementById('player').scrollIntoView({ block: 'center' }));
    await page.waitForFunction(() => !document.getElementById('player').shadowRoot.querySelector('video').paused, { timeout: 2000 });
    // Gerçek kullanıcı akışı: "2-3 saniye bekliyorum" — StickyManager'ın
    // plugin chunk'ını indirip register() çağırmasına bolca zaman tanıyor.
    await page.waitForTimeout(1000);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(600);
    const sticky1 = await page.evaluate(() => document.getElementById('player').hasAttribute('data-sticky'));
    ok(sticky1 === true, `autoplay ile ZATEN oynarken (gerçek 'play' event'i register()'dan ÖNCE ateşlenmiş olsa bile) viewport dışına çıkınca sticky tetiklendi (data-sticky=${sticky1})`);
    await page.close();
}



async function testPlaylist(browser) {
    console.log('\n[6] PlaylistRunner: next/prev/tıkla-seç + loop wraparound + hp:itemchange');
    const page = await openFeature(browser, 'playlist');
    await page.waitForFunction(() => {
        const log = document.getElementById('log')?.textContent ?? '';
        return log.includes('itemchange:playlist:0');
    }, { timeout: 2000 });

    const nextBtn = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelector('[aria-label="Sonraki"]'));
    await nextBtn.asElement().click();
    await page.waitForFunction(() => (document.getElementById('log')?.textContent ?? '').includes('itemchange:playlist:1'), null, { timeout: 10000 });

    const activeTitle1 = await page.evaluate(() => {
        const active = document.getElementById('player').shadowRoot.querySelector('li[data-active="true"]');
        return active?.textContent ?? '';
    });
    ok(activeTitle1.includes('Video 2'), `next() sonrası aktif item "Video 2" (${activeTitle1.trim().slice(0, 30)})`);

    // loop wraparound: index 1 -> 2 -> next() -> 0 (loop:true demo config)
    await nextBtn.asElement().click();
    await page.waitForFunction(() => (document.getElementById('log')?.textContent ?? '').includes('itemchange:playlist:2'), null, { timeout: 10000 });
    await nextBtn.asElement().click();
    await page.waitForFunction(() => (document.getElementById('log')?.textContent ?? '').includes('itemchange:playlist:0'), null, { timeout: 10000 });

    const logText = await page.evaluate(() => document.getElementById('log')?.textContent ?? '');
    const changeCount = (logText.match(/itemchange:playlist/g) || []).length;
    ok(changeCount === 4, `tam 4 itemchange (0 start, 1, 2, loop→0) (${changeCount})`);

    // tıkla-seç: 3. item'a tıkla
    const items = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelectorAll('[part="playlist-panel"] li'));
    const itemsArr = await items.getProperties();
    const thirdLi = itemsArr.get('2');
    await thirdLi.asElement().click();
    await page.waitForFunction(() => {
        const active = document.getElementById('player').shadowRoot.querySelector('li[data-active="true"]');
        return active?.textContent?.includes('Video 3');
    }, { timeout: 2000 });
    ok(true, 'listeden tıklayarak "Video 3" seçildi');
    await page.close();
}



async function testStory(browser) {
    console.log('\n[7] HopeStory: aşağı/yukarı nav butonları + loop wraparound + hp:itemchange');
    const page = await openFeature(browser, 'story');
    await page.waitForFunction(() => (document.getElementById('log')?.textContent ?? '').includes('itemchange:story:0'), null, { timeout: 10000 });

    const downBtn = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelector('[aria-label="Sonraki video"]'));
    await downBtn.asElement().click();
    await page.waitForFunction(() => (document.getElementById('log')?.textContent ?? '').includes('itemchange:story:1'), null, { timeout: 10000 });

    const counter1 = await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        return root.querySelector('[part="story-counter"]')?.textContent ?? '';
    });
    ok(counter1.trim() === '2 / 3', `downBtn sonrası sayaç "2 / 3" (${counter1})`);

    const upBtn = await page.evaluateHandle(() => document.getElementById('player').shadowRoot.querySelector('[aria-label="Önceki video"]'));
    await upBtn.asElement().click();
    await page.waitForFunction(() => (document.getElementById('log')?.textContent ?? '').includes('itemchange:story:0'), null, { timeout: 10000 });

    // Geçiş sürerken (önceki öğe hâlâ yüklenirken) gelen dokunuş artık kaybolmuyor, geçiş bitince uygulanıyor —
    // eskiden yok sayılıyordu (yavaş yüklemede, ör. Linux WebKit, ikinci "önceki" düşüyordu). Bekleme yok, hemen tıkla.
    // loop wraparound: index 0'dan prev() -> son item'a (loop:true demo config)
    await upBtn.asElement().click();
    const wrapped = await page
        .waitForFunction(() => (document.getElementById('log')?.textContent ?? '').includes('itemchange:story:2'), null, { timeout: 10000 })
        .then(() => true, () => false);
    ok(wrapped, 'geçiş sürerken gelen "önceki" bekletilip uygulandı; index 0\'dan prev() → loop ile son item (index 2)');
    await page.close();
}

async function testBrokenItemErrorScreen(browser) {
    console.log("\n[7b] Bozuk öğe: story'de hata ekranı sonraki öğeye geçince kalkar; playlist bozuk öğeyi kendisi atlar");
    const open = async (kind) => {
        const page = await openFeature(browser, 'none');
        await page.evaluate((kind) => {
            const item = (src, title) => ({ title, mp4: [{ src, label: 'Oto', selected: true }] });
            const items = [item('/yok-boyle-video.mp4', 'Bozuk'), item('/sample.mp4', 'Sağlam')];
            document.getElementById('player').options = { muted: true, [kind]: { items } };
        }, kind);
        return page;
    };
    const errorShown = (page) => page.evaluate(() => !!document.getElementById('player').shadowRoot.querySelector('[part="error-screen"][data-visible]'));
    const ready = (page) =>
        page.waitForFunction(() => {
            const v = document.getElementById('player').shadowRoot.querySelector('video');
            return v.currentSrc.endsWith('/sample.mp4') && v.readyState >= 2;
        }, null, { timeout: 10000 }).then(() => true, () => false);

    const story = await open('story');
    const shown = await story
        .waitForFunction(() => !!document.getElementById('player').shadowRoot.querySelector('[part="error-screen"][data-visible]'), null, { timeout: 10000 })
        .then(() => true, () => false);
    ok(shown, 'story: bozuk öğede hata ekranı açıldı');
    await story.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[aria-label="Sonraki video"]').click());
    ok(await ready(story), 'story: sonraki öğe yüklendi');
    await story.waitForTimeout(300);
    ok(!(await errorShown(story)), 'story: sonraki öğeye geçince hata ekranı kalktı');
    await story.close();

    const playlist = await open('playlist');
    ok(await ready(playlist), 'playlist: bozuk öğe atlandı, sağlam öğe yüklendi');
    await playlist.waitForTimeout(300);
    ok(!(await errorShown(playlist)), 'playlist: hata ekranı kalmadı');
    await playlist.close();
}

async function testTimeDisplayToggle(browser) {
    console.log('\n[12] Zaman göstergesi toggle: tıklandığında geçen süre (0:05 / 0:10) ile kalan süre (-0:05 / 0:10) arasında geçiş yapıyor mu?');
    const page = await openFeature(browser, 'none');
    await page.evaluate(() => {
        const video = document.getElementById('player').shadowRoot.querySelector('video');
        video.currentTime = 5;
    });
    // Sarma bitip etiket yenilenene kadar (yükte 150 ms yetmiyor).
    await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('[part="time-display"]')?.textContent?.includes('0:05'), null, { timeout: 3000 }).catch(() => {});

    const getTimeText = () =>
        page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const timeEl = root.querySelector('[part="time-display"]');
            return timeEl ? timeEl.textContent?.trim() : null;
        });

    const initialText = await getTimeText();
    ok(initialText === '0:05 / 0:10', `başlangıçta geçen süre gösteriliyor: "${initialText}"`);

    // Tıkla -> kalan süreye (-0:05 / 0:10) geçmeli
    await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const timeEl = root.querySelector('[part="time-display"]');
        timeEl.click();
    });
    await page.waitForTimeout(50);
    const remainingText = await getTimeText();
    ok(remainingText === '-0:05 / 0:10', `tıklanınca kalan süreye geçti: "${remainingText}"`);

    // Tekrar tıkla -> geçen süreye (0:05 / 0:10) dönmeli
    await page.evaluate(() => {
        const root = document.getElementById('player').shadowRoot;
        const timeEl = root.querySelector('[part="time-display"]');
        timeEl.click();
    });
    await page.waitForTimeout(50);
    const backText = await getTimeText();
    ok(backText === '0:05 / 0:10', `tekrar tıklanınca geçen süreye döndü: "${backText}"`);

    // options / showRemainingTime API testi
    await page.evaluate(() => {
        const player = document.getElementById('player');
        player.showRemainingTime = true;
    });
    await page.waitForTimeout(50);
    const apiText = await getTimeText();
    ok(apiText === '-0:05 / 0:10', `player.showRemainingTime = true ile kalan süre gösteriliyor: "${apiText}"`);

    // Tutarlılık: 5.9 sn'de de geçen (0:05) + kalan toplamı görünen süreyi (0:10) tutmalı.
    await page.evaluate(() => { document.getElementById('player').shadowRoot.querySelector('video').currentTime = 5.9; });
    await page.waitForTimeout(150);
    const at59 = await getTimeText();
    ok(at59 === '-0:05 / 0:10', `5.9 sn'de kalan "-0:05" (0:05 + 0:05 = 0:10 tutarlı): "${at59}"`);

    // Klavye: süre butonu odaktayken Space butonu çalıştırmalı (oynat/durdur DEĞİL).
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="time-display"]').focus());
    const pausedBefore = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
    await page.keyboard.press('Space');
    await page.waitForTimeout(150);
    const afterSpace = await page.evaluate(() => ({ text: document.getElementById('player').shadowRoot.querySelector('[part="time-display"]').textContent.trim(), paused: document.getElementById('player').shadowRoot.querySelector('video').paused }));
    ok(afterSpace.text === '0:05 / 0:10' && afterSpace.paused === pausedBefore, `odakta Space süre modunu değiştirdi, videoyu oynatmadı ("${afterSpace.text}", paused=${afterSpace.paused})`);

    // Kullanıcının seçimi başka bir option güncellemesiyle sıfırlanmamalı.
    await page.evaluate(() => { document.getElementById('player').options = { src: '/sample.mp4', showRemainingTime: false }; });
    await page.waitForTimeout(200);
    await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="time-display"]').click());
    await page.evaluate(() => { document.getElementById('player').options = { src: '/sample.mp4', showRemainingTime: false, muted: true }; });
    await page.waitForTimeout(200);
    const kept = await getTimeText();
    ok(kept?.startsWith('-'), `başka bir option değişince kullanıcının seçtiği kalan süre modu korundu: "${kept}"`);

    await page.close();
}



async function testSkipButtons(browser) {
    console.log('\n[13] İstek üzerine: geri/ileri sarma butonları (options ile süre, tek buton) + klavye sarma adımı (keyboardSeekStep)');
    const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
    try {
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        const setOptions = async (extra) => {
            await page.evaluate((extra) => { document.getElementById('player').options = { src: '/sample.mp4', muted: true, ...extra }; }, extra);
            await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1);
            await page.waitForTimeout(150);
        };
        const buttons = () =>
            page.evaluate(() => {
                const root = document.getElementById('player').shadowRoot;
                const info = (part) => {
                    const b = root.querySelector(`[part="${part}"]`);
                    if (!b || getComputedStyle(b).display === 'none') return null;
                    return { label: b.getAttribute('aria-label'), num: b.querySelector('.hp-skip-num').textContent, long: b.querySelector('.hp-skip-num').hasAttribute('data-long') };
                };
                return { back: info('skip-back-button'), forward: info('skip-forward-button') };
            });
        const seekTo = (t) => page.evaluate(async (t) => { const v = document.getElementById('player').shadowRoot.querySelector('video'); v.currentTime = t; await new Promise((r) => setTimeout(r, 100)); }, t);
        const click = (part) => page.evaluate(async (part) => { document.getElementById('player').shadowRoot.querySelector(`[part="${part}"]`).click(); await new Promise((r) => setTimeout(r, 100)); }, part);
        const time = () => page.evaluate(() => Math.round(document.getElementById('player').shadowRoot.querySelector('video').currentTime * 10) / 10);

        await setOptions({});
        let b = await buttons();
        ok(b.back === null && b.forward === null, 'varsayılanda sarma butonu yok');

        await setOptions({ skipButtons: true });
        b = await buttons();
        ok(b.back?.num === '10' && b.forward?.num === '10' && b.back.label === '10 saniye geri' && b.forward.label === '10 saniye ileri', `skipButtons: true → 10 sn geri/ileri ${JSON.stringify(b)}`);
        // Örnek video 10 sn — sarma miktarını 3 sn'ye indirip davranışı ölç.
        await setOptions({ skipButtons: { back: 3, forward: 3 } });
        await seekTo(2);
        await click('skip-forward-button');
        ok((await time()) === 5, `ileri: 2 → ${await time()}`);
        await click('skip-back-button');
        ok((await time()) === 2, `geri: 5 → ${await time()}`);
        await click('skip-back-button');
        ok((await time()) === 0, `başta geri sarma 0'ın altına inmiyor (${await time()})`);
        await seekTo(9);
        // Teşhis (Linux WebKit'te süre sonuna sarma 0 okunuyordu): olay sırası FAIL satırında görünsün.
        await page.evaluate(() => {
            const v = document.getElementById('player').shadowRoot.querySelector('video');
            window.__vlog = [`başla t=${v.currentTime.toFixed(2)} rs=${v.readyState} paused=${v.paused} loop=${v.loop}`];
            for (const t of ['seeking', 'seeked', 'ended', 'play', 'pause', 'emptied', 'loadstart', 'durationchange'])
                v.addEventListener(t, () => window.__vlog.push(`${t}@${v.currentTime.toFixed(2)}`));
        });
        await click('skip-forward-button');
        await page.waitForTimeout(300);
        const dur = await page.evaluate(() => Math.round(document.getElementById('player').shadowRoot.querySelector('video').duration * 10) / 10);
        const vlog = await page.evaluate(() => window.__vlog.join(' '));
        ok((await time()) === dur, `sonda ileri sarma süreyi aşmıyor (${await time()} / ${dur})${(await time()) === dur ? '' : ` — olaylar: ${vlog}`}`);

        await setOptions({ skipButtons: { back: false, forward: 30 } });
        b = await buttons();
        ok(b.back === null && b.forward?.num === '30' && b.forward.label === '30 saniye ileri', `yalnızca ileri butonu, 30 sn ${JSON.stringify(b)}`);

        await setOptions({ skipButtons: { back: 120 } });
        b = await buttons();
        ok(b.back?.num === '120' && b.back.long && b.forward?.num === '10', `3 haneli süre küçük yazılıyor, verilmeyen taraf varsayılan 10 ${JSON.stringify(b)}`);

        await setOptions({ skipButtons: false });
        b = await buttons();
        ok(b.back === null && b.forward === null, 'skipButtons: false → butonlar kalktı');

        // Klavye: varsayılan 5 sn, keyboardSeekStep ile değişir.
        const press = async (key) => {
            await page.evaluate(() => document.getElementById('player').focus());
            await page.keyboard.press(key);
            await page.waitForTimeout(100);
        };
        await seekTo(5);
        await press('ArrowRight');
        ok((await time()) === 10, `klavye varsayılan: → 5 sn ileri (5 → ${await time()})`);
        await setOptions({ keyboardSeekStep: 3 });
        await seekTo(6);
        await press('ArrowLeft');
        ok((await time()) === 3, `keyboardSeekStep: 3 → ← 3 sn geri (6 → ${await time()})`);
        await press('l');
        ok((await time()) === 6, `keyboardSeekStep: 3 → L 3 sn ileri (3 → ${await time()})`);
    } finally {
        await page.close();
    }
}

async function testSeekFeedback(browser) {
    console.log('\n[14] İstek üzerine: sarmada sağda/solda anlık bildirim, ard arda sarmalar toplanıyor');
    const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
    try {
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.evaluate(() => { document.getElementById('player').options = { src: '/sample.mp4', muted: true, skipButtons: true }; });
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('video').readyState >= 1);
        await page.evaluate(() => { document.getElementById('player').shadowRoot.querySelector('video').currentTime = 7; });
        const fb = () =>
            page.evaluate(() => {
                const root = document.getElementById('player').shadowRoot;
                const el = root.querySelector('[part="seek-feedback"]');
                const r = el.getBoundingClientRect();
                const area = root.querySelector('.video-area').getBoundingClientRect();
                return {
                    visible: el.hasAttribute('data-visible'),
                    side: el.dataset.side,
                    text: el.querySelector('.hp-seek-fb-value').textContent,
                    live: el.querySelector('[aria-live]').textContent,
                    onRight: r.left > area.left + area.width / 2,
                };
            });

        await page.evaluate(() => {
            const b = document.getElementById('player').shadowRoot.querySelector('[part="skip-forward-button"]');
            b.click();
            b.click();
            b.click();
        });
        let s = await fb();
        ok(s.visible && s.side === 'forward' && s.onRight && s.text === '+30sn' && s.live === '30 saniye ileri', `3 kez ileri → sağda "+30 sn" ${JSON.stringify(s)}`);
        await page.waitForTimeout(1000);
        s = await fb();
        ok(!s.visible, 'bir süre sarılmayınca bildirim kayboldu');

        await page.evaluate(() => document.getElementById('player').focus());
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowLeft');
        s = await fb();
        ok(s.visible && s.side === 'back' && !s.onRight && s.text === '−10sn', `klavyede 2 kez ← → solda "−10 sn" ${JSON.stringify(s)}`);
        await page.keyboard.press('ArrowRight');
        s = await fb();
        ok(s.side === 'forward' && s.text === '+5sn', `yön değişince toplam sıfırlandı ${JSON.stringify(s)}`);
    } finally {
        await page.close();
    }
}

async function testContextMenu(browser) {
    console.log('\n[15] İstek üzerine: sağ tık menüsü (varsayılan açık: ad + sürüm), options ile istatistik paneli ya da kapatma');
    const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
    try {
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        const setOptions = (extra) =>
            page.evaluate((extra) => { document.getElementById('player').options = { src: '/sample.mp4', muted: true, ...extra }; }, extra);
        const center = await page.evaluate(() => { const r = document.getElementById('player').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 3 }; });
        const menu = () =>
            page.evaluate(() => {
                const m = document.getElementById('player').shadowRoot.querySelector('[part="context-menu"]');
                return { open: m.hasAttribute('data-open'), items: Array.from(m.children).map((c) => c.textContent.trim()) };
            });
        const version = await page.evaluate(() => customElements.get('hope-player').version);

        await setOptions({});
        await page.waitForTimeout(200);
        // Sağ tıktan ÖNCE dinleyici kur; olayın tarayıcı menüsünü engelleyip engellemediğini döndürür.
        // Dinleyici tıktan önce kurulsun (beklenmeyen evaluate yavaş CI'da tıkla yarışıyordu).
        await page.evaluate(() => {
            window.__ctxPrevented = 'olay gelmedi';
            document.getElementById('player').addEventListener('contextmenu', (e) => setTimeout(() => (window.__ctxPrevented = e.defaultPrevented)), { once: true });
        });
        await page.mouse.click(center.x, center.y, { button: 'right' });
        await page.waitForFunction(() => window.__ctxPrevented !== 'olay gelmedi', null, { timeout: 5000 }).catch(() => {});
        let prevented = await page.evaluate(() => window.__ctxPrevented);
        let m = await menu();
        ok(prevented === true && m.open && JSON.stringify(m.items) === JSON.stringify([`HopeCorePlayerv${version}`]), `varsayılan: tarayıcı menüsü yerine ad + sürüm (${version}) ${JSON.stringify(m)}`);
        await page.keyboard.press('Escape');
        ok(!(await menu()).open, 'Escape menüyü kapattı');

        await setOptions({ contextMenu: { stats: true } });
        await page.waitForTimeout(200);
        await page.mouse.click(center.x, center.y, { button: 'right' });
        m = await menu();
        ok(m.items.length === 2 && m.items[1] === 'İstatistikler', `stats: true → "İstatistikler" satırı ${JSON.stringify(m.items)}`);
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelectorAll('[part="context-menu"] button')[0].click());
        await page.waitForFunction(() => document.getElementById('player').shadowRoot.querySelector('[part="stats-panel"]'), null, { timeout: 5000 });
        // Panel tarayıcının bildirdiği çözünürlüğü yazar (WebKit aynı dosya için farklı değer bildirebiliyor).
        const videoSize = await page.evaluate(() => {
            const v = document.getElementById('player').shadowRoot.querySelector('video');
            return `${v.videoWidth}×${v.videoHeight}`;
        });
        const stats = await page.evaluate(() => {
            const p = document.getElementById('player').shadowRoot.querySelector('[part="stats-panel"]');
            return Array.from(p.querySelectorAll('dt')).map((dt) => `${dt.textContent}=${dt.nextElementSibling.textContent}`);
        });
        ok((await menu()).open === false && stats.some((s) => s === 'Motor=native') && stats.some((s) => s === `Sürüm=HopeCorePlayer ${version}`) && stats.some((s) => s.startsWith(`Video / ekran=${videoSize}`)), `istatistik paneli açıldı, menü kapandı ${JSON.stringify(stats.slice(0, 3))}`);
        await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('.hp-stats-close').click());
        ok(!(await page.evaluate(() => !!document.getElementById('player').shadowRoot.querySelector('[part="stats-panel"]'))), 'kapat butonu paneli kaldırdı');

        await setOptions({ contextMenu: false });
        await page.waitForTimeout(200);
        // Gerçek sağ tık burada tarayıcı menüsünü açar; Linux CI'da bu adım takılıyordu — olay doğrudan gönderilir.
        prevented = await page.evaluate(() => {
            const el = document.getElementById('player');
            const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, button: 2 });
            el.shadowRoot.querySelector('video').dispatchEvent(e);
            return e.defaultPrevented;
        });
        ok(prevented === false && !(await menu()).open, 'contextMenu: false → tarayıcının kendi menüsü (olay engellenmedi)');
    } finally {
        await page.close();
    }
}

async function testCoreEvents(browser) {
    console.log('\n[olaylar] hp:ended / hp:ratechange / hp:error gönderiliyor (React onEnded/onRateChange/onError, Vue @ended… bunlara bağlı)');
    const page = await openFeature(browser, 'default');
    await page.evaluate(async () => {
        window.__ev = [];
        const el = document.getElementById('player');
        for (const t of ['hp:ended', 'hp:ratechange', 'hp:error']) el.addEventListener(t, (e) => window.__ev.push({ t, d: e.detail ?? null }));
        const v = el.shadowRoot.querySelector('video');
        v.playbackRate = 1.5;
        // Sona yakın sarılır ve sarmanın tuttuğu doğrulanır — WebKit sarmayı 0'a düşürebiliyor (bkz. QrResume). Bitişe
        // 2 sn: Playwright WebKit'i bitişin dibine (≤0.5 sn) sarılan videoyu oynatmıyor, takılı kalıyor.
        const target = v.duration - 2;
        for (let i = 0; i < 3 && Math.abs(v.currentTime - target) > 0.5; i++) {
            await new Promise((res) => {
                v.addEventListener('seeked', res, { once: true });
                v.currentTime = target;
            });
        }
        void el.play();
    });
    await page.waitForFunction(() => window.__ev.some((e) => e.t === 'hp:ended'), null, { timeout: 12000 }).catch(() => {});
    let ev = await page.evaluate(() => window.__ev.slice());
    ok(ev.some((e) => e.t === 'hp:ratechange' && e.d?.rate === 1.5), `hp:ratechange { rate: 1.5 } (${JSON.stringify(ev.filter((e) => e.t === 'hp:ratechange'))})`);
    ok(ev.some((e) => e.t === 'hp:ended'), 'video bitince hp:ended');
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.options = { ...el.options, sources: undefined, src: '/does-not-exist.mp4' };
    });
    await page.waitForFunction(() => window.__ev.some((e) => e.t === 'hp:error'), null, { timeout: 5000 }).catch(() => {});
    ev = await page.evaluate(() => window.__ev.filter((e) => e.t === 'hp:error'));
    ok(ev.length === 1 && ev[0].d?.code === 4 && typeof ev[0].d.message === 'string' && ev[0].d.message.length > 0, `hata ekranı açılınca tek bir hp:error { message, code } (${JSON.stringify(ev)})`);
    await page.close();
}

async function testThumbAfterScaledMount(browser) {
    console.log('\n[THUMB] Player ölçekli (transform) iken boyutlanınca seek bar noktası dolu kısmın gerisinde kalmıyor; ölçekliyken hover zamanı doğru');
    const page = await openFeature(browser, 'default');
    const geom = () =>
        page.evaluate(() => {
            const root = document.getElementById('player').shadowRoot;
            const thumb = root.querySelector('[part="seek-thumb"]').getBoundingClientRect();
            const played = root.querySelector('[part="seek-bar"] .hp\\:bg-accent').getBoundingClientRect();
            return { thumbCenter: thumb.left + thumb.width / 2, playedRight: played.right };
        });
    // 8. saniyeye sar ve tuttuğunu doğrula — WebKit erken yapılan sarmayı 0'a düşürebiliyor (bkz. QrResume).
    await page.evaluate(async () => {
        const v = document.getElementById('player').shadowRoot.querySelector('video');
        for (let i = 0; i < 3 && Math.abs(v.currentTime - 8) > 0.5; i++) {
            await new Promise((r) => {
                v.addEventListener('seeked', r, { once: true });
                v.currentTime = 8;
            });
        }
    });
    // Giriş animasyonu benzetimi: ölçekliyken genişlik değişsin (ResizeObserver ölçsün), sonra ölçek kalksın.
    await page.evaluate(() => {
        const el = document.getElementById('player');
        el.style.transformOrigin = 'top left';
        el.style.transform = 'scale(0.9)';
        el.style.width = '700px';
    });
    await page.waitForTimeout(200);
    const scaled = await geom();
    ok(Math.abs(scaled.thumbCenter - scaled.playedRight) < 1.5, `ölçekliyken nokta dolu kısmın ucunda (fark ${(scaled.thumbCenter - scaled.playedRight).toFixed(1)} px)`);

    // Ölçekliyken hover: dolu kısmın ucundaki zaman ≈ 8 sn
    await page.mouse.move(scaled.playedRight, await page.evaluate(() => {
        const r = document.getElementById('player').shadowRoot.querySelector('[part="seek-bar"]').getBoundingClientRect();
        return r.top + r.height / 2;
    }));
    await page.waitForTimeout(150);
    const hover = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="seek-time"]').textContent);
    ok(hover === '0:08' || hover === '0:07', `ölçekliyken hover zamanı doğru (${hover})`);
    await page.mouse.move(5, 5);

    await page.evaluate(() => {
        document.getElementById('player').style.transform = '';
    });
    await page.waitForTimeout(200);
    const after = await geom();
    ok(Math.abs(after.thumbCenter - after.playedRight) < 1.5, `ölçek kalkınca da nokta dolu kısmın ucunda (fark ${(after.thumbCenter - after.playedRight).toFixed(1)} px)`);
    await page.close();
}

async function testFrameStep(browser) {
    console.log('\n[FS] Kare kare ilerleme: , / . (oynarken ölçülen kare süresi, frameRate seçeneği, oynarken basınca durur, ? listesinde)');
    const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
    try {
        await page.goto(`${BASE}/`);
        await page.waitForFunction(() => document.getElementById('player')?.shadowRoot?.querySelector('video'));
        await page.evaluate(() => (document.getElementById('player').options = { src: '/sample.mp4', muted: true, accessibility: true }));
        await page.waitForTimeout(500);
        const t = () => page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').currentTime);
        const paused = () => page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('video').paused);
        await page.evaluate(async () => {
            const el = document.getElementById('player');
            await el.play();
            await new Promise((r) => setTimeout(r, 1500));
            el.focus();
        });
        // Oynarken . → durur ve bir kare ilerler.
        await page.keyboard.press('Period');
        await page.waitForTimeout(200);
        ok(await paused(), 'oynarken . → duraklatıldı');
        const t0 = await t();
        await page.keyboard.press('Period');
        await page.waitForTimeout(200);
        const t1 = await t();
        await page.keyboard.press('Comma');
        await page.waitForTimeout(200);
        const t2 = await t();
        const step = t1 - t0;
        // rVFC yoksa varsayılan 1/30.
        const measured = await page.evaluate(() => 'requestVideoFrameCallback' in HTMLVideoElement.prototype);
        const expected = measured ? 1 / 24 : 1 / 30;
        // WebKit sarmayı videonun kare sınırına yuvarlar — orada "yaklaşık bir kare" yeter.
        const tol = BROWSER === 'webkit' ? 1 / 24 : 0.004;
        ok(Math.abs(step - expected) < tol && step > 0 && Math.abs(t2 - t0) < tol, `bir kare ileri / geri (${step.toFixed(4)} sn, beklenen ${expected.toFixed(4)}, ${measured ? 'ölçülen' : 'varsayılan'})`);

        await page.evaluate(() => {
            const el = document.getElementById('player');
            el.options = { ...el.options, frameRate: 10 };
            el.focus();
        });
        await page.waitForTimeout(200);
        const t3 = await t();
        await page.keyboard.press('Period');
        await page.waitForTimeout(200);
        const t4 = await t();
        ok(Math.abs(t4 - t3 - 0.1) < tol, `frameRate: 10 → 0.1 sn (${(t4 - t3).toFixed(4)})`);

        await page.keyboard.press('Shift+Slash');
        await page.waitForTimeout(200);
        const text = await page.evaluate(() => document.getElementById('player').shadowRoot.querySelector('[part="shortcuts"]')?.textContent ?? '');
        ok(text.includes('Bir kare geri / ileri'), '? listesinde');
    } finally {
        await page.close();
    }
}

(async () => {
    const browser = await launchBrowser();
    try {
        await testFrameStep(browser);
        await testPluginIsolation(browser);
        await testGesture(browser);
        await testTapToTogglePlayPause(browser);
        await testVolumePanel(browser);
        await testAutoHide(browser);
        await testLoopSection(browser);
        await testInViewAutoplay(browser);
        await testSticky(browser);
        await testStickyWithAutoplayRace(browser);
        await testPlaylist(browser);
        await testStory(browser);
        await testBrokenItemErrorScreen(browser);
        await testTimeDisplayToggle(browser);
        await testSkipButtons(browser);
        await testSeekFeedback(browser);
        await testContextMenu(browser);
        await testThumbAfterScaledMount(browser);
        await testCoreEvents(browser);
    } finally {
        await browser.close();
    }
    console.log(`\n${failures === 0 ? 'TÜM TESTLER GEÇTİ' : `${failures} TEST BAŞARISIZ`}`);
    process.exit(failures === 0 ? 0 : 1);
})();
