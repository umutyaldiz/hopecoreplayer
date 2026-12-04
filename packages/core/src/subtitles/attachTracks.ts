import type { HopeSubtitleOption } from '../types';
import type { VttRegion } from './region';
import type { ParsedCue } from './vtt-parse';

export interface AttachedTrack {
    label: string;
    track: TextTrack;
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
    // Ayrıştırıcı ayrı parçada: dosyayla aynı anda iner.
    const parser = import('./vtt-parse');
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
    const { parseVtt, applyCueSettings } = await parser;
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
