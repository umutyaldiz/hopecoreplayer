import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ariaKey, keyLabel, matchesKey, parseKey } from '../src/keyboard/keys';

const ev = (key: string, mods: Partial<Record<'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey', boolean>> = {}): KeyboardEvent =>
    ({ key, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...mods }) as KeyboardEvent;

test('tuş eşleme', () => {
    assert.ok(matchesKey(parseKey('k'), ev('k')));
    assert.ok(matchesKey(parseKey('k'), ev('K')));
    assert.ok(!matchesKey(parseKey('k'), ev('k', { ctrlKey: true })), 'Ctrl+K sayfanın');
    assert.ok(!matchesKey(parseKey('k'), ev('K', { shiftKey: true })), 'harfte Shift ayrı tuş');
    assert.ok(matchesKey(parseKey('Space'), ev(' ')));
    assert.ok(matchesKey(parseKey('>'), ev('>', { shiftKey: true })), 'sembolde Shift önemsiz');
    assert.ok(matchesKey(parseKey('Shift+ArrowRight'), ev('ArrowRight', { shiftKey: true })));
    assert.ok(matchesKey(parseKey('Ctrl+Alt+p'), ev('p', { ctrlKey: true, altKey: true })));
});

test('görünen ad ve aria-keyshortcuts', () => {
    assert.equal(keyLabel('k'), 'K');
    assert.equal(keyLabel(' '), 'Space');
    assert.equal(keyLabel('ArrowLeft'), '←');
    assert.equal(ariaKey(' '), 'Space');
    assert.equal(ariaKey('shift+ArrowRight'), 'Shift+ArrowRight');
});
