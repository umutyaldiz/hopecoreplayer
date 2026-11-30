import { fakeVideo, sleep } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installAnnouncements } from '../src/controls/announce';
import { en } from '../src/i18n/locales/en';
import type { HopeLocaleStrings } from '../src/i18n/types';

function setup() {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const mount = document.createElement('div');
    shadow.appendChild(mount);
    document.body.appendChild(host);
    const { v } = fakeVideo({ volume: 0.5 });
    let ad = false;
    const a = installAnnouncements({ host, root: shadow, video: v, i18n: { ...en } as HopeLocaleStrings, mount, isAdPlaying: () => ad });
    const text = (): string | null => mount.querySelector('[role="status"]')!.textContent;
    const input = (): void => void host.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    return { v, a, text, input, setAd: (x: boolean) => (ad = x) };
}

test('kullanıcı değişikliği duyurulur, sayfanınki duyurulmaz', async () => {
    const { v, text, input, a } = setup();
    v.muted = true; // sayfa yaptı
    await sleep(320);
    assert.equal(text(), '');
    input();
    v.muted = false;
    await sleep(320);
    assert.equal(text(), 'Unmuted');
    input();
    void v.play();
    await sleep(80);
    assert.equal(text(), 'Playing');
    a.destroy();
});

test('ses adımları tek seferde, son değer', async () => {
    const { v, text, input, a } = setup();
    input();
    v.volume = 0.6;
    v.volume = 0.7;
    v.volume = 0.8;
    await sleep(320);
    assert.equal(text(), 'Volume 80%');
    a.destroy();
});

test('reklam sırasında duyuru yok; doğrudan say çalışır', async () => {
    const { v, text, input, a, setAd } = setup();
    setAd(true);
    input();
    void v.play();
    await sleep(80);
    assert.equal(text(), '');
    a.say('Position 1 minute', 0);
    await sleep(80);
    assert.equal(text(), 'Position 1 minute');
    a.destroy();
});
