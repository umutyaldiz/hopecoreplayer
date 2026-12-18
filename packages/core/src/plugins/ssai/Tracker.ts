// SVTA takip olayları: ad, çeyrek ve offset zamanlaması, makrolar, gizlilik; her olay `hp:adtracking` da yayınlar.
import type { SsaiAdInfo, SsaiTrackingDetail, SsaiTrackingEvent } from '../../types';

/** Her gerçekleştiğinde yeniden gönderilen olaylar (VAST). */
const REPEATABLE = new Set(['pause', 'resume', 'mute', 'unmute', 'clickTracking', 'fullscreen', 'exitFullscreen', 'playerExpand', 'playerCollapse', 'rewind']);
const QUARTILES: Array<[number, string]> = [
    [0.25, 'firstQuartile'],
    [0.5, 'midpoint'],
    [0.75, 'thirdQuartile'],
];

export interface BeaconSink {
    /** Piksel gönderilsin mi (seçenek + reklam onayı). */
    enabled(): boolean;
    /** `beforeBeacon` kancası. */
    rewrite(url: string, detail: Omit<SsaiTrackingDetail, 'urls'>): string | false;
    emit(detail: SsaiTrackingDetail): void;
    /** İçeriğin oynatma konumu ([CONTENTPLAYHEAD]). */
    contentTime(): number;
}

const hms = (s: number): string => {
    const t = Math.max(0, s);
    const p = (n: number, w = 2): string => String(Math.floor(n)).padStart(w, '0');
    return `${p(t / 3600)}:${p((t % 3600) / 60)}:${p(t % 60)}.${p((t % 1) * 1000, 3)}`;
};

/** IAB VAST 4 makroları; bilinmeyenler olduğu gibi kalır. */
export function fillMacros(url: string, v: { adTime: number; contentTime: number; errorCode?: number }): string {
    return url.replace(/\[([A-Z_]+)\]/g, (m, key: string) => {
        switch (key) {
            case 'TIMESTAMP':
                return encodeURIComponent(new Date().toISOString());
            case 'CACHEBUSTING':
                return String(Math.floor(1e7 + Math.random() * 9e7));
            case 'ADPLAYHEAD':
                return encodeURIComponent(hms(v.adTime));
            case 'CONTENTPLAYHEAD':
            case 'MEDIAPLAYHEAD':
                return encodeURIComponent(hms(v.contentTime));
            case 'ERRORCODE':
                return String(v.errorCode ?? 900);
            default:
                return m;
        }
    });
}

/** Bir reklamın (slot) ya da reklam arasının (pod) takibi. Gönderilen olaylar tekrar gönderilmez (DVR'da geri dönünce). */
export class Tracker {
    private events: SsaiTrackingEvent[] = [];
    private readonly sent = new Set<SsaiTrackingEvent>();
    /** Gerçekleşmiş olay adları — `$remote` listesi sonradan gelirse kaçanlar gönderilir. */
    private readonly happened = new Set<string>();
    private elapsed = 0;

    constructor(
        private readonly level: 'slot' | 'pod',
        private readonly ad: () => SsaiAdInfo,
        private readonly sink: BeaconSink,
        events: SsaiTrackingEvent[] = []
    ) {
        this.events = events;
    }

    /** Olay listesi geldi / değişti (`$remote.tracking`). */
    setEvents(events: SsaiTrackingEvent[]): void {
        this.events = events;
        for (const e of events) {
            if (e.offset != null ? this.elapsed >= e.offset : this.happened.has(e.type) && !REPEATABLE.has(e.type)) this.send(e.type, [e], undefined, true);
        }
    }

    has(name: string): boolean {
        return this.happened.has(name);
    }

    /** Adı verilen olay (zamanlamasız olanlar). */
    fire(name: string, errorCode?: number): void {
        const repeat = REPEATABLE.has(name);
        if (this.happened.has(name) && !repeat) return;
        this.happened.add(name);
        this.send(
            name,
            this.events.filter((e) => e.type === name && e.offset == null && (repeat || !this.sent.has(e))),
            errorCode
        );
    }

    /** Oynatma ilerledi: çeyrekler ve `offset`'li olaylar. */
    progress(elapsed: number, duration: number | null): void {
        this.elapsed = Math.max(this.elapsed, elapsed);
        if (duration && duration > 0) for (const [at, name] of QUARTILES) if (elapsed >= duration * at) this.fire(name);
        const due = this.events.filter((e) => e.offset != null && elapsed >= e.offset && !this.sent.has(e));
        for (const e of due) this.send(e.type, [e]);
    }

    /** `late`: olay zaten yayınlandı, yalnızca pikseller gider. */
    private send(name: string, events: SsaiTrackingEvent[], errorCode?: number, late = false): void {
        const ad = this.ad();
        const base = { event: name, level: this.level, ad };
        const urls: string[] = [];
        const on = this.sink.enabled();
        for (const e of events) {
            this.sent.add(e);
            if (!on) continue;
            for (const raw of e.urls) {
                const filled = fillMacros(raw, { adTime: this.elapsed, contentTime: this.sink.contentTime(), errorCode });
                const url = this.sink.rewrite(filled, base);
                if (url === false) continue;
                urls.push(url);
                const img = new Image();
                img.referrerPolicy = 'no-referrer-when-downgrade';
                img.src = url;
            }
        }
        if (!late) this.sink.emit({ ...base, urls });
    }
}
