import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupSources, sourceFormat } from '../src/hls/sourceGroups';
import { vodSeekTarget } from '../src/utils/seek-by';

test('kaynak biçimi', () => {
    assert.equal(sourceFormat({ src: 'a.webm' }), 'webm');
    assert.equal(sourceFormat({ src: 'stream', type: 'application/x-mpegURL' }), 'hls');
    assert.equal(sourceFormat({ src: 'x', type: 'audio/mpeg' }), 'mp3');
    assert.equal(sourceFormat({ src: 'https://youtu.be/dQw4w9WgXcQ' }), 'youtube');
});

test('gruplama ve öncelik', () => {
    const groups = groupSources([{ src: 'a.mp4' }, { src: 'b.m3u8' }, { src: 'c.mp4' }, { src: 'd.webm' }], ['hls', 'webm']);
    assert.deepEqual(groups.map((g) => g.format), ['hls', 'webm', 'mp4']);
    assert.equal(groups[2]!.sources.length, 2);
});

test('VOD sonuna sarma "ended" tetiklemesin diye biraz geride', () => {
    const v = { duration: 100 } as HTMLMediaElement;
    assert.ok(vodSeekTarget(v, 100) < 100);
    assert.equal(vodSeekTarget(v, 50), 50);
});
