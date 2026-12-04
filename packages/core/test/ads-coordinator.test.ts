import { fakeVideo } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AdsCoordinator, continuousPlayback, type AdsContext } from '../src/controllers/AdsCoordinator';
import { FeatureRegistry } from '../src/controllers/FeatureSlot';
import { PrerollGate } from '../src/plugins/ads/PrerollGate';
import type { HopePlayerOptions } from '../src/types';

test('continuousPlayback: playlist / story sıradakini kendiliğinden başlatıyorsa', () => {
    assert.equal(continuousPlayback({}), false);
    assert.equal(continuousPlayback({ playlist: { items: [] } } as HopePlayerOptions), true);
    assert.equal(continuousPlayback({ playlist: { items: [], autoplayNext: false } } as HopePlayerOptions), false);
    assert.equal(continuousPlayback({ story: { items: [] } } as HopePlayerOptions), true);
});

function setup() {
    const { v } = fakeVideo();
    const gate = new PrerollGate(v);
    let options: HopePlayerOptions = {};
    const ads = new AdsCoordinator({ video: v, gate, features: new FeatureRegistry(), options: () => options } as unknown as AdsContext);
    return { ads, gate, setOptions: (o: HopePlayerOptions) => (options = o) };
}

test('prepare: reklamsızken kapı kurulmaz; preroll beklenirken kurulur', () => {
    const t = setup();
    t.ads.prepare({});
    assert.equal(t.gate.isArmed, false);
    // Geri sayım varken IMA burada indirilmez (yalnızca kapı + bağlantı).
    t.ads.prepare({ ads: { adTagPreroll: 'https://ads.example/vast.xml' }, countdownScreen: { seconds: 3 } } as HopePlayerOptions);
    assert.equal(t.gate.isArmed, true);
    t.ads.teardown();
    assert.equal(t.gate.isArmed, false);
});

test('cancelWait: bekleme yokken oynat / duraklat yutulmaz', () => {
    const t = setup();
    assert.equal(t.ads.cancelWait(), false);
    assert.equal(t.ads.interceptPlay(), false);
});
