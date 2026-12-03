import { fakeVideo, sleep } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/state/store';
import { autoHideDelay, blockMode, createPlayerStore, keepChromeVisible } from '../src/state/playerState';
import { ChromeController } from '../src/controllers/ChromeController';

test('store: yalnızca değişen seçimde haber verir, abort aboneliği bitirir', () => {
    const s = createStore({ a: 1, b: 'x' });
    const seen: string[] = [];
    const ac = new AbortController();
    s.select((x) => x.a, (v, prev) => seen.push(`${prev}->${v}`), ac.signal);
    s.set({ b: 'y' });
    s.set({ a: 1 });
    s.set({ a: 2 });
    ac.abort();
    s.set({ a: 3 });
    assert.deepEqual(seen, ['1->2']);
    assert.equal(s.get().a, 3);
});

test('keepChromeVisible: her koşul kontrolleri açık tutar', () => {
    const base = createPlayerStore().get();
    const facts = { paused: false, audioMode: false, settingsOpen: false };
    assert.equal(keepChromeVisible(base, facts), false);
    assert.equal(keepChromeVisible(base, { ...facts, paused: true }), true);
    assert.equal(keepChromeVisible(base, { ...facts, audioMode: true }), true);
    assert.equal(keepChromeVisible(base, { ...facts, settingsOpen: true }), true);
    assert.equal(keepChromeVisible({ ...base, loading: true }, facts), true);
    assert.equal(keepChromeVisible({ ...base, pointerOverControls: true }, facts), true);
    assert.equal(keepChromeVisible({ ...base, chromeHolds: 1 }, facts), true);
});

test('autoHideDelay ve blockMode', () => {
    assert.equal(autoHideDelay('mouse', 2000), 2000);
    assert.equal(autoHideDelay('touch', 2000), 3000);
    assert.equal(autoHideDelay('touch', 5000), 5000);
    assert.equal(blockMode([]), null);
    assert.equal(blockMode(['reduced']), 'reduced');
    assert.equal(blockMode(['reduced', 'hidden']), 'hidden');
});

function setup(delay = 20) {
    const host = document.createElement('div');
    const chromeEl = document.createElement('div');
    const videoArea = document.createElement('div');
    const centerPlayButton = document.createElement('button');
    const { v } = fakeVideo({ paused: false });
    const store = createPlayerStore();
    const events: boolean[] = [];
    host.addEventListener('hp:controls', (e) => events.push((e as CustomEvent<{ visible: boolean }>).detail.visible));
    const state = { audio: false, settings: false, mini: null as boolean | null, adMode: false };
    const chrome = new ChromeController({
        host,
        chromeEl,
        videoArea,
        video: v,
        centerPlayButton,
        store,
        audioMode: () => state.audio,
        settingsOpen: () => state.settings,
        pointerType: () => 'mouse',
        autoHideDelayMs: () => delay,
        cursorHideDelayMs: () => null,
        onVisibleChange: () => {},
        setMiniProgress: (x) => (state.mini = x),
        setAdMode: (r) => (state.adMode = r),
        onAdPhase: () => {},
    });
    return { chrome, chromeEl, videoArea, centerPlayButton, v, store, events, state };
}

test('oynarken gecikmeyle gizlenir; olay ve öznitelik bir kez', async () => {
    const t = setup();
    t.chrome.scheduleAutoHide();
    assert.equal(t.chrome.visible, true);
    await sleep(40);
    assert.equal(t.chrome.visible, false);
    assert.equal(t.chromeEl.style.opacity, '0');
    assert.equal(t.videoArea.hasAttribute('data-chrome-hidden'), true);
    assert.equal(t.state.mini, true);
    t.chrome.scheduleAutoHide();
    assert.deepEqual(t.events, [false, true]);
    t.chrome.stop();
});

test('açık panel ve ayarlar menüsü gizlemeyi engeller', async () => {
    const t = setup();
    t.chrome.hold('notes', true);
    t.chrome.scheduleAutoHide();
    await sleep(40);
    assert.equal(t.chrome.visible, true);
    t.chrome.hold('notes', false);
    t.state.settings = true;
    await sleep(40);
    assert.equal(t.chrome.visible, true);
    t.chrome.stop();
});

test('engelleme: hidden baskın, reklam azaltılmış; kalkınca duruma göre açılır', () => {
    const t = setup();
    t.chrome.block('ads', 'reduced');
    assert.equal(t.chrome.adBlocking, true);
    assert.equal(t.state.adMode, true);
    assert.equal(t.chrome.visible, true);
    t.chrome.block('geo', 'hidden');
    assert.equal(t.chrome.fullyHidden, true);
    assert.equal(t.chrome.visible, false);
    assert.equal(t.chromeEl.style.pointerEvents, 'none');
    t.chrome.unblock('geo');
    assert.equal(t.chrome.fullyHidden, false);
    assert.equal(t.chrome.visible, true);
    t.chrome.unblock('ads');
    assert.equal(t.chrome.blocked, false);
    assert.equal(t.state.adMode, false);
    assert.equal(t.store.get().chromeBlock, null);
    t.chrome.stop();
});

test('dokunuş: açık ve oynuyorsa gizler, değilse gösterir', () => {
    const t = setup();
    t.chrome.toggleFromTap();
    assert.equal(t.chrome.visible, false);
    t.chrome.toggleFromTap();
    assert.equal(t.chrome.visible, true);
    t.chrome.stop();
});
