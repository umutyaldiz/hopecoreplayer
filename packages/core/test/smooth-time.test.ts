import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SmoothTime } from '../src/utils/smooth-time';

/** Kare geri çağrısı olmayan sahte video (Firefox eski sürüm / gömülü kaynak gibi). */
function fakeVideo() {
    const listeners = new Map<string, Set<() => void>>();
    return {
        currentTime: 0,
        paused: true,
        seeking: false,
        ended: false,
        readyState: 4,
        playbackRate: 1,
        videoWidth: 640,
        addEventListener: (t: string, f: () => void) => void (listeners.get(t) ?? listeners.set(t, new Set()).get(t)!).add(f),
        removeEventListener: (t: string, f: () => void) => void listeners.get(t)?.delete(f),
        fire: (t: string) => listeners.get(t)?.forEach((f) => f()),
    };
}

test('duraklıyken currentTime aynen', () => {
    const v = fakeVideo();
    const s = new SmoothTime(v as unknown as HTMLMediaElement);
    v.currentTime = 12.34;
    assert.equal(s.get(), 12.34);
});

test('sarma sürerken hedefte durur', () => {
    const v = fakeVideo();
    const s = new SmoothTime(v as unknown as HTMLMediaElement);
    v.paused = false;
    v.currentTime = 30;
    v.seeking = true;
    v.fire('seeking');
    v.currentTime = 29.2; // ara değer
    assert.equal(s.get(), 30);
});

test('oynarken geri gitmez, bir adımdan fazla öne geçmez', async () => {
    const v = fakeVideo();
    const s = new SmoothTime(v as unknown as HTMLMediaElement);
    v.paused = false;
    v.currentTime = 10;
    const a = s.get();
    await new Promise((r) => setTimeout(r, 30));
    v.currentTime = 10.25;
    const b = s.get();
    await new Promise((r) => setTimeout(r, 30));
    const c = s.get();
    assert.ok(b >= a && c >= b, `${a} ≤ ${b} ≤ ${c}`);
    assert.ok(c <= 10.25 + 0.25 + 1e-9, `tahmin bir adımla sınırlı: ${c}`);
    s.destroy();
});
