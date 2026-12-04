import { fakeVideo } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SourceController, dataSaverHeight, hlsLevelPlan, limitSources, pickInitialSource, sourceHeight } from '../src/controllers/SourceController';
import { createLocaleStrings } from '../src/i18n';
import type { ControlBar } from '../src/controls/ControlBar';
import type { SourceManager } from '../src/hls/SourceManager';
import type { HopePlayerOptions, HopeSourceOption } from '../src/types';

const src = (label: string, extra: Partial<HopeSourceOption> = {}): HopeSourceOption => ({ src: `${label}.mp4`, label, ...extra });

test('sourceHeight / limitSources / dataSaverHeight', () => {
    assert.equal(sourceHeight(src('1080p')), 1080);
    assert.equal(sourceHeight(src('HD', { height: 720 })), 720);
    assert.equal(sourceHeight(src('Yüksek')), null);
    const list = [src('1080p'), src('720p'), src('360p')];
    assert.deepEqual(limitSources(list, 720).map((s) => s.label), ['720p', '360p']);
    assert.deepEqual(limitSources(list, 200).map((s) => s.label), ['360p']);
    assert.equal(limitSources(list, undefined), list);
    assert.equal(dataSaverHeight(true, { saveData: true }), 480);
    assert.equal(dataSaverHeight(360, { effectiveType: '3g' }), 360);
    assert.equal(dataSaverHeight(true, { effectiveType: '4g' }), null);
    assert.equal(dataSaverHeight(undefined, { saveData: true }), null);
});

test('pickInitialSource: selected, kilit ve veri tasarrufu', () => {
    const list = [src('1080p'), src('720p', { selected: true }), src('360p')];
    const none = (): boolean => false;
    assert.equal(pickInitialSource(list, none, null)?.label, '720p');
    // Seçili kilitli → serbestlerin en yükseği.
    const over480 = (s: HopeSourceOption): boolean => (sourceHeight(s) ?? 0) > 480;
    assert.equal(pickInitialSource(list, over480, null)?.label, '360p');
    // Tasarruf: sınırın altındaki en yüksek.
    assert.equal(pickInitialSource(list, none, 800)?.label, '720p');
    assert.equal(pickInitialSource([src('1080p'), src('720p')], none, 300)?.label, '1080p');
});

test('hlsLevelPlan: max, kilit ve tasarruf üst sınırı', () => {
    const levels = [0, 1, 2, 3].map((index) => ({ index, height: [360, 720, 1080, 2160][index]!, bitrate: 0 }));
    const free = (): boolean => false;
    assert.deepEqual(hlsLevelPlan(levels, { saver: null, locked: free, gated: false }), { allowed: levels, maxLevel: -1 });
    const capped = hlsLevelPlan(levels, { max: 1080, saver: null, locked: free, gated: false });
    assert.deepEqual(capped.allowed.map((l) => l.height), [360, 720, 1080]);
    assert.equal(capped.maxLevel, 2);
    assert.equal(hlsLevelPlan(levels, { saver: null, locked: (l) => l.height > 720, gated: true }).maxLevel, 1);
    assert.equal(hlsLevelPlan(levels, { saver: 480, locked: free, gated: false }).maxLevel, 0);
});

function setup(sources: HopeSourceOption[], canPlay: (mime: string) => string = () => 'maybe') {
    const { v } = fakeVideo();
    Object.defineProperty(v, 'canPlayType', { configurable: true, value: canPlay });
    const host = document.createElement('div');
    const events: unknown[] = [];
    host.addEventListener('hp:sourcefallback', (e) => events.push((e as CustomEvent).detail));
    const loads: string[] = [];
    let current: string | null = null;
    const manager = {
        get currentSrc() {
            return current;
        },
        isLoaded: (s: string) => s === current,
        load: async (s: string) => {
            loads.push(s);
            current = s;
        },
        reload: async () => {},
        setLevel: () => {},
        setMaxLevel: () => {},
    } as unknown as SourceManager;
    const menu: { labels: string[]; active: string } = { labels: [], active: '' };
    const bar = { setQualities: (opts: { label: string }[], active: string) => ((menu.labels = opts.map((o) => o.label)), (menu.active = active)) } as unknown as ControlBar;
    const opts: HopePlayerOptions = { sources };
    const c = new SourceController({
        host,
        video: v,
        sources: manager,
        i18n: createLocaleStrings('tr'),
        controlBar: () => bar,
        options: () => opts,
        gate: () => null,
        log: () => {},
        dismissError: () => {},
        onQualitiesChanged: () => {},
    });
    return { c, v, loads, menu, events, opts };
}

test('başlangıç: oynatılamayan biçim atlanır, kalite menüsü kurulur', async () => {
    const t = setup([src('1080p', { src: 'a.webm' }), src('720p'), src('360p')], (mime) => (mime.includes('webm') ? '' : 'maybe'));
    await t.c.start(t.opts.sources!, { ...t.opts, sourcePriority: ['webm', 'mp4'] });
    assert.deepEqual(t.loads, ['720p.mp4']);
    assert.deepEqual(t.menu.labels, ['720p', '360p']);
    assert.equal(t.c.format, 'mp4');
    assert.deepEqual(t.events, [{ from: 'webm', to: 'mp4', code: 4, skipped: true }]);
});

test('ölümcül hatada sıradaki gruba geçilir; ikinci hata olayı ekran açmaz', async () => {
    const t = setup([{ src: 'a.m3u8', label: 'Otomatik' }, src('720p')]);
    await t.c.start(t.opts.sources!, { ...t.opts, sourcePriority: ['hls', 'mp4'] });
    assert.deepEqual(t.loads, ['a.m3u8']);
    t.c.streamErrorCode = 2;
    assert.equal(t.c.tryNext(), true);
    assert.equal(t.c.tryNext(), true);
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(t.loads, ['a.m3u8', '720p.mp4']);
    assert.deepEqual(t.events, [{ from: 'hls', to: 'mp4', code: 2 }]);
    // Son grupta: sıradaki yok, hata ekranı açılır.
    t.c.streamErrorCode = 3;
    assert.equal(t.c.tryNext(), false);
    assert.equal(t.c.contentKey(), 'a.m3u8|720p.mp4');
});

test('aynı kaynak yüklüyse seçenekler yeniden uygulanınca tekrar yüklenmez', async () => {
    const t = setup([src('1080p'), src('720p', { selected: true })]);
    await t.c.start(t.opts.sources!, t.opts);
    await t.c.start(t.opts.sources!, t.opts);
    assert.deepEqual(t.loads, ['720p.mp4']);
    assert.equal(t.menu.active, '720p');
});
