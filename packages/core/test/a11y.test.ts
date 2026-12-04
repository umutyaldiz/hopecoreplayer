import { fakeVideo } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A11yController, hostLabel } from '../src/controllers/A11yController';
import { FeatureSlot } from '../src/controllers/FeatureSlot';
import { createLocaleStrings } from '../src/i18n';

const tr = createLocaleStrings('tr');

test('hostLabel: kendi adımızı günceller, sayfanınkine dokunmaz', () => {
    assert.equal(hostLabel(null, null, false, tr), tr.videoPlayer);
    assert.equal(hostLabel(tr.videoPlayer, tr.videoPlayer, true, tr), tr.audioPlayer);
    assert.equal(hostLabel('Tanıtım filmi', tr.videoPlayer, false, tr), null);
});

function setup() {
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    const mount = document.createElement('div');
    root.append(mount);
    const { v } = fakeVideo();
    let audio = false;
    const c = new A11yController({
        host,
        root,
        video: v,
        i18n: tr,
        mount,
        isAdPlaying: () => false,
        audioMode: () => audio,
        slot: new FeatureSlot(),
        menu: () => ({ registerSubmenu: () => {}, unregisterSubmenu: () => {}, addQuickButton: () => {}, seekStep: () => 5 }),
    });
    return { c, host, mount, setAudio: (a: boolean) => (audio = a) };
}

test('syncLabel: rol + ad; ses modunda ad değişir; sayfanın adı korunur', () => {
    const t = setup();
    t.c.syncLabel();
    assert.equal(t.host.getAttribute('role'), 'group');
    assert.equal(t.host.getAttribute('aria-label'), tr.videoPlayer);
    t.setAudio(true);
    t.c.syncLabel();
    assert.equal(t.host.getAttribute('aria-label'), tr.audioPlayer);
    t.host.setAttribute('aria-label', 'Podcast');
    t.c.syncLabel();
    assert.equal(t.host.getAttribute('aria-label'), 'Podcast');
});

test('duyurular: odaklanmadan inmez, ilk etkileşimde kurulur, ayrılınca kalkar', async () => {
    const t = setup();
    t.c.connect();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(t.mount.childElementCount, 0);
    t.host.dispatchEvent(new Event('focusin', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(t.mount.childElementCount, 1);
    t.c.disconnect();
    assert.equal(t.mount.childElementCount, 0);
});
