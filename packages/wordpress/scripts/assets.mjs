// WordPress.org page assets → packages/wordpress/.wordpress-org: screenshots from the Docker test site, banners and icons from templates.
// Needs the compose stack + setup.mjs (see test/docker-compose.yml): node packages/wordpress/scripts/assets.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const plugin = join(here, '..');
const root = join(plugin, '..', '..');
const out = join(plugin, '.wordpress-org');
const compose = join(plugin, 'test', 'docker-compose.yml');
const BASE = process.env.WP_BASE ?? 'http://localhost:8890';
mkdirSync(out, { recursive: true });

const wp = (...args) => {
    const r = spawnSync('docker', ['compose', '-f', compose, 'run', '--rm', '-T', 'cli', ...args], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
    if (r.status !== 0) throw new Error(`wp ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
};
// Same slug each run: the old post is replaced.
const post = (slug, title, content) => {
    for (const id of wp('post', 'list', `--name=${slug}`, '--post_type=post', '--field=ID').split(/\s+/).filter(Boolean)) wp('post', 'delete', id, '--force');
    const id = wp('post', 'create', `--post_name=${slug}`, `--post_title=${title}`, `--post_content=${content}`, '--post_status=publish', '--porcelain');
    return { id, url: wp('post', 'list', `--post__in=${id}`, '--field=url') };
};
const para = (n) =>
    Array.from({ length: n }, () => '<!-- wp:paragraph --><p>HopeCorePlayer plays MP4, HLS and DASH with subtitles, chapters, qualities and ads. Scroll on: the video keeps playing in a small player in the corner.</p><!-- /wp:paragraph -->').join('');

wp('option', 'update', 'hopecoreplayer_settings', JSON.stringify({ accent: '#6ee7b7' }), '--format=json');
const video = post('hcp-video', 'Match highlights', `${para(1)}[hopeplayer src="/media/sample-30s.mp4" poster="/media/sample-cover.jpg" subtitles="/media/sample.en.vtt|English|en, /media/sample.vtt|Türkçe|tr" title="Match highlights"]${para(2)}`);
const audio = post('hcp-audio', 'Vinyl Sessions — Side A', `${para(1)}[hopeplayer src="/media/sample-audio.mp3" audio="on" poster="/media/sample-cover.jpg" title="Vinyl Sessions" artist="HopeCore"]${para(1)}`);
const sticky = post('hcp-sticky', 'Reading with the mini player', `[hopeplayer src="/media/sample-30s.mp4" poster="/media/sample-cover.jpg" sticky="on" muted="on"]${para(14)}`);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const ready = (p) => p.waitForFunction(() => document.querySelector('hope-player')?.shadowRoot?.querySelector('video')?.readyState >= 2, null, { timeout: 20000 });
/** Plays to `t` muted, pauses, shows the controls. */
async function frameAt(p, t) {
    await ready(p);
    await p.evaluate(async (t) => {
        const el = document.querySelector('hope-player');
        const v = el.shadowRoot.querySelector('video');
        v.muted = true;
        await el.play();
        await new Promise((r) => setTimeout(r, 400));
        v.currentTime = t;
        await new Promise((r) => v.addEventListener('seeked', r, { once: true }));
        el.pause();
    }, t);
    const box = await p.locator('hope-player').boundingBox();
    await p.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
    await p.waitForTimeout(600);
}

// 1. Player on a post.
await page.goto(video.url);
await page.locator('hope-player').scrollIntoViewIfNeeded();
await frameAt(page, 9);
await page.evaluate(() => window.scrollTo(0, document.querySelector('hope-player').getBoundingClientRect().top + scrollY - 140));
await page.mouse.move(640, 420);
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, 'screenshot-1.png') });
// Player alone (2x) for the banner.
const shotCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
const shot = await shotCtx.newPage();
await shot.goto(video.url);
await shot.locator('hope-player').scrollIntoViewIfNeeded();
await frameAt(shot, 9);
const playerPng = await shot.locator('hope-player').screenshot();
await shotCtx.close();

// 2. Block settings in the editor.
await page.goto(`${BASE}/wp-login.php`);
await page.fill('#user_login', 'admin');
await page.fill('#user_pass', 'admin');
await page.click('#wp-submit');
await page.waitForURL(/wp-admin/);
await page.goto(`${BASE}/wp-admin/post-new.php`);
await page.waitForFunction(() => window.wp?.data?.select('core/block-editor') && window.wp.blocks.getBlockType('hopecoreplayer/player'), null, { timeout: 30000 });
await page.evaluate(() => {
    window.wp.data.dispatch('core/preferences')?.set('core/edit-post', 'welcomeGuide', false);
    window.wp.data.dispatch('core/editor').editPost({ title: 'Match highlights' });
});
await page.waitForFunction(
    () => {
        const be = window.wp.data.select('core/block-editor');
        const block = be.getBlocks().find((b) => b.name === 'hopecoreplayer/player');
        if (block) {
            window.wp.data.dispatch('core/block-editor').selectBlock(block.clientId);
            return true;
        }
        be.getBlocks().length ||
            window.wp.data.dispatch('core/block-editor').insertBlocks([
                window.wp.blocks.createBlock('core/paragraph', { content: 'The best moments of the match, with English and Turkish subtitles.' }),
                window.wp.blocks.createBlock('hopecoreplayer/player', { src: '/media/sample-30s.mp4', title: 'Match highlights', preload: 'auto' }),
            ]);
        return false;
    },
    null,
    { timeout: 20000, polling: 1000 }
);
await page.evaluate(() => window.wp.data.dispatch('core/edit-post')?.openGeneralSidebar?.('edit-post/block'));
await page.waitForTimeout(2500);
await page.screenshot({ path: join(out, 'screenshot-2.png') });

// 5. Settings → HopeCorePlayer.
await page.goto(`${BASE}/wp-admin/options-general.php?page=hopecoreplayer`);
await page.waitForTimeout(800);
await page.screenshot({ path: join(out, 'screenshot-5.png') });
await ctx.clearCookies();

// 3. Audio player.
await page.goto(audio.url);
await page.locator('hope-player').scrollIntoViewIfNeeded();
await frameAt(page, 12);
await page.evaluate(() => window.scrollTo(0, document.querySelector('hope-player').getBoundingClientRect().top + scrollY - 160));
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, 'screenshot-3.png') });

// 4. Sticky mini player while reading.
await page.goto(sticky.url);
await ready(page);
await page.evaluate(() => document.querySelector('hope-player').play());
await page.waitForTimeout(1500);
await page.evaluate(() => window.scrollTo(0, 1100));
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, 'screenshot-4.png') });
await ctx.close();

// Banners and icons.
const logo = `data:image/png;base64,${readFileSync(join(root, 'apps', 'docs', 'public', 'apple-touch-icon.png')).toString('base64')}`;
const player = `data:image/png;base64,${playerPng.toString('base64')}`;
const banner = (w, h) => `<!doctype html><html><head><style>
* { box-sizing: border-box; margin: 0; }
html, body { width: ${w}px; height: ${h}px; overflow: hidden; }
body { font-family: 'Segoe UI', system-ui, sans-serif; color: #f5f5f5; background: radial-gradient(120% 140% at 85% 50%, #12392d 0%, #0b1612 45%, #070908 100%); position: relative; }
.grid { position: absolute; inset: 0; background-image: linear-gradient(rgba(110,231,183,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(110,231,183,.06) 1px, transparent 1px); background-size: 26px 26px; mask-image: linear-gradient(90deg, transparent 0%, #000 55%); }
.left { position: absolute; left: 34px; top: 0; bottom: 0; display: flex; align-items: center; gap: 18px; }
.left img { width: 84px; height: 84px; filter: drop-shadow(0 6px 18px rgba(255, 200, 80, .25)); }
h1 { font-size: 32px; font-weight: 700; letter-spacing: -.5px; }
p { margin-top: 6px; font-size: 15px; color: #a7f3d0; }
.tags { margin-top: 12px; display: flex; gap: 6px; flex-wrap: wrap; max-width: 300px; }
.tags span { font-size: 11px; padding: 3px 8px; border-radius: 999px; border: 1px solid rgba(110,231,183,.35); color: #d1fae5; background: rgba(110,231,183,.08); }
.shot { position: absolute; right: 24px; top: 50%; width: 300px; transform: translateY(-50%) perspective(900px) rotateY(-9deg); border-radius: 10px; box-shadow: 0 18px 50px rgba(0,0,0,.6), 0 0 0 1px rgba(110,231,183,.25); }
</style></head><body><div class="grid"></div>
<div class="left"><img src="${logo}" alt=""><div><h1>HopeCorePlayer</h1><p>Video &amp; audio player with ads</p>
<div class="tags"><span>HLS</span><span>DASH</span><span>VAST / VMAP</span><span>Subtitles</span><span>Chromecast</span><span>Audio</span></div></div></div>
<img class="shot" src="${player}" alt=""></body></html>`;
const icon = `<!doctype html><html><head><style>
* { margin: 0; } html, body { width: 128px; height: 128px; overflow: hidden; }
body { display: grid; place-items: center; background: radial-gradient(circle at 50% 40%, #12392d 0%, #070908 75%); }
img { width: 104px; height: 104px; }
</style></head><body><img src="${logo}" alt=""></body></html>`;

async function render(html, w, h, scale, file) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
    const p = await c.newPage();
    await p.setContent(html, { waitUntil: 'load' });
    await p.screenshot({ path: join(out, file) });
    await c.close();
}
await render(banner(772, 250), 772, 250, 1, 'banner-772x250.png');
await render(banner(772, 250), 772, 250, 2, 'banner-1544x500.png');
await render(icon, 128, 128, 1, 'icon-128x128.png');
await render(icon, 128, 128, 2, 'icon-256x256.png');
await browser.close();

if (errors.length) console.warn(`page errors: ${errors.join(' | ')}`);
console.log(`→ ${out}`);
