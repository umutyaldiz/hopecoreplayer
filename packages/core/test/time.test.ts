import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTime } from '../src/utils/format-time';
import { durationText, percentText } from '../src/utils/duration-text';

test('formatTime', () => {
    assert.equal(formatTime(83), '1:23');
    assert.equal(formatTime(3661), '1:01:01');
    assert.equal(formatTime(NaN), '0:00');
    assert.equal(formatTime(-5), '0:00');
});

test('okunur süre (dile göre)', () => {
    assert.match(durationText(65, 'en'), /1 minute.*5 seconds/);
    assert.match(durationText(65, 'tr'), /1 dakika.*5 saniye/);
    assert.match(durationText(0, 'en'), /0 seconds/);
    assert.match(durationText(3600, 'en'), /^1 hour$/);
    assert.equal(percentText(0.5, 'en'), '50%');
    assert.equal(percentText(0.5, 'tr'), '%50');
});
