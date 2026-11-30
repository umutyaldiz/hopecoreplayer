import { sleep } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModal } from '../src/utils/modal';
import { ErrorLog } from '../src/debug/ErrorLog';

test('modal: diyalog dışı inert, diyalog kalkınca geri alınır', async () => {
    const root = document.createElement('div');
    const controls = document.createElement('div');
    const layer = document.createElement('div');
    const other = document.createElement('div');
    root.append(controls, layer);
    layer.appendChild(other);
    document.body.appendChild(root);
    const dialog = document.createElement('div');
    layer.appendChild(dialog);
    makeModal(dialog);
    assert.ok(controls.hasAttribute('inert') && other.hasAttribute('inert'));
    assert.ok(!dialog.hasAttribute('inert') && !layer.hasAttribute('inert'));
    dialog.remove();
    await sleep(10);
    assert.ok(!controls.hasAttribute('inert') && !other.hasAttribute('inert'), 'kendiliğinden geri alındı');
});

test('modal: önceden inert olan öğeye dokunulmaz', () => {
    const root = document.createElement('div');
    const already = document.createElement('div');
    already.setAttribute('inert', '');
    const dialog = document.createElement('div');
    root.append(already, dialog);
    document.body.appendChild(root);
    const release = makeModal(dialog);
    release();
    assert.ok(already.hasAttribute('inert'));
});

test('hata kaydı: tekrar eden hata tek satırda sayılır, en fazla 200 kayıt', () => {
    const log = new ErrorLog();
    let changes = 0;
    log.onChange = () => changes++;
    log.add({ source: 'stream', message: 'stall', details: { a: 1 } });
    log.add({ source: 'stream', message: 'stall', details: { a: 1 } });
    log.add({ source: 'stream', message: 'stall', details: { a: 2 } });
    assert.equal(log.entries.length, 2);
    assert.equal(log.entries[0]!.count, 2);
    assert.equal(changes, 3);
    for (let i = 0; i < 250; i++) log.add({ source: 'media', message: `e${i}` });
    assert.equal(log.entries.length, 200);
    assert.equal(log.entries[199]!.message, 'e249');
    log.clear();
    assert.equal(log.entries.length, 0);
});
