import { fakeVideo } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlayerState, type HopePlayerState } from '../src/controllers/PlayerState';

function setup() {
    const host = document.createElement('div');
    const { v, state } = fakeVideo({ volume: 0.5, muted: true });
    const store = new PlayerState(host, v);
    const fire = (name: string, detail?: unknown) => host.dispatchEvent(new CustomEvent(name, { detail }));
    const tick = () => new Promise<void>((r) => queueMicrotask(r));
    return { host, v, video: state, store, fire, tick };
}

test('başlangıç: medya alanları videodan, diğerleri boş', () => {
    const { store } = setup();
    const s = store.get();
    assert.equal(s.paused, true);
    assert.equal(s.volume, 0.5);
    assert.equal(s.muted, true);
    assert.equal(s.src, null);
    assert.equal(s.ad, null);
    assert.ok(Object.isFrozen(s));
});

test('olaylar durumu günceller; aynı görevdeki değişimler tek bildirimde', async () => {
    const { store, fire, tick } = setup();
    const calls: [HopePlayerState, HopePlayerState][] = [];
    store.subscribe((s, prev) => calls.push([s, prev]));
    fire('hp:play');
    fire('hp:timeupdate', { currentTime: 12, duration: 60, buffered: 20 });
    fire('hp:qualitychange', { label: '720p', auto: true, height: 720, bitrate: null });
    assert.equal(calls.length, 0, 'bildirim mikro görevde');
    await tick();
    assert.equal(calls.length, 1);
    const [s, prev] = calls[0]!;
    assert.equal(prev.paused, true);
    assert.equal(s.paused, false);
    assert.equal(s.currentTime, 12);
    assert.equal(s.bufferedEnd, 20);
    assert.equal(s.quality?.label, '720p');
    assert.equal(store.get(), s);
});

test('değişmeyen değer bildirim ve yeni nesne üretmez', async () => {
    const { store, fire, tick } = setup();
    const before = store.get();
    let n = 0;
    store.subscribe(() => n++);
    fire('hp:pause');
    fire('hp:buffering', { buffering: false });
    await tick();
    assert.equal(n, 0);
    assert.equal(store.get(), before);
});

test('reklam, hata ve kaynak değişimi', async () => {
    const { store, fire } = setup();
    fire('hp:adstart', { type: 'preroll' });
    assert.deepEqual(store.get().ad, { type: 'preroll', linear: true });
    fire('hp:adend', { type: 'preroll' });
    assert.equal(store.get().ad, null);
    fire('hp:error', { message: 'x', code: 2 });
    fire('hp:chapterchange', { index: 1, title: 'B', start: 10, end: 20 });
    assert.equal(store.get().error?.code, 2);
    fire('hp:sourcechange', { src: '/b.m3u8', format: 'hls' });
    const s = store.get();
    assert.equal(s.error, null);
    assert.equal(s.chapter, null);
    assert.equal(s.src, '/b.m3u8');
    assert.equal(s.format, 'hls');
});

test('tam ekran, PiP, yayın, altyazı, canlı', () => {
    const { store, fire } = setup();
    fire('hp:fullscreen', { state: 'enter', mode: 'native' });
    fire('hp:pip', { state: 'enter', mode: 'native' });
    fire('hp:cast', { state: 'available', via: 'chromecast' });
    assert.equal(store.get().casting, false);
    fire('hp:cast', { state: 'connected', via: 'chromecast' });
    fire('hp:subtitlechange', { label: 'Türkçe', srclang: 'tr' });
    fire('hp:loadedmetadata', { duration: Number.POSITIVE_INFINITY, width: 0, height: 0, live: true });
    fire('hp:live', { atLiveEdge: true, behind: 0 });
    const s = store.get();
    assert.equal(s.fullscreen && s.pip && s.casting && s.live && s.atLiveEdge, true);
    assert.deepEqual(s.subtitle, { label: 'Türkçe', srclang: 'tr' });
    fire('hp:subtitlechange', { label: null });
    assert.equal(store.get().subtitle, null);
});

test('abonelik bırakılınca çağrılmaz; hatalı dinleyici diğerlerini durdurmaz', async () => {
    const { store, fire, tick } = setup();
    let a = 0;
    let b = 0;
    const offA = store.subscribe(() => a++);
    store.subscribe(() => {
        throw new Error('dinleyici');
    });
    store.subscribe(() => b++);
    const err = console.error;
    console.error = () => {};
    fire('hp:play');
    await tick();
    offA();
    fire('hp:pause');
    await tick();
    console.error = err;
    assert.equal(a, 1);
    assert.equal(b, 2);
});

test('hp:ready medya alanlarını videodan tazeler', () => {
    const { store, fire, video } = setup();
    video.volume = 0.2;
    video.paused = false;
    fire('hp:ready');
    assert.equal(store.get().volume, 0.2);
    assert.equal(store.get().paused, false);
});
