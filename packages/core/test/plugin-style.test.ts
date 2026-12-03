import { sleep } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adoptRootStyle, adoptStyle, copyAdoptedStyles } from '../src/utils/plugin-style';

const shadow = (): ShadowRoot => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    return host.attachShadow({ mode: 'open' });
};
const supported = typeof CSSStyleSheet === 'function' && 'replaceSync' in CSSStyleSheet.prototype && 'adoptedStyleSheets' in shadow();

test('ana stil tüm player\'larda tek sayfa, <style> yok', { skip: !supported }, () => {
    const a = shadow();
    const b = shadow();
    adoptRootStyle(a, '.x{color:red}');
    adoptRootStyle(b, '.x{color:red}');
    adoptRootStyle(a, '.x{color:red}');
    assert.equal(a.adoptedStyleSheets.length, 1);
    assert.equal(a.adoptedStyleSheets[0], b.adoptedStyleSheets[0]);
    assert.equal(a.querySelectorAll('style').length, 0);
});

test('eklenti stili ana stilden sonra, bir kez', { skip: !supported }, () => {
    const root = shadow();
    adoptRootStyle(root, '.x{color:red}');
    const el = document.createElement('div');
    root.appendChild(el);
    adoptStyle(el, 'test-plugin', '.y{color:blue}');
    adoptStyle(el, 'test-plugin', '.y{color:blue}');
    assert.equal(root.adoptedStyleSheets.length, 2);
    assert.match(root.adoptedStyleSheets[1]!.cssRules[0]!.cssText, /\.y/);
});

test('başka belgeye kopyalama <style> ile; ana stil kopyalanmaz', async () => {
    await sleep(0);
    const from = shadow();
    adoptRootStyle(from, '.x{color:red}');
    const el = document.createElement('div');
    from.appendChild(el);
    adoptStyle(el, 'copy-plugin', '.z{color:green}');
    // Document PiP penceresi gibi ayrı belge.
    const other = document.implementation.createHTMLDocument('pip');
    const host = other.createElement('div');
    other.body.appendChild(host);
    const to = host.attachShadow({ mode: 'open' });
    copyAdoptedStyles(from, to);
    copyAdoptedStyles(from, to);
    const styles = Array.from(to.querySelectorAll('style'));
    assert.deepEqual(
        styles.map((s) => s.getAttribute('data-hp-style')),
        ['copy-plugin']
    );
    assert.equal(styles[0]!.textContent, '.z{color:green}');
});
