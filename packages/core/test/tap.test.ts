import { fakeVideo } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TapController, tapTogglesPlay } from '../src/controllers/TapController';
import { CenterPlay, centerPlayLayout } from '../src/controllers/CenterPlay';
import type { ChromeController } from '../src/controllers/ChromeController';

test('tapTogglesPlay: fare hep oynatır; dar player dokunmatikte kontrolleri açar (tam ekran hariç)', () => {
    assert.equal(tapTogglesPlay('auto', 'mouse', true, false), true);
    assert.equal(tapTogglesPlay('auto', 'touch', false, false), true);
    assert.equal(tapTogglesPlay('auto', 'touch', true, false), false);
    assert.equal(tapTogglesPlay('auto', 'touch', true, true), true);
    assert.equal(tapTogglesPlay(false, 'mouse', false, false), false);
    assert.equal(tapTogglesPlay(true, 'touch', true, false), true);
});

test('centerPlayLayout: ortada sığıyorsa null, sığmıyorsa seek bar üstüne küçülür', () => {
    const area = { top: 0, left: 0, width: 400, height: 300, bottom: 300 };
    const noTop = { top: 0, left: 0, width: 0, height: 0, bottom: 0 };
    assert.equal(centerPlayLayout(area, 250, noTop), null);
    const small = { ...area, height: 120, bottom: 120 };
    assert.deepEqual(centerPlayLayout(small, 60, noTop), { size: 48, shift: -24, shiftX: 0 });
    // Üst bara değiyorsa sola kayar.
    const topBar = { top: 0, left: 200, width: 200, height: 40, bottom: 40 };
    assert.deepEqual(centerPlayLayout(small, 60, topBar), { size: 48, shift: -24, shiftX: -32 });
});

function setup(opts: { compact?: boolean; blocked?: boolean } = {}) {
    const { v, state } = fakeVideo({ paused: true });
    const calls: string[] = [];
    const chrome = {
        get blocked() {
            return !!opts.blocked;
        },
        toggleFromTap: () => calls.push('toggle'),
        scheduleAutoHide: () => calls.push('show'),
    } as unknown as ChromeController;
    const tap = new TapController({
        video: v,
        chrome,
        tapGestures: () => null,
        isHolding: () => false,
        compact: () => !!opts.compact,
        fullscreen: () => false,
    });
    const ac = new AbortController();
    tap.attach(ac.signal);
    const press = (x1: number, x2 = x1): void => {
        v.dispatchEvent(new MouseEvent('mousedown', { clientX: x1, clientY: 10 }));
        v.dispatchEvent(new MouseEvent('mouseup', { clientX: x2, clientY: 10 }));
    };
    return { tap, v, state, calls, press, ac };
}

test('tık oynatır / duraklatır; kayan basış ve engelli kontroller yok sayılır', () => {
    const t = setup();
    t.press(50);
    assert.equal(t.state.paused, false);
    t.press(50);
    assert.equal(t.state.paused, true);
    t.press(50, 80);
    assert.equal(t.state.paused, true);
    t.ac.abort();
    const b = setup({ blocked: true });
    b.press(50);
    assert.equal(b.state.paused, true);
    b.ac.abort();
});

test('dar player dokunmatikte kontrolleri açar/kapatır, fareyle oynatır', () => {
    const t = setup({ compact: true });
    t.tap.backgroundTap('touch', () => t.calls.push('play'));
    t.tap.backgroundTap('mouse', () => t.calls.push('play'));
    assert.deepEqual(t.calls, ['toggle', 'play']);
    t.ac.abort();
});

test('orta buton: yuvarlak butona tık oynatır, gösterme/gizleme ve etiket', () => {
    const t = setup();
    const videoArea = document.createElement('div');
    const el = (): HTMLElement => document.createElement('div');
    const cp = new CenterPlay({ videoArea, label: 'Oynat', onClick: (e, onChip) => t.tap.centerClick(e, onChip), seekBar: el, bottomRow: el, topBar: el });
    assert.equal(cp.el.getAttribute('aria-label'), 'Oynat');
    cp.el.querySelector('.hp-chip')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    assert.equal(t.state.paused, false);
    cp.setShown(false);
    assert.equal(cp.el.style.opacity, '0');
    assert.equal(cp.el.style.pointerEvents, 'none');
    cp.setShown(true);
    assert.equal(cp.el.style.pointerEvents, 'auto');
    cp.setLabel('Play');
    assert.equal(cp.el.getAttribute('aria-label'), 'Play');
    cp.disconnect();
    t.ac.abort();
});
