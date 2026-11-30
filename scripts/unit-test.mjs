// Birim testleri: packages/core/test/*.test.ts esbuild ile paketlenip node:test ile koşar (ek bağımlılık yok).
import { build } from 'esbuild';
import { readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = resolve('packages/core/test');
const files = readdirSync(dir).filter((f) => f.endsWith('.test.ts') && (!process.argv[2] || f.includes(process.argv[2])));
const out = mkdtempSync(join(tmpdir(), 'hp-unit-'));
try {
    await build({
        entryPoints: files.map((f) => join(dir, f)),
        outdir: out,
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node20',
        outExtension: { '.js': '.mjs' },
        loader: { '.css': 'text' },
        define: { __HOPE_VERSION__: '"test"' },
        logLevel: 'error',
        // Vite'ın `?inline` CSS içe aktarımı → düz metin.
        plugins: [{ name: 'inline', setup: (b) => b.onResolve({ filter: /\?inline$/ }, (a) => ({ path: resolve(a.resolveDir, a.path.replace(/\?inline$/, '')) })) }],
    });
    const r = spawnSync(process.execPath, ['--test', ...files.map((f) => join(out, f.replace(/\.ts$/, '.mjs')))], { stdio: 'inherit' });
    process.exitCode = r.status ?? 1;
} finally {
    rmSync(out, { recursive: true, force: true });
}
