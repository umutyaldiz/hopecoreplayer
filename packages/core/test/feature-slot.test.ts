import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FeatureRegistry, FeatureSlot } from '../src/controllers/FeatureSlot';

class Fake {
    destroyed = false;
    labels = 0;
    opts: string;
    constructor(opts: string) {
        this.opts = opts;
    }
    destroy(): void {
        this.destroyed = true;
    }
    refreshLabels(): void {
        this.labels++;
    }
    update(opts: string): void {
        this.opts = opts;
    }
}

const load = async (): Promise<typeof Fake> => Fake;

test('keyed: aynı anahtar yeniden kurmaz, değişen kurar, boş kaldırır', async () => {
    const slot = new FeatureSlot<Fake>();
    let same = 0;
    await slot.keyed('a', load, (F) => new F('a'), () => same++);
    const first = slot.instance!;
    await slot.keyed('a', load, (F) => new F('a'), () => same++);
    assert.equal(slot.instance, first);
    assert.equal(same, 1);
    await slot.keyed('b', load, (F) => new F('b'));
    assert.equal(first.destroyed, true);
    assert.equal(slot.instance?.opts, 'b');
    await slot.keyed('', load, (F) => new F(''));
    assert.equal(slot.instance, null);
});

test('keyed: parça inerken anahtar değişirse eski kurulum yapılmaz', async () => {
    const slot = new FeatureSlot<Fake>();
    const created: string[] = [];
    const a = slot.keyed('a', load, (F) => (created.push('a'), new F('a')));
    const b = slot.keyed('b', load, (F) => (created.push('b'), new F('b')));
    await Promise.all([a, b]);
    assert.deepEqual(created, ['b']);
    // Kaldırıldı → anahtar sıfırlanır, aynı anahtar yeniden kurar (DOM'da taşınma).
    slot.destroy();
    await slot.keyed('b', load, (F) => new F('b'));
    assert.ok(slot.instance);
});

test('persistent: bir kez kurar, günceller; kapanınca ve yükleme sırasında kapanırsa kurmaz', async () => {
    const slot = new FeatureSlot<Fake>();
    let creates = 0;
    const create = (F: typeof Fake): Fake => (creates++, new F('x'));
    await slot.persistent(true, load, create, (f) => f.update('y'));
    await slot.persistent(true, load, create, (f) => f.update('y'));
    assert.equal(creates, 1);
    assert.equal(slot.instance?.opts, 'y');
    const inst = slot.instance!;
    await slot.persistent(false, load, create, () => {});
    assert.equal(inst.destroyed, true);
    assert.equal(slot.instance, null);
    const pending = slot.persistent(true, load, create, () => {});
    await slot.persistent(false, load, create, () => {});
    await pending;
    assert.equal(slot.instance, null);
    assert.equal(creates, 1);
});

test('FeatureRegistry: dil yenileme ve toplu kaldırma', async () => {
    const reg = new FeatureRegistry();
    const a = reg.slot<Fake>();
    const b = reg.slot<Fake>();
    await a.keyed('k', load, (F) => new F('a'));
    reg.refreshLabels();
    assert.equal(a.instance?.labels, 1);
    assert.equal(b.instance, null);
    const inst = a.instance!;
    reg.destroy();
    assert.equal(inst.destroyed, true);
    assert.equal(a.instance, null);
});
