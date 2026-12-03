import { fakeVideo, sleep } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FullscreenController, fullscreenMode, shouldLockLandscape } from '../src/controllers/FullscreenController';

test('fullscreenMode: sayfa içi > iPhone video > Fullscreen API', () => {
    assert.equal(fullscreenMode(true, true), 'browser');
    assert.equal(fullscreenMode(false, true), 'ios');
    assert.equal(fullscreenMode(false, false, 'webkitendfullscreen'), 'ios');
    assert.equal(fullscreenMode(false, false, 'fullscreenchange'), 'native');
});

test('shouldLockLandscape: yalnızca telefonda, yatay videoda, ses modu dışında', () => {
    const base = { enabled: true, coarse: true, audio: false, width: 1920, height: 1080 };
    assert.equal(shouldLockLandscape(base), true);
    assert.equal(shouldLockLandscape({ ...base, enabled: false }), false);
    assert.equal(shouldLockLandscape({ ...base, coarse: false }), false);
    assert.equal(shouldLockLandscape({ ...base, audio: true }), false);
    assert.equal(shouldLockLandscape({ ...base, width: 1080, height: 1920 }), false);
});

function setup(opts: { audio?: boolean; browser?: boolean } = {}) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { v } = fakeVideo();
    const log: string[] = [];
    host.addEventListener('hp:fullscreen', (e) => {
        const d = (e as CustomEvent<{ state: string; mode: string }>).detail;
        log.push(`${d.state}:${d.mode}`);
    });
    const fs = new FullscreenController({
        host,
        video: v,
        audioMode: () => !!opts.audio,
        browserFallback: () => !!opts.browser,
        orientationLock: () => true,
        onState: (a) => log.push(`state:${a}`),
        onIosEnter: () => log.push('ios-enter'),
        onIosExit: () => log.push('ios-exit'),
    });
    const ac = new AbortController();
    fs.attach(ac.signal);
    return { host, v, fs, log, ac };
}

test('iPhone video tam ekranı: olaylar, mod ve altyazı devri', () => {
    const t = setup();
    let displaying = false;
    Object.defineProperty(t.v, 'webkitDisplayingFullscreen', { configurable: true, get: () => displaying });
    Object.defineProperty(t.v, 'webkitExitFullscreen', { configurable: true, value: () => t.log.push('exit-call') });
    displaying = true;
    t.v.dispatchEvent(new Event('webkitbeginfullscreen'));
    assert.equal(t.fs.active, true);
    assert.equal(t.fs.nativeActive, true);
    t.fs.exit();
    displaying = false;
    t.v.dispatchEvent(new Event('webkitendfullscreen'));
    assert.equal(t.fs.active, false);
    assert.deepEqual(t.log, ['state:true', 'enter:ios', 'ios-enter', 'exit-call', 'state:false', 'exit:ios', 'ios-exit']);
    t.ac.abort();
});

test('ses modunda tam ekrana girilmez', () => {
    const t = setup({ audio: true });
    let asked = false;
    Object.defineProperty(t.host, 'requestFullscreen', { configurable: true, value: () => ((asked = true), Promise.resolve()) });
    t.fs.enter();
    assert.equal(asked, false);
    t.ac.abort();
});

test('Fullscreen API reddederse sayfa içi tam ekran; destroy kapatır', async () => {
    const t = setup({ browser: true });
    Object.defineProperty(t.host, 'requestFullscreen', { configurable: true, value: () => Promise.reject(new Error('no')) });
    t.fs.toggle();
    for (let i = 0; i < 50 && !t.fs.active; i++) await sleep(10);
    assert.equal(t.fs.active, true);
    assert.equal(t.host.hasAttribute('data-hp-fullscreen'), true);
    t.fs.destroy();
    assert.equal(t.fs.active, false);
    assert.equal(t.host.hasAttribute('data-hp-fullscreen'), false);
    // Not: çıkışta mod 'native' bildiriliyor (eski davranış; çıkış fonksiyonu önce temizleniyor).
    assert.deepEqual(t.log.filter((x) => x.startsWith('enter:') || x.startsWith('exit:')), ['enter:browser', 'exit:native']);
    t.ac.abort();
});
