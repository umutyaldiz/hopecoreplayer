// WebVTT ayrıştırıcı — yalnızca altyazı dosyası yüklenince iner (attachTracks).
import { parseRegion, type VttRegion } from './region';

export interface ParsedCue {
    id?: string;
    start: number;
    end: number;
    settings: string;
    text: string;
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
export function applyCueSettings(cue: VTTCue, settings: string, regions: Map<string, VttRegion>): VttRegion | null {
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
