import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVtt } from '../src/subtitles/attachTracks';
import { parseRegion } from '../src/subtitles/region';

const SAMPLE = `WEBVTT

STYLE
::cue { color: yellow }

::cue(.red) { color: red }

REGION
id:top width:40% lines:3 regionanchor:0%,100% viewportanchor:10%,90% scroll:up

intro
00:00:01.000 --> 00:00:04,500 line:0 region:top
<v Ayşe>Merhaba</v>

NOTE yorum

00:05.000 --> 00:07.000

00:08.000 --> 00:10.000 align:start
İki
satır
`;

test('cue, STYLE, REGION çözümü', () => {
    const { cues, styles, regions } = parseVtt(SAMPLE);
    assert.equal(cues.length, 2, 'gövdesiz cue atlanır');
    assert.deepEqual(cues[0], { id: 'intro', start: 1, end: 4.5, settings: 'line:0 region:top', text: '<v Ayşe>Merhaba</v>' });
    assert.equal(cues[1]!.text, 'İki\nsatır');
    assert.equal(styles.length, 2, 'boş satırla bölünen STYLE tek blok sayılır');
    const top = regions.get('top');
    assert.equal(top?.width, 40);
    assert.equal(top?.lines, 3);
    assert.equal(top?.scroll, 'up');
});

test('ilk cue sonrası STYLE yok sayılır, CRLF', () => {
    const { styles, cues } = parseVtt('WEBVTT\r\n\r\n00:01.000 --> 00:02.000\r\nA\r\n\r\nSTYLE\r\n::cue { color: red }\r\n');
    assert.equal(styles.length, 0);
    assert.equal(cues[0]!.text, 'A');
});

test('geçersiz REGION', () => {
    assert.equal(parseRegion('REGION width:40%'), null);
});
