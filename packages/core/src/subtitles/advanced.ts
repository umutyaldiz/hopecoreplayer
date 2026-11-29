// WebVTT çizimi (ayrı parça — dosyadan altyazı açılınca iner): STYLE, konumlu cue'lar, REGION, karaoke.
import css from './cue-layout.css?inline';
import { adoptStyle } from '../utils/plugin-style';
import { cueRegion } from './attachTracks';
import { compileCueStyles, cueToFragment, markTimed } from './vtt';
import type { VttRegion } from './region';

export { compileCueStyles, markTimed };

export interface CueBox {
    el: HTMLElement;
    cue: VTTCue;
    region: VttRegion | null;
}

export interface Rect {
    left: number;
    top: number;
    width: number;
    height: number;
}

const LINE_HEIGHT = 1.4;

export function installCueStyles(layer: HTMLElement): void {
    adoptStyle(layer, 'cue-layout', css);
}

/** Konum ayarı olan cue ayrı kutuda çizilir; ayarsızlar sürüklenebilir balonda kalır. */
function isPositioned(cue: VTTCue): boolean {
    return cue.line !== 'auto' || cue.position !== 'auto' || cue.size !== 100 || !!cue.vertical || (cue.align !== 'center' && (cue.align as string) !== 'middle');
}

function textAlign(align: AlignSetting): string {
    return align === 'start' || align === 'left' ? 'left' : align === 'end' || align === 'right' ? 'right' : 'center';
}

function alignOffset(align: LineAlignSetting | undefined, size: number): number {
    return align === 'center' ? size / 2 : align === 'end' ? size : 0;
}

/** WebVTT: kutunun satır yönündeki başlangıcı ve genişliği (%), position / positionAlign / size'dan. */
function inlineBox(cue: VTTCue): { start: number; size: number } {
    const a = cue.align;
    let pa = (cue as VTTCue & { positionAlign?: string }).positionAlign ?? 'auto';
    if (pa === 'auto') pa = a === 'left' || a === 'start' ? 'line-left' : a === 'right' || a === 'end' ? 'line-right' : 'center';
    const pos = cue.position === 'auto' ? (pa === 'line-left' ? 0 : pa === 'line-right' ? 100 : 50) : Number(cue.position);
    const max = pa === 'line-left' ? 100 - pos : pa === 'line-right' ? pos : Math.min(pos, 100 - pos) * 2;
    const size = Math.max(0, Math.min(Number(cue.size) || 100, max));
    const start = pa === 'line-left' ? pos : pa === 'line-right' ? pos - size : pos - size / 2;
    return { start, size };
}

function cueEl(cue: VTTCue): { el: HTMLSpanElement; timed: boolean } {
    const el = document.createElement('span');
    el.className = 'hp-cue';
    if (cue.id) el.dataset.cueId = cue.id;
    const { fragment, timed } = cueToFragment(cue.text ?? '');
    el.appendChild(fragment);
    return { el, timed };
}

/** Etkin cue'ları kurar: konumsuzlar balona, konumlular ve bölgeler katmana. */
export function buildCues(cues: VTTCue[], layer: HTMLElement, bubble: HTMLElement): { boxes: CueBox[]; inBubble: number; timed: boolean } {
    const boxes: CueBox[] = [];
    const regionEls = new Map<VttRegion, HTMLElement>();
    let inBubble = 0;
    let timed = false;
    for (const cue of cues) {
        const region = cueRegion(cue);
        const { el, timed: t } = cueEl(cue);
        timed ||= t;
        if (region) {
            let box = regionEls.get(region);
            if (!box) {
                box = document.createElement('div');
                box.className = 'hp-cue-region';
                if (region.scroll) box.dataset.scroll = region.scroll;
                regionEls.set(region, box);
                layer.appendChild(box);
                boxes.push({ el: box, cue, region });
            }
            const line = document.createElement('div');
            line.className = 'hp-cue-line';
            line.style.textAlign = textAlign(cue.align);
            line.appendChild(el);
            box.appendChild(line);
        } else if (isPositioned(cue)) {
            const box = document.createElement('div');
            box.className = 'hp-cue-box';
            box.appendChild(el);
            layer.appendChild(box);
            boxes.push({ el: box, cue, region: null });
        } else {
            if (inBubble++ > 0) bubble.appendChild(document.createElement('br'));
            bubble.appendChild(el);
        }
    }
    return { boxes, inBubble, timed };
}

/** WebVTT yerleşimi: line / position / size / align ve REGION; maxBottom'un (seek bar üstü) altına taşmaz. */
export function layoutBoxes(boxes: CueBox[], r: Rect, maxBottom: number): void {
    if (!boxes.length || !r.width || !r.height) return;
    const fontPx = parseFloat(getComputedStyle(boxes[0]!.el).fontSize) || 16;
    const lineH = fontPx * LINE_HEIGHT;
    const minTop = 4;
    let autoStack = 0;
    for (const { el, cue, region } of boxes) {
        if (region) {
            const w = (region.width / 100) * r.width;
            const h = region.lines * lineH;
            el.style.width = `${w}px`;
            el.style.height = `${h}px`;
            const left = r.left + (region.viewportAnchorX / 100) * r.width - (region.regionAnchorX / 100) * w;
            const top = r.top + (region.viewportAnchorY / 100) * r.height - (region.regionAnchorY / 100) * h;
            el.style.left = `${left}px`;
            el.style.top = `${Math.min(Math.max(minTop, top), maxBottom - h)}px`;
            continue;
        }
        const vertical = cue.vertical === 'rl' || cue.vertical === 'lr';
        el.style.writingMode = vertical ? (cue.vertical === 'rl' ? 'vertical-rl' : 'vertical-lr') : '';
        el.style.textAlign = textAlign(cue.align);
        const { start, size } = inlineBox(cue);
        if (vertical) {
            el.style.height = `${(size / 100) * r.height}px`;
            el.style.width = '';
            el.style.top = `${r.top + (start / 100) * r.height}px`;
            const w = el.offsetWidth;
            let x: number;
            if (cue.line === 'auto') x = cue.vertical === 'rl' ? r.left + r.width - w - 8 : r.left + 8;
            else if (!cue.snapToLines) x = r.left + (Number(cue.line) / 100) * r.width - alignOffset(cue.lineAlign, w);
            else {
                const n = Number(cue.line);
                const rl = cue.vertical === 'rl';
                x = n >= 0 ? (rl ? r.left + r.width - (n + 1) * lineH : r.left + n * lineH) : rl ? r.left - (n + 1) * lineH : r.left + r.width + n * lineH;
            }
            el.style.left = `${Math.min(Math.max(r.left, x), r.left + r.width - w)}px`;
            continue;
        }
        el.style.width = `${(size / 100) * r.width}px`;
        el.style.height = '';
        el.style.left = `${r.left + (start / 100) * r.width}px`;
        const h = el.offsetHeight;
        let top: number;
        if (cue.line === 'auto') {
            top = maxBottom - h - autoStack;
            autoStack += h + 2;
        } else if (!cue.snapToLines) {
            top = r.top + (Number(cue.line) / 100) * r.height - alignOffset(cue.lineAlign, h);
        } else {
            const n = Number(cue.line);
            top = n >= 0 ? r.top + n * lineH : r.top + r.height + (n + 1) * lineH - h;
        }
        el.style.top = `${Math.min(Math.max(minTop, top), maxBottom - h)}px`;
    }
}
