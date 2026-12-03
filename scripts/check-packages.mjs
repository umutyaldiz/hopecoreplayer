// Yayınlanan paketlerin yapısı: publint (exports, files, alanlar) + arethetypeswrong (tipler çözülüyor mu; yalnız ESM).
// Önce paketler derlenmeli (npm run build:core / build:react / build:vue / build:react-native).
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const PACKAGES = ['core', 'react', 'vue', 'react-native'];
const bin = (name) => resolve('node_modules/.bin', process.platform === 'win32' ? `${name}.cmd` : name);
const run = (cmd, args, cwd) => spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;

let failed = 0;
for (const name of PACKAGES) {
    const dir = resolve('packages', name);
    console.log(`\n━━━ @hopeplayer/${name}`);
    if (!run(bin('publint'), ['--strict'], dir)) failed++;
    if (!run(bin('attw'), ['--pack', '.', '--profile', 'esm-only', '--format', 'table-flipped'], dir)) failed++;
}
console.log(failed ? `\n✗ ${failed} denetim başarısız` : '\n✓ Paketler temiz');
process.exit(failed ? 1 : 0);
