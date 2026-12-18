// SVTA 2053 Ad Creative Signaling: zarf → pod / slot / takip olayları (yalnızca oynatma ve ölçüm için gerekenler).
import type { SsaiPod, SsaiSlot, SsaiTrackingEvent } from '../../types';

/** DATERANGE özniteliği ve asset list anahtarı. */
export const SVTA_KEY = 'X-AD-CREATIVE-SIGNALING';
/** Gömülü (stitched) reklam arası DATERANGE sınıfı. */
export const SVTA_CLASS = 'urn:svta:advertising-wg:ad-creative-signaling';

type Remote = SsaiSlot['$remote'];

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function trackingEvent(v: unknown): SsaiTrackingEvent | null {
    if (!isObj(v) || typeof v.type !== 'string' || !Array.isArray(v.urls) || !v.urls.every((u) => typeof u === 'string')) return null;
    if (v.offset != null && !isTime(v.offset)) return null;
    return { type: v.type, urls: v.urls as string[], ...(v.offset != null ? { offset: v.offset as number } : {}) };
}

/** Geçersiz olay listesi → null (tüm zarf reddedilir); yoksa boş liste. */
function trackingList(v: unknown): SsaiTrackingEvent[] | null {
    if (v == null) return [];
    if (!Array.isArray(v)) return null;
    const out = v.map(trackingEvent);
    return out.every(Boolean) ? (out as SsaiTrackingEvent[]) : null;
}

function remote(v: unknown, allowed: boolean): Remote | null | undefined {
    if (v == null) return undefined;
    if (!allowed || !isObj(v) || !Object.values(v).every((x) => typeof x === 'string')) return null;
    return v as Remote;
}

export function parseSlot(v: unknown, remoteFields = false): SsaiSlot | null {
    if (!isObj(v) || !isTime(v.start) || !isTime(v.duration) || !(v.duration > 0)) return null;
    // Eşzamanlı (layoutOptions) slotlar ekranda içerikle birlikte gösterilir — desteklenmiyor.
    if (v.layoutOptions != null || (v.type != null && v.type !== 'linear')) return null;
    if (v.id != null && typeof v.id !== 'string') return null;
    if (v.skipOffset != null && !isTime(v.skipOffset)) return null;
    if (v.clickThrough != null && typeof v.clickThrough !== 'string') return null;
    const tracking = trackingList(v.tracking);
    const $remote = remote(v.$remote, remoteFields);
    if (!tracking || $remote === null) return null;
    const ids = Array.isArray(v.identifiers) ? v.identifiers.filter((x): x is { scheme: string; value: string } => isObj(x) && typeof x.scheme === 'string' && typeof x.value === 'string') : [];
    return {
        ...(v.id != null ? { id: v.id as string } : {}),
        type: 'linear',
        start: v.start,
        duration: v.duration,
        identifiers: ids,
        tracking,
        ...(v.skipOffset != null ? { skipOffset: v.skipOffset as number } : {}),
        ...(v.clickThrough ? { clickThrough: v.clickThrough as string } : {}),
        ...($remote ? { $remote } : {}),
    };
}

export function parsePod(v: unknown, remoteFields = false): SsaiPod | null {
    if (!isObj(v) || !isTime(v.duration) || !(v.duration > 0)) return null;
    if (v.id != null && typeof v.id !== 'string') return null;
    if (v.start != null && !isTime(v.start)) return null;
    if (v.slots != null && !Array.isArray(v.slots)) return null;
    const slots = ((v.slots as unknown[] | undefined) ?? []).map((s) => parseSlot(s, remoteFields));
    const tracking = trackingList(v.tracking);
    const $remote = remote(v.$remote, remoteFields);
    if (!slots.every(Boolean) || !tracking || $remote === null) return null;
    return {
        ...(v.id != null ? { id: v.id as string } : {}),
        ...(v.start != null ? { start: v.start as number } : {}),
        duration: v.duration,
        slots: slots as SsaiSlot[],
        tracking,
        ...($remote ? { $remote } : {}),
    };
}

/** DATERANGE değeri base64 JSON; asset list'te nesne. Bozuksa null. */
export function decodeSignal(value: unknown): unknown {
    if (isObj(value)) return value;
    if (typeof value !== 'string' || !value.trim()) return null;
    const text = value.trim();
    try {
        const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
        return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    } catch {
        try {
            // Bazı paketleyiciler JSON'u base64'süz yazar.
            return JSON.parse(text);
        } catch {
            return null;
        }
    }
}

/** Zarf doğrulaması: yük dizisi ve tür; bilinmeyen özellik bayrağı varsa zarf yok sayılır (SVTA 2053-1). */
function envelope(data: unknown, expected?: 'pod' | 'slot' | 'trackingEvent'): { type: string; payload: unknown[]; remoteFields: boolean } | null {
    if (!isObj(data) || !Array.isArray(data.payload) || !data.payload.length) return null;
    const type = typeof data.type === 'string' ? data.type : expected === 'trackingEvent' ? 'trackingEvent' : 'slot';
    if (expected && type !== expected) return null;
    const features = isObj(data.features) ? data.features : {};
    if (Object.entries(features).some(([k, on]) => on && k !== 'remoteFields')) return null;
    return { type, payload: data.payload, remoteFields: !!features.remoteFields };
}

/** Zarf → pod'lar. `slot` zarfı tek pod olur (süresi slotlardan ya da `fallbackDuration`'dan). */
export function podsFromSignal(data: unknown, fallbackDuration: number | null = null): SsaiPod[] {
    const env = envelope(data);
    if (!env) return [];
    if (env.type === 'pod') {
        const pods = env.payload.map((p) => parsePod(p, env.remoteFields));
        return pods.every(Boolean) ? (pods as SsaiPod[]) : [];
    }
    if (env.type !== 'slot') return [];
    const slots = env.payload.map((s) => parseSlot(s, env.remoteFields));
    if (!slots.every(Boolean)) return [];
    const end = Math.max(...(slots as SsaiSlot[]).map((s) => s.start + s.duration));
    return [{ duration: fallbackDuration && fallbackDuration > 0 ? Math.max(fallbackDuration, end) : end, slots: slots as SsaiSlot[] }];
}

/** Asset list'teki tek reklamın zarfı (tek slot). */
export function slotFromSignal(data: unknown): SsaiSlot | null {
    const env = envelope(data, 'slot');
    return env && env.payload.length === 1 ? parseSlot(env.payload[0], env.remoteFields) : null;
}

/** `$remote.tracking` yanıtı. */
export function trackingFromSignal(data: unknown): SsaiTrackingEvent[] | null {
    const env = envelope(data, 'trackingEvent');
    if (!env) return null;
    const list = env.payload.map(trackingEvent);
    return list.every(Boolean) ? (list as SsaiTrackingEvent[]) : null;
}

/** `$remote.slots` yanıtı. */
export function slotsFromSignal(data: unknown): SsaiSlot[] | null {
    const env = envelope(data, 'slot');
    if (!env) return null;
    const slots = env.payload.map((s) => parseSlot(s, env.remoteFields));
    return slots.every(Boolean) ? (slots as SsaiSlot[]) : null;
}
