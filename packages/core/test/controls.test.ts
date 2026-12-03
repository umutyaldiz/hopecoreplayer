import { fakeVideo, sleep } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SeekBar } from '../src/controls/SeekBar';
import { SourceManager, type SourceManagerCallbacks } from '../src/hls/SourceManager';
import { tr } from '../src/i18n/locales/tr';
import type { HopeLocaleStrings } from '../src/i18n/types';

const labels = { ...tr } as HopeLocaleStrings;

test('seek bar: slider değerleri ve okunur süre', () => {
    const { v, state } = fakeVideo({ duration: 600, currentTime: 65 });
    const bar = new SeekBar(v, labels);
    document.body.appendChild(bar.el);
    v.dispatchEvent(new Event('timeupdate'));
    assert.equal(bar.el.getAttribute('role'), 'slider');
    assert.equal(bar.el.getAttribute('aria-valuemax'), '600');
    assert.equal(bar.el.getAttribute('aria-valuenow'), '65');
    assert.match(bar.el.getAttribute('aria-valuetext')!, /1 dakika.*5 saniye \/ 10 dakika/);
    state.currentTime = 0;
    v.dispatchEvent(new Event('timeupdate'));
    assert.match(bar.el.getAttribute('aria-valuetext')!, /^0 saniye \/ /);
    bar.destroy();
});

test('seek bar: süre yokken pasif, canlıda CANLI okunur', () => {
    const { v, state } = fakeVideo({ duration: NaN });
    const bar = new SeekBar(v, labels);
    v.dispatchEvent(new Event('timeupdate'));
    assert.ok(bar.el.hasAttribute('data-no-duration'));
    state.duration = Infinity;
    state.currentTime = 159;
    Object.defineProperty(v, 'seekable', { configurable: true, value: { length: 1, start: () => 100, end: () => 160 } });
    v.dispatchEvent(new Event('timeupdate'));
    assert.ok(!bar.el.hasAttribute('data-no-duration') && bar.el.hasAttribute('data-live'));
    assert.equal(bar.el.getAttribute('aria-valuetext'), 'CANLI');
    bar.destroy();
});

test('seek bar: destroy sonrası video olayları dinlenmez', () => {
    const { v, state } = fakeVideo({ duration: 100, currentTime: 10 });
    const bar = new SeekBar(v, labels);
    v.dispatchEvent(new Event('timeupdate'));
    bar.destroy();
    state.currentTime = 50;
    v.dispatchEvent(new Event('timeupdate'));
    assert.equal(bar.el.getAttribute('aria-valuenow'), '10');
});

function manager() {
    const v = document.createElement('video');
    const seen: string[] = [];
    const cb: SourceManagerCallbacks = {
        onLevelsChanged: (l) => seen.push(`levels:${l.length}`),
        onAudioTracksChanged: (t) => seen.push(`audio:${t.length}`),
        onTextTracksFound: (t) => seen.push(`text:${t.length}`),
        onCues: () => {},
        onFatalError: (k) => seen.push(`fatal:${k}`),
        onSourceLoad: (_src, format) => seen.push(`load:${format}`),
    };
    return { v, seen, sm: new SourceManager(v, cb) };
}

test('kaynak yöneticisi: MP4 doğrudan videoya, listeler sıfırlanır', async () => {
    const { v, seen, sm } = manager();
    await sm.load('https://cdn.test/a.mp4');
    assert.ok(v.src.endsWith('/a.mp4'));
    assert.equal(sm.engine.engine, 'native');
    assert.deepEqual(seen, ['load:native', 'levels:0', 'audio:0', 'text:0']);
    sm.destroy();
});

test('kaynak yöneticisi: YouTube → gömülü sürücü, sonraki kaynakta kalkar', async () => {
    (window as unknown as { YT: unknown }).YT = {
        Player: class {
            constructor(_el: unknown, o: { events: { onReady: (e: unknown) => void } }) {
                setTimeout(() => o.events.onReady({}), 0);
            }
            getDuration() {
                return 30;
            }
            setVolume() {}
            mute() {}
            unMute() {}
            seekTo() {}
            destroy() {}
        },
    };
    const wrap = document.createElement('div');
    const { v, sm } = manager();
    wrap.appendChild(v);
    await sm.load('https://youtu.be/dQw4w9WgXcQ');
    await sleep(10);
    assert.equal(sm.engine.engine, 'youtube');
    assert.equal(v.duration, 30);
    assert.ok(wrap.querySelector('.hp-embed'));
    await sm.load('https://cdn.test/b.mp4');
    assert.ok(!wrap.querySelector('.hp-embed'), 'iframe kalktı');
    assert.ok(!Object.getOwnPropertyNames(v).includes('duration'), 'video eski haline döndü');
    assert.equal(sm.engine.engine, 'native');
    sm.destroy();
});
