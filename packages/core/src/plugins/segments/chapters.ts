import type { SegmentItem } from '../../types';

/** "01:02:03.500" / "02:03.5" / "75" → saniye. */
function toSeconds(v: unknown): number {
    if (typeof v === 'number') return v;
    if (typeof v !== 'string') return NaN;
    const parts = v.trim().split(':').map(Number);
    return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** WebVTT bölüm dosyası: her ipucu bir bölüm, metni bölüm adı. */
export function parseVttChapters(text: string): SegmentItem[] {
    const out: SegmentItem[] = [];
    const blocks = text.replace(/\r\n?/g, '\n').split(/\n{2,}/);
    for (const block of blocks) {
        const lines = block.split('\n');
        const i = lines.findIndex((l) => l.includes('-->'));
        if (i < 0) continue;
        const [a, b] = lines[i]!.split('-->');
        const start = toSeconds(a);
        const end = toSeconds(b!.trim().split(/\s+/)[0]);
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
        const title = lines
            .slice(i + 1)
            .join(' ')
            .replace(/<[^>]*>/g, '')
            .trim();
        out.push({ start, end, text: title || undefined });
    }
    return out;
}

type Json = Record<string, unknown>;

/** Podcast JSON (`{ chapters: [{ startTime, endTime?, title }] }`), Apple HLS bölüm JSON'u (`[{ "start-time", duration, titles }]`) ya da `[{ start, end, text }]`. */
export function parseJsonChapters(data: unknown, lang?: string): SegmentItem[] {
    const list = (Array.isArray(data) ? data : Array.isArray((data as Json)?.chapters) ? (data as Json).chapters : []) as Json[];
    const items = list
        .map((c) => {
            const start = toSeconds(c.startTime ?? c['start-time'] ?? c.start);
            const duration = toSeconds(c.duration);
            const end = toSeconds(c.endTime ?? c.end ?? (Number.isFinite(duration) ? start + duration : NaN));
            const titles = Array.isArray(c.titles) ? (c.titles as Json[]) : [];
            const title = (titles.find((t) => lang && String(t.language ?? '').startsWith(lang)) ?? titles[0])?.title ?? c.title ?? c.text;
            if (c.toc === false || !Number.isFinite(start)) return null;
            return { start, end, text: typeof title === 'string' && title.trim() ? title.trim() : undefined };
        })
        .filter((c): c is { start: number; end: number; text: string | undefined } => c !== null)
        .sort((a, b) => a.start - b.start);
    // Bitişi verilmeyen bölüm bir sonrakinin başında biter; sonuncusu videonun sonuna uzar (Segments tamamlar).
    return items.map((c, i) => ({ start: c.start, end: Number.isFinite(c.end) && c.end > c.start ? c.end : (items[i + 1]?.start ?? Infinity), text: c.text }));
}

/** Bölüm dosyasını indirip çözer (VTT ya da JSON — içerikten anlaşılır). */
export async function loadChapters(src: string, lang?: string, signal?: AbortSignal): Promise<SegmentItem[]> {
    const res = await fetch(src, { signal });
    if (!res.ok) throw new Error(`chapters ${res.status}`);
    const text = await res.text();
    if (/^﻿?WEBVTT/.test(text)) return parseVttChapters(text);
    return parseJsonChapters(JSON.parse(text), lang);
}
