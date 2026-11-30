import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dir = resolve('packages/core/src/i18n/locales');
const keysOf = (file: string): string[] => [...readFileSync(file, 'utf8').matchAll(/^ {4}([a-zA-Z0-9]+):/gm)].map((m) => m[1]!);
const en = keysOf(join(dir, 'en.ts'));

test('ek dil dosyaları: anahtarlar İngilizceyle aynı, lang dosya adıyla aynı', () => {
    const files = readdirSync(join(dir, 'extra')).filter((f) => f.endsWith('.ts'));
    assert.ok(files.length >= 50, `${files.length} dil`);
    const listed = /EXTRA_LOCALES =\s*'([^']+)'/.exec(readFileSync(join(dir, '..', 'index.ts'), 'utf8'))![1]!.split(' ');
    assert.deepEqual([...listed].sort(), files.map((f) => f.slice(0, -3)).sort(), 'EXTRA_LOCALES listesi dosyalarla aynı');
    for (const f of files) {
        const text = readFileSync(join(dir, 'extra', f), 'utf8');
        assert.deepEqual(keysOf(join(dir, 'extra', f)).sort(), [...en].sort(), f);
        assert.ok(text.includes(`    lang: '${f.slice(0, -3)}',`), `${f} lang`);
    }
});
