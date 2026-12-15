// Builds the unminified player (packages/core/dist-wp), copies it into the plugin and writes dist/hopecoreplayer-<version>.zip (WordPress.org upload).
//   node packages/wordpress/scripts/build.mjs          → assets + zip
//   node packages/wordpress/scripts/build.mjs --no-zip → assets only (wp-env / local testing)
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const plugin = join(here, '..');
const root = join(plugin, '..', '..');
const coreDist = join(root, 'packages', 'core', 'dist-wp');
const { version } = JSON.parse(readFileSync(join(root, 'packages', 'core', 'package.json'), 'utf8'));

// Versions in the plugin must match the player it ships.
const header = readFileSync(join(plugin, 'hopecoreplayer.php'), 'utf8');
const readme = readFileSync(join(plugin, 'readme.txt'), 'utf8');
const checks = [
    [/\* Version:\s+(\S+)/, header, 'hopecoreplayer.php Version'],
    [/HOPECOREPLAYER_VERSION', '([^']+)'/, header, 'HOPECOREPLAYER_VERSION'],
    [/Stable tag:\s+(\S+)/, readme, 'readme.txt Stable tag'],
    [/"version": "([^"]+)"/, readFileSync(join(plugin, 'blocks', 'player', 'block.json'), 'utf8'), 'block.json version'],
];
for (const [re, text, name] of checks) {
    const found = text.match(re)?.[1];
    if (found !== version) throw new Error(`${name} is ${found}, core is ${version}`);
}

// Readable (unminified) player build for WordPress.org; the npm build in packages/core/dist is not touched.
execFileSync(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'warn'], {
    cwd: join(root, 'packages', 'core'),
    env: { ...process.env, HOPE_READABLE: '1' },
    stdio: 'inherit',
});
if (!existsSync(join(coreDist, 'hope-player.js'))) throw new Error('Readable player build failed');

// Player: JS files only (no source maps / type declarations).
const target = join(plugin, 'assets', 'player');
rmSync(target, { recursive: true, force: true });
cpSync(coreDist, target, {
    recursive: true,
    filter: (src) => statSync(src).isDirectory() || (src.endsWith('.js') && !src.endsWith('.d.js')),
});
// Empty folders left by the filter.
const prune = (dir) => {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) prune(p);
    }
    if (dir !== target && !readdirSync(dir).length) rmSync(dir, { recursive: true });
};
prune(target);

// Source pointer on every file (WordPress.org: the source must be documented).
const REPO = 'https://github.com/umutyaldiz/hopecoreplayer';
const libVersion = (name) => JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')).version;
const LIBS = [
    [/^hls(Light)?-/, `hls.js ${libVersion('hls.js')} (Apache-2.0), source: https://github.com/video-dev/hls.js`],
    [/^dash-/, `dash.js ${libVersion('dashjs')} (BSD-3-Clause, unminified dist/modern/esm/dash.all.debug.js), source: https://github.com/Dash-Industry-Forum/dash.js`],
    [/^qrResume-/, `qrcode-generator ${libVersion('qrcode-generator')} (MIT), source: https://github.com/kazuhikoarase/qrcode-generator`],
];
const banner = (name) => {
    const lib = LIBS.find(([re]) => re.test(name))?.[1];
    const own = `HopeCorePlayer ${version}, unminified build of ${REPO} (packages/core/src); build steps: readme.txt, "Source code and building"`;
    return `/*! ${lib ? `Includes ${lib}. ` : ''}${own}. */\n`;
};
// Our own code stays readable line by line: CSS inlined as one-line strings becomes a multi-line template literal.
const LONG_STRING = /^(\s*(?:const|let|var) [\w$]+ = )("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')(;?)$/;
const toTemplate = (literal) => {
    const value = new Function(`return ${literal}`)();
    return `\`${value.replace(/\r\n/g, '\n').replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\``;
};
const readable = (code) =>
    code
        .split('\n')
        .map((line) => {
            const m = line.length > 200 && LONG_STRING.exec(line);
            if (m && m[2].includes('\\n')) return m[1] + toTemplate(m[2]) + m[3];
            // Lazy language loaders (import.meta.glob): one entry per line.
            if (line.length > 200 && line.includes('"./locales/')) return line.replace(/, ("\.\/locales\/)/g, ',\n  $1');
            return line;
        })
        .join('\n')
        // CRLF of the CSS sources inside template literals.
        .replace(/\\r\n/g, '\n')
        // Icon font data URI: CSS string line continuations (backslash + newline) keep lines short.
        .replace(/(base64,)([A-Za-z0-9+/=]{200,})/g, (_, head, data) => head + data.match(/.{1,100}/g).join('\\\\\n'));
const stamp = (dir) => {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) stamp(p);
        else if (name.endsWith('.js')) {
            // Source maps are not shipped: drop the dangling reference.
            let code = readFileSync(p, 'utf8').replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, '\n');
            if (!LIBS.some(([re]) => re.test(name)) || name.startsWith('qrResume-')) code = readable(code);
            writeFileSync(p, banner(name) + code);
        }
    }
};
stamp(target);
cpSync(join(root, 'LICENSE'), join(plugin, 'LICENSE'));

// Player source inside the plugin (WordPress.org guideline 4: "Include the source code in the deployed plugin").
const source = join(plugin, 'source');
rmSync(source, { recursive: true, force: true });
const core = join(root, 'packages', 'core');
cpSync(join(core, 'src'), join(source, 'core', 'src'), { recursive: true });
for (const f of ['package.json', 'tsconfig.json', 'vite.config.ts']) cpSync(join(core, f), join(source, 'core', f));
cpSync(join(here, 'build.mjs'), join(source, 'wordpress', 'scripts', 'build.mjs'));
writeFileSync(
    join(source, 'README.md'),
    `# HopeCorePlayer ${version} — player source\n\n` +
        'TypeScript and CSS source of the player in `assets/player/`, copied from the public repository ' +
        `${REPO} (\`packages/core\`, and \`packages/wordpress/scripts/build.mjs\`).\n\n` +
        'Build (Node.js 20+): clone the repository, `npm ci`, then `npm run build:wp`.\n' +
        'This folder is not loaded by WordPress.\n'
);

const walk = (dir) =>
    readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        return statSync(p).isDirectory() ? walk(p) : [p];
    });
const files = ['hopecoreplayer.php', 'uninstall.php', 'readme.txt', 'LICENSE', 'includes', 'blocks', 'assets', 'source']
    .flatMap((p) => (statSync(join(plugin, p)).isDirectory() ? walk(join(plugin, p)) : [join(plugin, p)]))
    .sort();
const size = files.reduce((n, f) => n + statSync(f).size, 0);
console.log(`plugin ${version}: ${files.length} files, ${(size / 1024 / 1024).toFixed(2)} MB`);
if (process.argv.includes('--no-zip')) process.exit(0);

// Minimal zip writer (deflate), entries under hopecoreplayer/.
const CRC = new Int32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
});
const crc32 = (buf) => {
    let c = -1;
    for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
};
const local = [];
const central = [];
let offset = 0;
for (const file of files) {
    const name = Buffer.from(`hopecoreplayer/${relative(plugin, file).split(sep).join('/')}`);
    const data = readFileSync(file);
    const packed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // UTF-8 names
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(0x21, 10); // 1980-01-01, stable output
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(name.length, 26);
    local.push(head, name, packed);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(0x0800, 8);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(0x21, 12);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(packed.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, name);
    offset += head.length + name.length + packed.length;
}
const centralSize = central.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(offset, 16);
const out = join(plugin, 'dist');
mkdirSync(out, { recursive: true });
const zip = join(out, `hopecoreplayer-${version}.zip`);
writeFileSync(zip, Buffer.concat([...local, ...central, end]));
console.log(`→ ${relative(root, zip)} (${(statSync(zip).size / 1024 / 1024).toFixed(2)} MB)`);
