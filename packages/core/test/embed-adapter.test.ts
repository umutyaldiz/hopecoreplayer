import { sleep } from './_dom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachEmbed } from '../src/plugins/embed';
import { parseEmbed } from '../src/plugins/embed/parse';

type Events = Record<string, (e: unknown) => void>;

/** Sahte YouTube API'si (gerçek betik indirilmez). */
function fakeYT() {
    const calls: string[] = [];
    let last: { t: number; o: { events: Events } } | null = null;
    class Player {
        t = 0;
        o: { events: Events };
        constructor(_el: unknown, o: { events: Events }) {
            this.o = o;
            last = this;
            setTimeout(() => o.events.onReady!({}), 0);
        }
        playVideo() {
            calls.push('play');
            this.o.events.onStateChange!({ data: 1 });
        }
        pauseVideo() {
            calls.push('pause');
            this.o.events.onStateChange!({ data: 2 });
        }
        seekTo(t: number) {
            calls.push(`seek:${t}`);
            this.t = t;
        }
        setVolume(v: number) {
            calls.push(`vol:${v}`);
        }
        mute() {
            calls.push('mute');
        }
        unMute() {
            calls.push('unmute');
        }
        setPlaybackRate(r: number) {
            calls.push(`rate:${r}`);
        }
        getCurrentTime() {
            return this.t;
        }
        getDuration() {
            return 90;
        }
        getVideoLoadedFraction() {
            return 0.5;
        }
        getVolume() {
            return 100;
        }
        isMuted() {
            return false;
        }
        destroy() {
            calls.push('destroy');
        }
    }
    (window as unknown as { YT: unknown }).YT = { Player };
    return { calls, player: () => last! };
}

function mountVideo() {
    const wrap = document.createElement('div');
    const video = document.createElement('video');
    wrap.appendChild(video);
    document.body.appendChild(wrap);
    return { wrap, video };
}

test('video elemanı gömülü oynatıcıya yönlenir, kaldırınca eski haline döner', async () => {
    const { calls, player } = fakeYT();
    const { wrap, video } = mountVideo();
    const events: string[] = [];
    for (const e of ['loadedmetadata', 'play', 'playing', 'pause', 'seeking', 'seeked', 'volumechange', 'ratechange', 'ended']) video.addEventListener(e, () => events.push(e));

    const cleanup = attachEmbed(video, parseEmbed('https://youtu.be/dQw4w9WgXcQ?t=5')!);
    assert.ok(wrap.querySelector('.hp-embed'), 'iframe kabı videonun önünde');
    assert.equal(video.currentTime, 5, 'başlangıç adresteki t');
    void video.play(); // hazır olmadan
    await sleep(20);
    assert.equal(video.duration, 90);
    assert.ok(calls.includes('seek:5') && calls.includes('play'), calls.join(','));
    assert.equal(video.paused, false);

    video.currentTime = 40;
    assert.ok(calls.includes('seek:40'));
    assert.equal(video.seeking, true);
    player().o.events.onStateChange!({ data: 1 });
    assert.equal(video.seeking, false);

    video.volume = 0.3;
    video.muted = true;
    video.playbackRate = 2;
    assert.ok(calls.includes('vol:30') && calls.includes('mute') && calls.includes('rate:2'), calls.join(','));

    video.pause();
    assert.equal(video.paused, true);
    player().o.events.onStateChange!({ data: 0 });
    assert.equal(video.ended, true);
    for (const e of ['loadedmetadata', 'play', 'seeking', 'seeked', 'volumechange', 'ratechange', 'pause', 'ended']) assert.ok(events.includes(e), `${e} olayı`);

    cleanup();
    assert.ok(calls.includes('destroy'));
    assert.ok(!wrap.querySelector('.hp-embed'));
    assert.ok(!Object.getOwnPropertyNames(video).some((k) => ['currentTime', 'play', 'paused', 'duration'].includes(k)), 'kendi özellikleri silindi');
});

test('YouTube hatası video hatasına dönüşür, play reddedilir', async () => {
    const { player } = fakeYT();
    const { video } = mountVideo();
    let err = 0;
    video.addEventListener('error', () => err++);
    const cleanup = attachEmbed(video, parseEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ')!);
    await sleep(10);
    player().o.events.onError!({ data: 150 });
    assert.equal(err, 1);
    assert.equal(video.error?.code, 4);
    await assert.rejects(video.play());
    cleanup();
});

test('hazır olmadan kaldırılırsa sürücü yok edilir', async () => {
    const { calls } = fakeYT();
    const { video } = mountVideo();
    const cleanup = attachEmbed(video, parseEmbed('https://youtu.be/dQw4w9WgXcQ')!);
    cleanup();
    await sleep(20);
    assert.ok(!calls.includes('play'));
});

/** Sahte Vimeo SDK: play() ilk denemelerde reddedilebilir (iOS'ta sesli başlatma gibi). */
function fakeVimeo(rejectPlays: number) {
    const calls: string[] = [];
    let plays = 0;
    class Player {
        on() {}
        ready() {
            return Promise.resolve();
        }
        getDuration() {
            return 60;
        }
        getCurrentTime() {
            return Promise.resolve(0);
        }
        play() {
            calls.push('play');
            return plays++ < rejectPlays ? Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' })) : Promise.resolve();
        }
        pause() {
            return Promise.resolve();
        }
        setMuted(m: boolean) {
            calls.push(`muted:${m}`);
            return Promise.resolve(m);
        }
        setVolume() {
            return Promise.resolve(1);
        }
        setPlaybackRate() {
            return Promise.resolve(1);
        }
        setCurrentTime() {
            return Promise.resolve(0);
        }
        destroy() {
            return Promise.resolve();
        }
    }
    (window as unknown as { Vimeo: unknown }).Vimeo = { Player };
    return calls;
}

test('Vimeo: sesli başlatma engellenince sessiz başlar, o da olmazsa duraklatılmış görünür', async () => {
    const calls = fakeVimeo(1);
    const { video } = mountVideo();
    const warnings: string[] = [];
    video.addEventListener('hp-internal:embed-warning', (e) => warnings.push(String((e as CustomEvent).detail)));
    const cleanup = attachEmbed(video, parseEmbed('https://vimeo.com/76979871')!);
    await sleep(20);
    await video.play();
    await sleep(20);
    assert.equal(video.muted, true, 'sessize alındı');
    assert.ok(calls.includes('muted:true') && calls.filter((c) => c === 'play').length === 2, calls.join(','));
    assert.match(warnings.join('|'), /started muted/);
    cleanup();

    fakeVimeo(5);
    const second = mountVideo().video;
    const c2 = attachEmbed(second, parseEmbed('https://vimeo.com/76979871')!);
    await sleep(20);
    await second.play();
    await sleep(20);
    assert.equal(second.paused, true, 'oynatılamadı → duraklatılmış');
    c2();
});
