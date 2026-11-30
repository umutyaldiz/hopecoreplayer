import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLocale, createLocaleStrings, isRtl, onLocaleStrings, registerLocaleStrings } from '../src/i18n';

test('varsayılan Türkçe, bilinmeyen dil İngilizce, üzerine yazma', () => {
    assert.equal(createLocaleStrings().play, 'Oynat');
    assert.equal(createLocaleStrings('en').play, 'Play');
    assert.equal(createLocaleStrings('xx-YY').play, 'Play');
    assert.equal(createLocaleStrings('en', { play: 'Go' }).play, 'Go');
});

test('applyLocale referansı korur', () => {
    const t = createLocaleStrings('tr');
    const ref = t;
    applyLocale(t, 'en');
    assert.equal(ref.play, 'Play');
});

test('eklenti metinleri: tr / en, diğer dillerde İngilizce; dinleyici haber alır', () => {
    let n = 0;
    const off = onLocaleStrings(() => n++);
    registerLocaleStrings({ tr: { skipIntro: 'Girişi atla' }, en: { skipIntro: 'Skip intro' } });
    assert.equal(n, 1);
    assert.equal(createLocaleStrings('tr').skipIntro, 'Girişi atla');
    assert.equal(createLocaleStrings('en').skipIntro, 'Skip intro');
    assert.equal(createLocaleStrings('de').skipIntro, 'Skip intro');
    off();
});

test('sağdan sola diller', () => {
    for (const l of ['ar', 'he', 'fa-IR', 'ur']) assert.ok(isRtl(l), l);
    for (const l of ['tr', 'en', 'de', 'zh-CN']) assert.ok(!isRtl(l), l);
});
