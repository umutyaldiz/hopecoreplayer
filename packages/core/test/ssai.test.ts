import { fakeVideo } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocaleStrings } from '../src/i18n';
import { SsaiController, type HlsLike } from '../src/plugins/ssai';
import { decodeSignal, podsFromSignal, SVTA_CLASS, SVTA_KEY, slotFromSignal } from '../src/plugins/ssai/signaling';
import { fillMacros } from '../src/plugins/ssai/Tracker';

// Gönderilen pikseller (ağ yok).
const beacons: string[] = [];
(globalThis as Record<string, unknown>).Image = class {
    referrerPolicy = '';
    set src(v: string) {
        beacons.push(v);
    }
};

const b64 = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64');
const POD = {
    type: 'pod',
    payload: [
        {
            id: 'pod-1',
            duration: 10,
            tracking: [{ type: 'podStart', urls: ['https://t.test/podstart'] }],
            slots: [
                {
                    id: 'ad-a',
                    start: 0,
                    duration: 4,
                    clickThrough: 'https://brand.test/a',
                    skipOffset: 2,
                    tracking: [
                        { type: 'impression', urls: ['https://t.test/imp?a=[CACHEBUSTING]'] },
                        { type: 'midpoint', urls: ['https://t.test/mid'] },
                        { type: 'complete', urls: ['https://t.test/complete-a'] },
                        { type: 'progress', offset: 1, urls: ['https://t.test/1s'] },
                    ],
                },
                { id: 'ad-b', start: 4, duration: 6, tracking: [{ type: 'impression', urls: ['https://t.test/imp-b'] }] },
            ],
        },
    ],
};

test('SVTA: base64 JSON pod zarfı', () => {
    const pods = podsFromSignal(decodeSignal(b64(POD)), null);
    assert.equal(pods.length, 1);
    assert.equal(pods[0]!.slots.length, 2);
    assert.equal(pods[0]!.slots[0]!.clickThrough, 'https://brand.test/a');
});

test('SVTA: tür verilmezse slot zarfı, süre slot sonundan', () => {
    const pods = podsFromSignal(decodeSignal(b64({ payload: [{ start: 0, duration: 5, tracking: [{ type: 'impression', urls: ['i'] }] }] })), null);
    assert.equal(pods[0]!.duration, 5);
    assert.equal(slotFromSignal(decodeSignal(b64({ payload: [{ start: 0, duration: 3 }] })))!.duration, 3);
});

test('SVTA: bilinmeyen özellik bayrağı zarfı reddeder', () => {
    assert.deepEqual(podsFromSignal({ type: 'pod', features: { teleport: true }, payload: POD.payload }, null), []);
    assert.deepEqual(podsFromSignal('not json', null), []);
});

test('makrolar: oynatma konumu ve bilinmeyen makro', () => {
    const u = fillMacros('https://t.test/?a=[ADPLAYHEAD]&c=[CONTENTPLAYHEAD]&e=[ERRORCODE]&x=[OTHER]', { adTime: 2.5, contentTime: 3661, errorCode: 405 });
    assert.equal(u, 'https://t.test/?a=00%3A00%3A02.500&c=01%3A01%3A01.000&e=405&x=[OTHER]');
});

function setup(options = {}) {
    beacons.length = 0;
    const host = document.createElement('div');
    const videoArea = document.createElement('div');
    host.appendChild(videoArea);
    const { v, state } = fakeVideo({ duration: 60 });
    const info: unknown[] = [];
    const events: string[] = [];
    for (const n of ['hp:adstart', 'hp:adend', 'hp:adclick', 'hp:adskip', 'hp:adprogress']) host.addEventListener(n, () => events.push(n));
    const tracking: string[] = [];
    host.addEventListener('hp:adtracking', (e) => tracking.push(`${(e as CustomEvent).detail.level}:${(e as CustomEvent).detail.event}`));
    let blocked = 0;
    const ctl = new SsaiController(
        {
            host,
            video: v,
            videoArea,
            i18n: createLocaleStrings('en'),
            blockChrome: () => blocked++,
            unblockChrome: () => blocked--,
            setAdInfo: (i) => info.push(i),
            disableSeeking: () => {},
            enableSeeking: () => {},
            log: () => {},
        },
        options
    );
    const handlers = new Map<string, (e: string, d: never) => void>();
    const hls: HlsLike & { emit(n: string, d: unknown): void; skipped: number } = {
        skipped: 0,
        on: (n, cb) => handlers.set(n, cb),
        off: (n) => handlers.delete(n),
        emit: (n, d) => handlers.get(n)?.(n, d as never),
        interstitialsManager: { skip: () => hls.skipped++ },
    };
    const Events = {
        LEVEL_LOADED: 'l',
        LEVEL_UPDATED: 'u',
        INTERSTITIAL_STARTED: 'is',
        INTERSTITIAL_ASSET_PLAYER_CREATED: 'ipc',
        INTERSTITIAL_ASSET_STARTED: 'ias',
        ASSET_LIST_LOADED: 'all',
        INTERSTITIAL_ASSET_ENDED: 'iae',
        INTERSTITIAL_ASSET_ERROR: 'ier',
        INTERSTITIAL_ENDED: 'ie',
    };
    ctl.attachHls(hls, Events);
    const seek = (t: number): void => {
        state.currentTime = t;
        v.dispatchEvent(new Event('timeupdate'));
    };
    return { ctl, hls, v, state, host, videoArea, info, events, tracking, seek, blocked: () => blocked };
}

const daterange = (attr: Record<string, unknown>, start = 20) => ({
    details: { dateRanges: { br1: { id: 'br1', class: SVTA_CLASS, startTime: start, duration: 10, isInterstitial: false, attr } } },
});

test('gömülü ara: giriş, çeyrek, offset, çıkış ve tekrar izlemede tekrar gönderilmez', () => {
    const s = setup();
    s.hls.emit('l', daterange({ [SVTA_KEY]: b64(POD) }));
    s.seek(5);
    assert.equal(s.ctl.active, false);
    s.seek(20.2);
    assert.equal(s.ctl.active, true);
    assert.equal(s.blocked(), 1);
    assert.ok(s.videoArea.querySelector('.hp-ssai-learn:not([hidden])'));
    assert.ok(beacons.some((u) => /^https:\/\/t\.test\/imp\?a=\d{8}$/.test(u)));
    assert.ok(beacons.includes('https://t.test/podstart'));
    s.seek(21.5);
    s.seek(22.2);
    assert.ok(beacons.includes('https://t.test/1s'));
    assert.ok(beacons.includes('https://t.test/mid'));
    s.seek(24.1);
    assert.ok(beacons.includes('https://t.test/complete-a'));
    assert.ok(beacons.includes('https://t.test/imp-b'));
    s.seek(30.5);
    assert.equal(s.ctl.active, false);
    assert.equal(s.blocked(), 0);
    assert.deepEqual(s.events.filter((e) => e !== 'hp:adprogress'), ['hp:adstart', 'hp:adend']);
    assert.ok(s.tracking.includes('pod:podEnd') && s.tracking.includes('pod:complete'));
    const before = beacons.length;
    s.seek(20.5);
    s.seek(30.5);
    assert.equal(beacons.length, before, 'DVR geri dönüşünde piksel tekrarlanmaz');
});

test('gömülü ara: atlama ve daha fazla bilgi', () => {
    const s = setup();
    let opened = '';
    (window as unknown as { open: (u: string) => void }).open = (u) => {
        opened = u;
    };
    s.hls.emit('l', daterange({ [SVTA_KEY]: b64(POD) }));
    s.seek(20.5);
    const skip = s.videoArea.querySelector('.hp-ssai-skip') as HTMLButtonElement;
    assert.equal(skip.hidden, false);
    assert.equal(skip.disabled, true);
    s.seek(22.1);
    assert.equal(skip.disabled, false);
    (s.videoArea.querySelector('.hp-ssai-learn') as HTMLButtonElement).click();
    assert.equal(opened, 'https://brand.test/a');
    assert.equal(s.v.paused, true);
    skip.click();
    assert.ok(s.state.currentTime >= 24);
    assert.ok(s.events.includes('hp:adclick') && s.events.includes('hp:adskip'));
    s.seek(s.state.currentTime);
    assert.ok(!beacons.includes('https://t.test/complete-a'), 'atlanan reklam tamamlandı sayılmaz');
});

test('beforeBeacon ve reklam onayı', () => {
    const s = setup({ beforeBeacon: (url: string) => (url.includes('podstart') ? false : `${url}&sig=1`) });
    s.hls.emit('l', daterange({ [SVTA_KEY]: b64(POD) }));
    s.seek(20.1);
    assert.ok(!beacons.includes('https://t.test/podstart'));
    assert.ok(beacons.some((u) => u.endsWith('&sig=1')));
    const t = setup({ tracking: false });
    t.hls.emit('l', daterange({ [SVTA_KEY]: b64(POD) }));
    t.seek(20.1);
    assert.equal(beacons.length, 0);
    assert.ok(t.tracking.includes('slot:impression'), 'olay yine yayınlanır');
});

test('mapSignal: özel DATERANGE biçimi', () => {
    const s = setup({
        mapSignal: (src: { kind: string; attributes: Record<string, unknown> }) =>
            src.attributes['X-MY-AD'] ? { duration: 5, slots: [{ id: 'm', start: 0, duration: 5, tracking: [{ type: 'impression', urls: ['https://t.test/m'] }] }] } : null,
    });
    s.hls.emit('l', { details: { dateRanges: { x: { id: 'x', class: 'com.example.ad', startTime: 10, duration: 5, isInterstitial: false, attr: { 'X-MY-AD': '1' } } } } });
    s.seek(10.1);
    assert.ok(beacons.includes('https://t.test/m'));
});

test('HLS Interstitial: asset listesi, sıra, atlama, tamamlanma', () => {
    const s = setup();
    const event = {
        identifier: 'int-1',
        dateRange: { id: 'int-1', class: 'com.apple.hls.interstitial', startTime: 0, duration: 10, isInterstitial: true, attr: { 'X-SKIP-CONTROL-OFFSET': '3' } },
        duration: 10,
        cue: { pre: true, post: false },
        assetList: [{}, {}],
        restrictions: { skip: false, jump: false },
    };
    s.hls.emit('is', { event });
    assert.equal(s.ctl.active, true);
    s.hls.emit('ipc', {
        event,
        assetListResponse: {
            ASSETS: [
                { URI: 'a.m3u8', DURATION: 4, [SVTA_KEY]: b64({ payload: [{ id: 'x1', start: 0, duration: 4, tracking: [{ type: 'impression', urls: ['https://t.test/x1'] }, { type: 'complete', urls: ['https://t.test/x1c'] }] }] }) },
                { URI: 'b.m3u8', DURATION: 6, [SVTA_KEY]: b64({ payload: [{ id: 'x2', start: 0, duration: 6, tracking: [{ type: 'impression', urls: ['https://t.test/x2'] }] }] }) },
            ],
        },
    });
    const player = { currentTime: 0, duration: 4, remaining: 4 };
    s.hls.emit('ias', { event, asset: { duration: 4, startOffset: 0 }, assetListIndex: 0, player });
    assert.ok(beacons.includes('https://t.test/x1'));
    assert.deepEqual(s.info.at(-1), { remaining: 4, position: 1, total: 2 });
    s.hls.emit('iae', { event });
    assert.ok(beacons.includes('https://t.test/x1c'));
    const p2 = { currentTime: 0, duration: 6, remaining: 6 };
    s.hls.emit('ias', { event, asset: { duration: 6, startOffset: 4 }, assetListIndex: 1, player: p2 });
    assert.ok(beacons.includes('https://t.test/x2'));
    const skip = s.videoArea.querySelector('.hp-ssai-skip') as HTMLButtonElement;
    assert.equal(skip.disabled, false, 'aranın 4. saniyesi > X-SKIP-CONTROL-OFFSET');
    skip.click();
    assert.equal(s.hls.skipped, 1);
    s.hls.emit('ie', { event });
    assert.equal(s.ctl.active, false);
    assert.ok(s.tracking.includes('pod:podEnd') && !s.tracking.includes('pod:complete'));
});

test('Interstitial: medya değişiminde iptal olan play() canplay ile sürdürülür', () => {
    const s = setup();
    const event = {
        identifier: 'p',
        dateRange: { id: 'p', class: 'com.apple.hls.interstitial', startTime: 0, duration: 4, isInterstitial: true, attr: {} },
        duration: 4,
        cue: { pre: true, post: false },
        assetList: [{}],
        restrictions: { skip: false, jump: false },
    };
    s.v.play();
    s.hls.emit('is', { event });
    // Yükleme algoritması: 'pause' olayı olmadan duraklar.
    s.state.paused = true;
    s.v.dispatchEvent(new Event('canplay'));
    assert.equal(s.v.paused, false, 'oynatma sürdü');
    s.v.pause();
    s.v.dispatchEvent(new Event('canplay'));
    assert.equal(s.v.paused, true, 'izleyici duraklattıysa dokunulmaz');
});

test('SCTE-35 araları: takipsiz reklam modu, olay sırası', async () => {
    const s = setup({ scte35Breaks: true });
    s.state.currentTime = 50;
    s.host.dispatchEvent(new CustomEvent('hp:adbreakstart', { detail: { id: '7', duration: 30, remaining: 30 } }));
    assert.equal(s.ctl.active, false, 'adstart, adbreakstart dinleyicilerinden sonra');
    await Promise.resolve();
    assert.equal(s.ctl.active, true);
    assert.equal(s.tracking.length, 0, 'SCTE-35 arasında hp:adtracking yok');
    s.seek(60);
    assert.deepEqual(s.info.at(-1), { remaining: 20, position: 1, total: 1 });
    s.host.dispatchEvent(new CustomEvent('hp:adbreakend'));
    assert.equal(s.ctl.active, false);
    assert.equal(beacons.length, 0);
});
