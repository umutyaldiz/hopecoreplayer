import { fakeVideo } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CaptionsController, streamTrackLabel, uniqueLabel } from '../src/controllers/CaptionsController';
import { createLocaleStrings } from '../src/i18n';
import type { ControlBar } from '../src/controls/ControlBar';
import type { CaptionRenderer } from '../src/subtitles/CaptionRenderer';

test('streamTrackLabel: teknik adlar dil adına çevrilir, gerçek adlar korunur', () => {
    assert.equal(streamTrackLabel('stream_5', 'en', 'tr'), 'İngilizce');
    assert.equal(streamTrackLabel('en', 'en', 'en'), 'English');
    assert.equal(streamTrackLabel('', 'de', 'en'), 'German');
    assert.equal(streamTrackLabel('Director commentary', 'en', 'en'), 'Director commentary');
    assert.equal(streamTrackLabel('und', 'und', 'en'), 'und');
});

test('uniqueLabel: aynı ad ek alır', () => {
    const taken = new Set<string>(['English']);
    assert.equal(uniqueLabel('English', 'CC', taken), 'English (CC)');
    assert.equal(uniqueLabel('Türkçe', 'tr', taken), 'Türkçe');
    assert.ok(taken.has('English (CC)') && taken.has('Türkçe'));
});

/** addTextTrack'li sahte video + kayıt tutan sahte kontrol çubuğu / renderer. */
function setup() {
    const { v } = fakeVideo();
    const added: TextTrack[] = [];
    Object.defineProperty(v, 'addTextTrack', {
        configurable: true,
        value: (kind: string, label: string, language: string) => {
            const cues: TextTrackCue[] = [];
            const t = { kind, label, language, mode: 'disabled', cues, addCue: (c: TextTrackCue) => cues.push(c), removeCue: () => {} } as unknown as TextTrack;
            added.push(t);
            return t;
        },
    });
    const host = document.createElement('div');
    const events: (string | null)[] = [];
    host.addEventListener('hp:subtitlechange', (e) => events.push((e as CustomEvent<{ label: string | null }>).detail.label));
    const ui = { menu: [] as string[], active: '', state: [false, false] as [boolean, boolean], appearance: false, rendered: null as TextTrack | null, stream: null as string | null };
    const bar = {
        setCaptions: (opts: { label: string }[], active: string) => ((ui.menu = opts.map((o) => o.label)), (ui.active = active)),
        setCaptionsState: (a: boolean, on: boolean) => (ui.state = [a, on]),
        settingsMenu: { setActiveCaption: (l: string) => (ui.active = l), setCaptionAppearance: (x: unknown) => (ui.appearance = x !== null) },
    } as unknown as ControlBar;
    const renderer = { setActiveTrack: (t: TextTrack | null) => (ui.rendered = t) } as unknown as CaptionRenderer;
    const c = new CaptionsController({
        host,
        video: v,
        i18n: createLocaleStrings('tr'),
        locale: () => 'tr',
        controlBar: () => bar,
        renderer: () => renderer,
        selectStreamTrack: (id) => (ui.stream = id),
        isDash: () => false,
        onTracksChanged: () => {},
    });
    return { c, v, ui, events, added };
}

test('yayın izleri: menü, seçim, CC butonu son seçileni hatırlar, olay yalnızca değişince', () => {
    const t = setup();
    t.c.onStreamTextTracks([
        { id: 'sub:0', label: 'English', lang: 'en', kind: 'subtitles' },
        { id: 'cc:0', label: 'English', lang: 'en', kind: 'captions' },
        { id: 'sub:1', label: 'stream_2', lang: 'de', kind: 'subtitles' },
    ]);
    assert.deepEqual(t.ui.menu, ['Kapalı', 'English', 'English (CC)', 'Almanca']);
    assert.deepEqual(t.ui.state, [true, false]);
    assert.equal(t.c.set('de'), true);
    assert.equal(t.c.activeLabel, 'Almanca');
    assert.equal(t.ui.stream, 'sub:1');
    assert.equal(t.ui.appearance, true);
    assert.equal(t.c.toggle(), true);
    assert.equal(t.c.activeLabel, null);
    assert.equal(t.c.toggle(), true);
    assert.equal(t.c.activeLabel, 'Almanca');
    assert.equal(t.c.set('yok'), false);
    assert.deepEqual(t.events, ['Almanca', null, 'Almanca']);
    assert.deepEqual(
        t.c.info().map((x) => [x.label, x.active]),
        [
            ['English', false],
            ['English (CC)', false],
            ['Almanca', true],
        ]
    );
});

test('yayın izleri gidince seçim kapanır; tekrar gelen cue eklenmez', () => {
    const t = setup();
    t.c.onStreamTextTracks([{ id: 'sub:0', label: 'English', lang: 'en', kind: 'subtitles' }]);
    const cue = { startTime: 1, endTime: 2, text: 'hi' } as VTTCue;
    t.c.onStreamCues('sub:0', [cue, { ...cue } as VTTCue]);
    assert.equal((t.added[0]!.cues as unknown as unknown[]).length, 1);
    t.c.set('English');
    t.c.onStreamTextTracks([]);
    assert.equal(t.c.activeLabel, null);
    assert.deepEqual(t.ui.state, [false, false]);
    assert.equal(t.c.toggle(), false);
    assert.deepEqual(t.events, ['English', null]);
});

test('iPhone tam ekranı: seçili iz iOS\'a devredilir, dönüşte iOS\'taki seçim alınır', () => {
    const t = setup();
    t.c.onStreamTextTracks([
        { id: 'sub:0', label: 'English', lang: 'en', kind: 'subtitles' },
        { id: 'sub:1', label: 'Deutsch', lang: 'de', kind: 'subtitles' },
    ]);
    const [en, de] = t.added as [TextTrack, TextTrack];
    t.c.set('English');
    en.mode = 'hidden';
    t.c.showNatively();
    assert.equal(en.mode, 'showing');
    // iOS menüsünde Almanca seçildi.
    en.mode = 'disabled';
    de.mode = 'showing';
    t.c.syncFromNative();
    assert.equal(t.c.activeLabel, 'Deutsch');
});
