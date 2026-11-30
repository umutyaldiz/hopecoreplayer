import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEmbed } from '../src/plugins/embed/parse';
import { detectSourceType } from '../src/hls/SourceManager';

test('YouTube adresleri', () => {
    for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ&feature=x']) {
        assert.equal(parseEmbed(url)?.id, 'dQw4w9WgXcQ', url);
        assert.equal(parseEmbed(url)?.provider, 'youtube');
    }
    assert.equal(parseEmbed('https://youtu.be/dQw4w9WgXcQ?t=90')?.start, 90);
    assert.equal(parseEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s')?.start, 90);
});

test('Vimeo adresleri (gizli video anahtarı dahil)', () => {
    assert.deepEqual(parseEmbed('https://vimeo.com/76979871')?.id, '76979871');
    const hidden = parseEmbed('https://vimeo.com/76979871/abc123def');
    assert.equal(hidden?.hash, 'abc123def');
    assert.equal(parseEmbed('https://player.vimeo.com/video/76979871?h=ff00')?.hash, 'ff00');
    assert.equal(parseEmbed('https://vimeo.com/76979871#t=2m')?.start, 120);
});

test('gömülü olmayan adresler', () => {
    assert.equal(parseEmbed('https://example.com/video.mp4'), null);
    assert.equal(parseEmbed('https://www.youtube.com/feed/trending'), null);
    assert.equal(detectSourceType('https://cdn.example.com/a.m3u8?x=1'), 'hls');
    assert.equal(detectSourceType('https://cdn.example.com/a.mpd'), 'dash');
    assert.equal(detectSourceType('https://youtu.be/dQw4w9WgXcQ'), 'youtube');
    assert.equal(detectSourceType('https://vimeo.com/1234567'), 'vimeo');
});
