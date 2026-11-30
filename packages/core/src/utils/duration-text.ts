import { formatTime } from './format-time';

type DurationFormatter = { format(d: Record<string, number>): string };
const cache = new Map<string, (parts: Record<string, number>) => string>();

/** Dile göre biçimleyici: Intl.DurationFormat, yoksa birim biçimli sayılar. */
function formatter(lang: string, zero: boolean): (parts: Record<string, number>) => string {
    const key = `${lang}|${zero}`;
    let fn = cache.get(key);
    if (fn) return fn;
    try {
        const DF = (Intl as unknown as { DurationFormat?: new (l: string, o: object) => DurationFormatter }).DurationFormat;
        if (DF) {
            const df = new DF(lang, zero ? { style: 'long', secondsDisplay: 'always' } : { style: 'long' });
            fn = (p) => df.format(p);
        } else {
            const unit = (u: string): Intl.NumberFormat => new Intl.NumberFormat(lang, { style: 'unit', unit: u, unitDisplay: 'long' });
            const nf = { hours: unit('hour'), minutes: unit('minute'), seconds: unit('second') };
            fn = (p) =>
                (Object.keys(nf) as (keyof typeof nf)[])
                    .filter((k) => p[k] !== undefined)
                    .map((k) => nf[k].format(p[k]!))
                    .join(' ');
        }
    } catch {
        fn = (p) => formatTime((p.hours ?? 0) * 3600 + (p.minutes ?? 0) * 60 + (p.seconds ?? 0));
    }
    cache.set(key, fn);
    return fn;
}

/** 65 → "1 dakika 5 saniye" (dile göre); 0 → "0 saniye". */
export function durationText(seconds: number, lang: string): string {
    const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const parts: Record<string, number> = {};
    if (hours) parts.hours = hours;
    if (minutes) parts.minutes = minutes;
    if (secs || !total) parts.seconds = secs;
    return formatter(lang, !total)(parts);
}

/** 0.5 → "%50" / "50%" (dile göre). */
export function percentText(ratio: number, lang: string): string {
    try {
        return new Intl.NumberFormat(lang, { style: 'percent' }).format(ratio);
    } catch {
        return `${Math.round(ratio * 100)}%`;
    }
}
