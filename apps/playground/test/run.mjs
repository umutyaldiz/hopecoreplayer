// Takımları koşturur ve sürelerini raporlar: node apps/playground/test/run.mjs [--browser firefox] [--jobs 4|auto] [--quiet] [--log dosya] [--shard 2/4 | ads cast …]
// Ad verilmezse hepsi. Bir takım başarısız olsa da diğerleri çalışır; sonunda biri bile kırmızıysa çıkış kodu 1.
// Tarayıcı: HOPE_BROWSER=chromium | firefox | webkit (bkz. _browser.mjs).
// --jobs N (ya da HOPE_JOBS): N takım aynı anda, en uzunlar önce; her takımın çıktısı bitince tek parça basılır.
// --quiet: yalnızca takım başına bir satır ve özet; --log: tüm çıktılar bu dosyaya.
import { spawn } from 'node:child_process';
import { appendFileSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const all = [
    ...readdirSync(here)
        .filter((f) => f.endsWith('.e2e.mjs'))
        .map((f) => f.replace('.e2e.mjs', '')),
    'react-native',
];
const path = (name) => (name === 'react-native' ? join(root, 'packages/react-native/test/bridge.e2e.mjs') : join(here, `${name}.e2e.mjs`));

/**
 * Yaklaşık süreler (sn, Chromium, tek başına). `--shard i/n` takımları buna göre dengeli dağıtır, `--jobs` en uzunları
 * önce başlatır; burada olmayan (yeni eklenmiş) bir takım varsayılan ağırlıkla yine koşar — hiçbir takım atlanmaz.
 */
const WEIGHTS = {
    'drm-dash': 80,
    scte35: 72,
    ssai: 60,
    'content-ops': 62,
    mobile: 54,
    ads: 53,
    'player-api': 52,
    monetization: 46,
    theme: 42,
    'sticky-dock': 39,
    accessibility: 37,
    ambient: 37,
    reconnect: 36,
    interaction: 34,
    audio: 32,
    'ad-triggers': 28,
    a11y: 26,
    podcast: 26,
    interactive: 24,
    sources: 24,
    outstream: 21,
    social: 20,
    multiview: 19,
    'plugin-api': 19,
    cast: 18,
    live: 18,
    privacy: 18,
    paywall: 17,
    'ad-notices': 16,
    extras: 16,
    history: 16,
    'age-gate': 15,
    adblock: 20,
    dubbing: 15,
    clips: 13,
    course: 11,
    'player-tools': 11,
    'popover-menu': 11,
    'skip-segments': 10,
    engagement: 8,
    i18n: 8,
    review: 8,
    'sources-extra': 7,
    'controls-order': 6,
    security: 6,
    'controls-overflow': 5,
    'native-apis': 5,
    'react-native': 5,
    'prebid-consent': 4,
    'vtt-styles': 4,
    'ad-overlays': 3,
    'react-wrapper': 3,
    'vue-wrapper': 2,
};
const DEFAULT_WEIGHT = 30;
const weight = (name) => WEIGHTS[name] ?? DEFAULT_WEIGHT;
/** Yük altında zamanlaması kayan takımlar (tarayıcıya göre): havuz bittikten sonra tek başına koşar. */
const SERIAL_BY_BROWSER = { webkit: ['ads', 'sticky-dock'] };
// Takılan bir takım CI işini sessizce kilitlemesin: süre dolunca öldürülür ve başarısız sayılır (HOPE_SUITE_TIMEOUT_MIN ile değişir).
const SUITE_TIMEOUT_MS = (Number(process.env.HOPE_SUITE_TIMEOUT_MIN) || 4) * 60_000;

function shard(index, count) {
    const loads = Array.from({ length: count }, () => ({ total: 0, names: [] }));
    const sorted = [...all].sort((a, b) => weight(b) - weight(a) || a.localeCompare(b));
    for (const name of sorted) {
        const lightest = loads.reduce((min, l) => (l.total < min.total ? l : min));
        lightest.total += weight(name);
        lightest.names.push(name);
    }
    return loads[index - 1].names;
}

const args = process.argv.slice(2);
/** `--ad değer` çiftini argümanlardan çıkarıp değeri döndürür. */
const take = (flag) => {
    const i = args.indexOf(flag);
    if (i === -1) return undefined;
    const v = args[i + 1];
    args.splice(i, 2);
    return v;
};
const flag = (name) => {
    const i = args.indexOf(name);
    if (i !== -1) args.splice(i, 1);
    return i !== -1;
};
// --browser firefox|webkit → HOPE_BROWSER (alt süreçlere geçer); bkz. _browser.mjs.
const browserArg = take('--browser');
if (browserArg) process.env.HOPE_BROWSER = browserArg;
const browser = process.env.HOPE_BROWSER ?? 'chromium';
const SERIAL = new Set(SERIAL_BY_BROWSER[browser] ?? []);
// auto: çekirdeklerin yarısı, en çok 8.
const jobsArg = take('--jobs') ?? process.env.HOPE_JOBS;
const jobs = jobsArg === 'auto' ? Math.max(1, Math.min(8, Math.floor(availableParallelism() / 2))) : Math.max(1, Number(jobsArg) || 1);
const quiet = flag('--quiet');
// Paralelde düşen takım sonunda bir kez tek başına tekrar koşar (yük kaynaklı zamanlama); --no-retry kapatır.
const retry = jobs > 1 && !flag('--no-retry');
const logFile = take('--log');
if (logFile) writeFileSync(logFile, '');
const shardArg = take('--shard');
let names;
if (shardArg !== undefined) {
    const m = /^(\d+)\/(\d+)$/.exec(shardArg);
    if (!m || +m[1] < 1 || +m[1] > +m[2]) {
        console.error('Kullanım: --shard <i>/<n>, ör. --shard 2/4');
        process.exit(2);
    }
    names = shard(+m[1], +m[2]);
    console.log(`Parça ${m[1]}/${m[2]}: ${names.join(', ')}`);
} else {
    names = args.length ? args : all;
}
const unknown = names.filter((n) => !all.includes(n));
if (unknown.length) {
    console.error(`Bilinmeyen takım: ${unknown.join(', ')} — mevcut: ${all.join(', ')}`);
    process.exit(2);
}

const t0 = Date.now();
const results = [];
// Tek işçide eski davranış: sırayla ve çıktı canlı.
const live = jobs === 1 && !quiet;
const pooled = jobs > 1 ? [...names].filter((n) => !SERIAL.has(n)).sort((a, b) => weight(b) - weight(a)) : names;
const serial = jobs > 1 ? names.filter((n) => SERIAL.has(n)) : [];
if (jobs > 1) console.log(`${browser}: ${names.length} takım, ${jobs} işçi${serial.length ? ` (sonra tek başına: ${serial.join(', ')})` : ''}`);

const queue = [...pooled];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, worker));
for (const name of serial) await runOne(name);
const again = retry ? results.filter((r) => !r.ok) : [];
if (again.length) console.log(`${browser}: tek başına tekrar → ${again.map((r) => r.name).join(', ')}`);
for (const prev of again) {
    results.splice(results.indexOf(prev), 1);
    const r = await runOne(prev.name, true);
    r.retried = true;
    r.first = prev.problems;
}

console.log(`\n━━━ Özet (${browser}) ━━━`);
const order = jobs > 1 ? [...results].sort((a, b) => a.name.localeCompare(b.name)) : results;
for (const r of order) {
    const note = r.retried ? (r.ok ? '  ⚠ tekrarda geçti (paralelde düştü)' : '  (tekrarda da düştü)') : '';
    console.log(`${r.ok ? '✓' : '✗'} ${r.name.padEnd(16)} ${String(r.secs).padStart(4)} sn${note}`);
    // CI loglarında hata satırları uzun çıktının ortasında kayboluyor — başarısız takımın FAIL / hata satırlarını burada tekrarla.
    if (!r.ok) for (const line of r.problems.slice(0, 15)) console.log(`    ${line}`);
    // Tekrarda geçenin paraleldeki hatası: kararsız testi bulmak için.
    else if (r.retried) for (const line of r.first.slice(0, 3)) console.log(`    ⚠ ${line}`);
}
const failed = results.filter((r) => !r.ok);
const total = Math.round((Date.now() - t0) / 1000);
const flaky = results.filter((r) => r.retried && r.ok).length;
const flakyNote = flaky ? ` (${flaky} tanesi tekrarda)` : '';
console.log(`${browser}: ${results.length - failed.length}/${results.length} geçti${flakyNote} — ${Math.floor(total / 60)} dk ${total % 60} sn`);
process.exit(failed.length ? 1 : 0);

async function worker() {
    while (queue.length) await runOne(queue.shift());
}

async function runOne(name, last = !retry) {
    const header = `\n━━━ ${name} (${browser}) ━━━\n`;
    if (live) process.stdout.write(header);
    const start = Date.now();
    const { code, problems, output } = await runSuite(name, live);
    const r = { name, ok: code === 0, secs: Math.round((Date.now() - start) / 1000), problems };
    results.push(r);
    if (logFile) appendFileSync(logFile, header + output);
    if (live) return r;
    // Paralelde çıktı takım bitince tek parça; --quiet'te yalnızca son kez düşenlerin çıktısı.
    if (!quiet || (!r.ok && last)) process.stdout.write(header + output);
    console.log(`${r.ok ? '✓' : '✗'} ${browser} ${name.padEnd(16)} ${String(r.secs).padStart(4)} sn  [${results.length}/${names.length}]`);
    return r;
}

/** Takımı çalıştırır; FAIL satırlarını ve hata mesajlarını (stderr + yakalanmamış hata) toplar. */
function runSuite(name, stream) {
    return new Promise((done) => {
        const child = spawn(process.execPath, [path(name)], { cwd: root, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
        const problems = [];
        let output = '';
        let section = '';
        const collect = (src, out, isErr) => {
            let buf = '';
            src.on('data', (chunk) => {
                if (stream) out.write(chunk);
                output += chunk;
                buf += chunk.toString();
                const lines = buf.split('\n');
                buf = lines.pop() ?? '';
                for (const raw of lines) {
                    const line = raw.trimEnd();
                    if (/^\[[^\]]+\]/.test(line.trim())) section = line.trim().slice(0, 90);
                    if (/^\s*FAIL\b/.test(line)) problems.push(`${section} → ${line.trim()}`);
                    else if (isErr && line.trim() && !/^\s*at\s|node:internal|triggerUncaughtException|^\s*\^\s*$|^Node\.js v/.test(line))
                        problems.push(`${section} → ${line.trim()}`);
                }
            });
        };
        collect(child.stdout, process.stdout, false);
        collect(child.stderr, process.stderr, true);
        const timer = setTimeout(() => {
            problems.push(`${section || name} → zaman aşımı: ${SUITE_TIMEOUT_MS / 60_000} dk içinde bitmedi, takım durduruldu (son başlık bu bölüm)`);
            console.log(`\n✗ ${name}: zaman aşımı — takım durduruluyor`);
            child.kill('SIGKILL');
        }, SUITE_TIMEOUT_MS);
        child.on('close', (code, signal) => {
            clearTimeout(timer);
            if (code !== 0 && !problems.length) problems.push(`${section} → çıkış kodu ${code ?? signal} (çıktıda FAIL / hata satırı yok)`);
            done({ code: code ?? 1, problems, output });
        });
    });
}
