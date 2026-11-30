import { fakeVideo } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KeyboardController } from '../src/keyboard/KeyboardController';

function setup(init?: Parameters<typeof fakeVideo>[0]) {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { v, state } = fakeVideo(init);
    let fullscreen = 0;
    const kc = new KeyboardController(host, v, () => fullscreen++);
    const press = (key: string, mods: KeyboardEventInit = {}, target: Element = host): boolean => {
        const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods });
        target.dispatchEvent(e);
        return e.defaultPrevented;
    };
    return { host, v, state, kc, press, fullscreen: () => fullscreen };
}

test('varsayılan kısayollar', () => {
    const { state, press, fullscreen, kc } = setup({ currentTime: 10 });
    assert.ok(press(' '));
    assert.equal(state.paused, false, 'Space oynatır');
    press('k');
    assert.equal(state.paused, true, 'K duraklatır');
    press('ArrowRight');
    assert.equal(state.currentTime, 15);
    press('j');
    assert.equal(state.currentTime, 10);
    press('m');
    assert.equal(state.muted, true);
    press('f');
    assert.equal(fullscreen(), 1);
    press('ArrowDown');
    assert.ok(Math.abs(state.volume - 0.9) < 1e-9);
    kc.destroy();
});

test('Home / End / rakamlar ve atlama bildirimi', () => {
    const { state, press, kc } = setup({ currentTime: 30, duration: 200 });
    const jumps: number[] = [];
    kc.onJump = (t) => jumps.push(t);
    press('5');
    assert.equal(state.currentTime, 100);
    press('Home');
    assert.equal(state.currentTime, 0);
    press('End');
    assert.ok(state.currentTime > 199 && state.currentTime <= 200, String(state.currentTime));
    assert.deepEqual(jumps.slice(0, 2), [100, 0]);
    kc.destroy();
});

test('hız < / > menü adımlarıyla', () => {
    const { state, press, kc } = setup();
    kc.rates = [0.5, 1, 1.5, 2];
    press('>', { shiftKey: true });
    assert.equal(state.playbackRate, 1.5);
    press('>');
    press('>');
    assert.equal(state.playbackRate, 2, 'en üstte kalır');
    press('<');
    assert.equal(state.playbackRate, 1.5);
    kc.destroy();
});

test('değiştirici tuşlarla kısayol çalışmaz', () => {
    const { state, press, kc } = setup();
    assert.equal(press('f', { ctrlKey: true }), false);
    assert.equal(press('k', { metaKey: true }), false);
    assert.equal(state.paused, true);
    kc.destroy();
});

test('hotkeys: yeniden eşleme, kapatma, hepsini kapatma', () => {
    const { state, press, kc } = setup({ currentTime: 50 });
    let changed = 0;
    kc.onHotkeysChange = () => changed++;
    kc.setHotkeys({ togglePlay: 'p', toggleMute: false, seekForward: ['Shift+ArrowRight'] });
    assert.equal(changed, 1);
    assert.deepEqual(kc.keysFor('togglePlay'), ['p']);
    assert.deepEqual(kc.keysFor('toggleMute'), []);
    assert.deepEqual(kc.keysFor('seekBack'), ['ArrowLeft', 'j'], 'verilmeyen varsayılanda');
    press('k');
    assert.equal(state.paused, true, 'eski tuş çalışmaz');
    press('p');
    assert.equal(state.paused, false);
    press('m');
    assert.equal(state.muted, false);
    press('ArrowRight');
    assert.equal(state.currentTime, 50, 'düz ok artık ileri sarmıyor');
    press('ArrowRight', { shiftKey: true });
    assert.equal(state.currentTime, 55);
    kc.setHotkeys(false);
    assert.equal(press(' '), false);
    kc.destroy();
});

test('odaktaki butonda Space butonun kendisinin', () => {
    const { host, state, press, kc } = setup();
    const btn = document.createElement('button');
    host.appendChild(btn);
    assert.equal(press(' ', {}, btn), false);
    assert.equal(state.paused, true);
    kc.destroy();
});

test('destroy sonrası tuş dinlenmez', () => {
    const { state, press, kc } = setup();
    kc.destroy();
    press(' ');
    assert.equal(state.paused, true);
});
