import type { HopeSubtitleOption } from '../types';
import { parseRegion, type VttRegion } from './region';

export interface AttachedTrack {
    label: string;
    track: TextTrack;
}

interface ParsedCue {
    id?: string;
    start: number;
    end: number;
    settings: string;
    text: string;
}

/** Havuz kapsamı: `options.subtitles` izleri ile yayının (HLS manifest / CEA-608) izleri birbirini temizlemesin. */
export type TrackScope = 'options' | 'stream';

/** addTextTrack ile eklenen izler kaldırılamıyor — video başına havuz; aynı kapsam+tür+label+dil tekrar kullanılır. */
const pools = new WeakMap<HTMLVideoElement, Map<string, TextTrack>>();
/** Bizim oluşturduğumuz izler — tarayıcının kendi (native HLS in-band) izlerinden ayırmak için. */
const ownTracks = new WeakSet<TextTrack>();
/** Her attach'te artar — önceki kaynağın geç gelen fetch'i yeni izlere cue eklemesin. */
const generations = new WeakMap<HTMLVideoElement, number>();

/** `options.subtitles` izlerinin ayrıştırılmış cue'ları — iz kapalıyken de (transkript) okunabilsin. */
const parsedCues = new WeakMap<TextTrack, ParsedCue[]>();
/** Dosyadaki STYLE blokları (ham CSS) — CaptionRenderer güvenli hale getirip uygular. */
const trackStyles = new WeakMap<TextTrack, string[]>();
/** Cue → bölge (REGION); tarayıcının VTTRegion desteğinden bağımsız. */
const cueRegions = new WeakMap<TextTrackCue, VttRegion>();

/** Dosyadan yüklenen iz mi — konum / STYLE / REGION yalnızca bunlarda bizde çizilir. */
export function isFileTrack(track: TextTrack): boolean {
    return parsedCues.has(track);
}

export function trackStyleBlocks(track: TextTrack): string[] {
    return trackStyles.get(track) ?? [];
}

export function cueRegion(cue: TextTrackCue): VttRegion | null {
    return cueRegions.get(cue) ?? null;
}

/** İzin cue'ları: dosyadan yüklendiyse hep, yayın iziyse yalnızca açıkken (kapalı izde tarayıcı null döner). */
export function trackCues(track: TextTrack): { start: number; end: number; text: string }[] | null {
    const parsed = parsedCues.get(track);
    if (parsed) return parsed;
    const list = track.cues;
    if (!list) return null;
    return Array.from(list, (c) => ({ start: c.startTime, end: c.endTime, text: (c as VTTCue).text ?? '' }));
}

export function isPooledTrack(track: TextTrack): boolean {
    return ownTracks.has(track);
}

/** Havuzdan iz al (yoksa oluştur) — kapalı ve boş döner. */
export function pooledTrack(video: HTMLVideoElement, scope: TrackScope, kind: TextTrackKind, label: string, lang: string): TextTrack {
    let pool = pools.get(video);
    if (!pool) pools.set(video, (pool = new Map()));
    const key = `${scope}\u0000${kind}\u0000${label}\u0000${lang}`;
    let track = pool.get(key);
    if (!track) {
        track = video.addTextTrack(kind, label, lang);
        ownTracks.add(track);
        pool.set(key, track);
    }
    return track;
}

/** Bir kapsamdaki tüm havuz izlerini kapatıp boşaltır. */
export function clearPooledTracks(video: HTMLVideoElement, scope: TrackScope): void {
    for (const [key, track] of pools.get(video) ?? []) {
        if (!key.startsWith(`${scope}\u0000`)) continue;
        parsedCues.delete(track);
        trackStyles.delete(track);
        // Kapalı izde track.cues null döner — boşaltmak için geçici olarak hidden.
        track.mode = 'hidden';
        for (const cue of Array.from(track.cues ?? [])) track.removeCue(cue);
        track.mode = 'disabled';
    }
}

/**
 * Altyazıları <track> elementi yerine VTT'yi kendimiz indirip addTextTrack + VTTCue ile ekliyoruz.
 * iOS WebKit <track>'leri "out-of-band" iz olarak AVFoundation'a veriyor ve bu, geçerli bir VTT'de bile
 * videonun tamamını MEDIA_ERR_SRC_NOT_SUPPORTED (kod 4) ile düşürebiliyor. Mode 'hidden' — cue'lar akar
 * ama tarayıcı çizmez (CaptionRenderer çizer).
 */
export function attachSubtitleTracks(video: HTMLVideoElement, subtitles: HopeSubtitleOption[]): AttachedTrack[] {
    clearSubtitleTracks(video);
    const generation = generations.get(video)!;
    const attached: AttachedTrack[] = [];
    for (const sub of subtitles) {
        const track = pooledTrack(video, 'options', 'subtitles', sub.label, sub.srclang);
        track.mode = sub.default ? 'hidden' : 'disabled';
        attached.push({ label: sub.label, track });
        void loadCues(video, track, sub.src, generation);
    }
    return attached;
}

/** `options.subtitles` izlerini kapatıp boşaltır (altyazısız kaynağa geçiş). */
export function clearSubtitleTracks(video: HTMLVideoElement): void {
    generations.set(video, (generations.get(video) ?? 0) + 1);
    clearPooledTracks(video, 'options');
}

/** Yalnızca seçilen track'i 'hidden' yapar, diğerlerini kapatır (null = hepsini kapat). */
export function selectSubtitleTrack(tracks: AttachedTrack[], label: string | null): TextTrack | null {
    let active: TextTrack | null = null;
    for (const { label: trackLabel, track } of tracks) {
        const isActive = trackLabel === label;
        track.mode = isActive ? 'hidden' : 'disabled';
        if (isActive) active = track;
    }
    return active;
}

async function loadCues(video: HTMLVideoElement, track: TextTrack, src: string, generation: number): Promise<void> {
    let text: string;
    try {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        text = await res.text();
    } catch (err) {
        console.warn('[HopePlayer] altyazı yüklenemedi:', src, err);
        // Player'ın hata kaydına (hata ayıklama penceresi) — video shadow DOM içinde, olay dışarı sızmaz.
        video.dispatchEvent(new CustomEvent('hp-internal:subtitle-error', { detail: { src, message: String(err) } }));
        return;
    }
    if (generations.get(video) !== generation || typeof VTTCue !== 'function') return;
    const { cues, styles, regions } = parseVtt(text);
    parsedCues.set(track, cues);
    trackStyles.set(track, styles);
    for (const c of cues) {
        const cue = new VTTCue(c.start, c.end, c.text);
        if (c.id) cue.id = c.id;
        const region = applyCueSettings(cue, c.settings, regions);
        if (region) cueRegions.set(cue, region);
        track.addCue(cue);
    }
    video.dispatchEvent(new CustomEvent('hp-internal:subtitle-loaded'));
}

const TIMESTAMP = '(?:\\d+:)?\\d{1,2}:\\d{2}(?:[.,]\\d{1,3})?';
const TIMING_LINE = new RegExp(`^(${TIMESTAMP})\\s+-->\\s+(${TIMESTAMP})(.*)$`);

function toSeconds(value: string): number {
    return value
        .replace(',', '.')
        .split(':')
        .reduce((acc, part) => acc * 60 + Number(part), 0);
}

/** Cue'lar + STYLE blokları + REGION tanımları (yalnızca ilk cue'dan önceki STYLE / REGION geçerli). */
export function parseVtt(text: string): { cues: ParsedCue[]; styles: string[]; regions: Map<string, VttRegion> } {
    const cues: ParsedCue[] = [];
    const styles: string[] = [];
    const regions = new Map<string, VttRegion>();
    const blocks = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
    let inStyle = false;
    for (const block of blocks) {
        const lines = block.split('\n');
        const timingIndex = lines.findIndex((l) => l.includes('-->'));
        if (timingIndex < 0) {
            const head = lines[0]!.trim();
            const isStyle = /^STYLE\s*$/.test(head);
            // Esnek: STYLE içindeki boş satırdan sonra gelen CSS kuralları da aynı bloğa sayılır.
            if (!cues.length && (isStyle || (inStyle && /[{}]|^\/\*/.test(block) && !/^(REGION|NOTE)\b/.test(head)))) {
                styles.push(isStyle ? lines.slice(1).join('\n') : block);
                inStyle = true;
                continue;
            }
            inStyle = false;
            if (!cues.length && /^REGION\s*$/.test(head)) {
                const r = parseRegion(lines.join(' '));
                if (r) regions.set(r.id, r);
            }
            continue;
        }
        const m = TIMING_LINE.exec(lines[timingIndex]!.trim());
        if (!m) continue;
        const body = lines.slice(timingIndex + 1).join('\n').replace(/\n+$/, '');
        if (!body.trim()) continue;
        const id = timingIndex > 0 ? lines[timingIndex - 1]!.trim() : '';
        cues.push({ ...(id ? { id } : {}), start: toSeconds(m[1]!), end: toSeconds(m[2]!), settings: m[3]!.trim(), text: body });
    }
    return { cues, styles, regions };
}

/** "line:-2 position:50%,line-left align:center region:id" gibi cue ayarları — geçersiz değerler yok sayılır. */
function applyCueSettings(cue: VTTCue, settings: string, regions: Map<string, VttRegion>): VttRegion | null {
    let region: VttRegion | null = null;
    for (const token of settings.split(/\s+/)) {
        const i = token.indexOf(':');
        if (i <= 0) continue;
        const key = token.slice(0, i);
        const [value, extra] = token.slice(i + 1).split(',');
        if (!value) continue;
        try {
            if (key === 'align') cue.align = value as AlignSetting;
            else if (key === 'vertical') cue.vertical = value as DirectionSetting;
            else if (key === 'size') cue.size = parseFloat(value);
            else if (key === 'region') region = regions.get(value) ?? null;
            else if (key === 'position') {
                cue.position = parseFloat(value);
                if (extra) cue.positionAlign = extra as PositionAlignSetting;
            } else if (key === 'line') {
                cue.snapToLines = !value.endsWith('%');
                cue.line = parseFloat(value);
                if (extra) cue.lineAlign = extra as LineAlignSetting;
            }
        } catch {
            // Desteklenmeyen ayar — cue ayarsız gösterilir.
        }
    }
    // WebVTT: line / size / vertical verilmiş cue bölgeye girmez.
    if (region && (cue.line !== 'auto' || cue.size !== 100 || cue.vertical)) region = null;
    return region;
}
