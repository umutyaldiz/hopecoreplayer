import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJsonChapters, parseVttChapters } from '../src/plugins/segments/chapters';

test('WebVTT bölüm dosyası', () => {
    const vtt = 'WEBVTT\n\n1\n00:00.000 --> 00:01:05.500\nGiriş\n\nchapter-2\n00:01:05.500 --> 00:03:00.000 align:start\n<b>Ana</b> bölüm\n';
    assert.deepEqual(parseVttChapters(vtt), [
        { start: 0, end: 65.5, text: 'Giriş' },
        { start: 65.5, end: 180, text: 'Ana bölüm' },
    ]);
});

test('podcast JSON: bitiş verilmezse sonrakinin başı', () => {
    const items = parseJsonChapters({ version: '1.2.0', chapters: [{ startTime: 30, title: 'B' }, { startTime: 0, title: 'A' }, { startTime: 60, title: 'Gizli', toc: false }] });
    assert.deepEqual(items.map((c) => [c.start, c.end, c.text]), [
        [0, 30, 'A'],
        [30, Infinity, 'B'],
    ]);
});

test('Apple HLS bölüm JSON: dile göre başlık', () => {
    const data = [{ chapter: 1, 'start-time': 0, duration: 10, titles: [{ language: 'en', title: 'Intro' }, { language: 'tr', title: 'Giriş' }] }];
    assert.deepEqual(parseJsonChapters(data, 'tr'), [{ start: 0, end: 10, text: 'Giriş' }]);
    assert.equal(parseJsonChapters(data, 'de')[0]!.text, 'Intro');
});
