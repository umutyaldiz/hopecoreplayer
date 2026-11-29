// WebVTT (ayrı parça): STYLE blokları, cue ayarları ve cue metni (etiketler, karaoke zamanları) — tarayıcıdan bağımsız.

import type { VttRegion } from './region';
export type { VttRegion };

/** ::cue içinde izin verilen özellikler (WebVTT §7) — url() gibi dışarıdan kaynak çeken değerler atılır. */
const ALLOWED = /^(color|opacity|visibility|text-decoration(-[a-z]+)?|text-shadow|background-color|outline(-[a-z]+)?|font(-[a-z]+)?|line-height|white-space|text-combine-upright|ruby-position|letter-spacing|text-transform)$/;

/** ::cue seçicisinin içini bizim cue elemanlarımıza çevirir. */
function mapInner(sel: string): string | null {
    if (/[{}<>@\\]/.test(sel)) return null;
    return sel
        .replace(/:past\b/g, '.hp-past')
        .replace(/:future\b/g, '.hp-future')
        .replace(/\[voice(?=[\]=~|^$*])/g, '[data-voice')
        .replace(/(^|[\s>+~(,])v(?=[.[:#\s>+~),]|$)/g, '$1[data-voice]')
        .replace(/(^|[\s>+~(,])lang(?=[.[:#\s>+~),]|$)/g, '$1[lang]')
        .replace(/(^|[\s>+~(,])c(?=[.[:#\s>+~),]|$)/g, '$1span');
}

/** "::cue", "::cue(.a)", "::cue(#id)" → layer içindeki seçici; anlaşılmazsa null. */
function mapSelector(sel: string, scope: string): { selector: string; root: boolean } | null {
    const s = sel.trim();
    if (s === '::cue') return { selector: `${scope} .hp-cue`, root: true };
    const m = /^::cue\((.+)\)$/.exec(s);
    if (!m) return null;
    const inner = m[1]!.trim();
    const id = /^#([^\s.[:]+)$/.exec(inner);
    if (id) return { selector: `${scope} .hp-cue[data-cue-id="${id[1]!.replace(/["\\]/g, '')}"]`, root: true };
    const mapped = mapInner(inner);
    return mapped ? { selector: `${scope} .hp-cue :is(${mapped})`, root: false } : null;
}

function splitSelectors(text: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let cur = '';
    for (const ch of text) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        if (ch === ',' && depth === 0) {
            out.push(cur);
            cur = '';
        } else cur += ch;
    }
    if (cur.trim()) out.push(cur);
    return out;
}

export interface CueStyleInfo {
    css: string;
    /** Kök ::cue arka plan verdi mi — balonun kendi zemini kalkar. */
    rootBackground: boolean;
}

/**
 * STYLE bloklarını güvenli CSS'e çevirir: yalnızca ::cue kuralları, izinli özellikler; px yazı boyutu
 * player boyutuyla ölçeklensin diye göreli değere çevrilir (kökte ölçek değişkeni, içeride em).
 */
/** Üst düzey "seçici { bildirimler }" çiftleri; @-kuralları ve iç içe bloklar atlanır. */
function splitRules(css: string): { selector: string; body: string }[] {
    const out: { selector: string; body: string }[] = [];
    const s = css.replace(/\/\*[\s\S]*?\*\//g, '');
    let i = 0;
    while (i < s.length) {
        const open = s.indexOf('{', i);
        if (open < 0) break;
        let depth = 1;
        let j = open + 1;
        for (; j < s.length && depth; j++) {
            if (s[j] === '{') depth++;
            else if (s[j] === '}') depth--;
        }
        const selector = s.slice(i, open).replace(/[;}]/g, '').trim();
        const body = s.slice(open + 1, j - 1);
        if (selector && !selector.startsWith('@') && !body.includes('{')) out.push({ selector, body });
        i = j;
    }
    return out;
}

/** Seçici bu tarayıcıda geçerli mi (geçersiz kural tüm stil bloğunu bozmasın). */
function validSelector(sel: string, probe: Element): boolean {
    try {
        probe.matches(sel);
        return true;
    } catch {
        return false;
    }
}

export function compileCueStyles(blocks: string[], scope: string): CueStyleInfo {
    const empty = { css: '', rootBackground: false };
    if (!blocks.length || typeof document === 'undefined') return empty;
    // Seçiciler bizde çözülür (Firefox ::cue(...) tanımıyor); bildirimleri tarayıcı doğrular.
    const probe = document.createElement('span');
    let css = '';
    let rootBackground = false;
    for (const rule of splitRules(blocks.join('\n'))) {
        const targets = splitSelectors(rule.selector).map((s) => mapSelector(s, scope));
        if (!targets.length || targets.some((t) => !t || !validSelector(t.selector, probe))) continue;
        const isRoot = targets.every((t) => t!.root);
        probe.removeAttribute('style');
        probe.style.cssText = rule.body;
        const decls: string[] = [];
        for (const prop of Array.from(probe.style)) {
            if (!ALLOWED.test(prop)) continue;
            const value = probe.style.getPropertyValue(prop).trim();
            if (!value || /url\(|image\(|expression|javascript:|attr\(/i.test(value)) continue;
            if (prop === 'font-size') {
                const px = /^(\d+(?:\.\d+)?)px$/.exec(value);
                if (isRoot) {
                    if (px) decls.push(`--hp-cue-scale: ${(parseFloat(px[1]!) / 16).toFixed(3)}`);
                    else if (/^[\d.]+(em|%)$/.test(value)) decls.push(`--hp-cue-scale: ${value.endsWith('%') ? parseFloat(value) / 100 : parseFloat(value)}`);
                    continue;
                }
                decls.push(`font-size: ${px ? `${(parseFloat(px[1]!) / 16).toFixed(3)}em` : value}`);
                continue;
            }
            if (isRoot && prop === 'background-color') rootBackground = true;
            decls.push(`${prop}: ${value}`);
        }
        if (decls.length) css += `${targets.map((t) => t!.selector).join(', ')} { ${decls.join('; ')}; }\n`;
    }
    return { css, rootBackground };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', nbsp: '\u00a0', lrm: '\u200e', rlm: '\u200f', quot: '"', apos: "'" };
const decode = (s: string): string => s.replace(/&(amp|lt|gt|nbsp|lrm|rlm|quot|apos);/g, (_, n: string) => ENTITIES[n]!);

const TS = /^(?:(\d+):)?(\d{2}):(\d{2})\.(\d{3})$/;
const toSec = (m: RegExpExecArray): number => Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;

/** Cue metnini DOM'a çevirir — yalnızca WebVTT etiketleri, metin hep düz metin (HTML enjeksiyonu yok). */
export function cueToFragment(text: string): { fragment: DocumentFragment; timed: boolean } {
    const fragment = document.createDocumentFragment();
    const stack: { el: Node; tag: string }[] = [{ el: fragment, tag: '' }];
    const top = (): Node => stack[stack.length - 1]!.el;
    let timed = false;
    const re = /<([^>]*)>|([^<]+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
        if (m[2] !== undefined) {
            top().appendChild(document.createTextNode(decode(m[2])));
            continue;
        }
        const raw = m[1]!.trim();
        if (raw.startsWith('/')) {
            const tag = raw.slice(1).split('.')[0]!.trim();
            const i = stack.map((s) => s.tag).lastIndexOf(tag);
            // Zaman damgası kapsayıcıları da kapanan etiketle birlikte kapanır.
            if (i > 0) stack.length = i;
            continue;
        }
        const ts = TS.exec(raw);
        if (ts) {
            const span = document.createElement('span');
            span.className = 'hp-ts';
            span.dataset.t = String(toSec(ts));
            top().appendChild(span);
            stack.push({ el: span, tag: 'ts' });
            timed = true;
            continue;
        }
        const sp = raw.search(/\s/);
        const head = sp < 0 ? raw : raw.slice(0, sp);
        const annotation = sp < 0 ? '' : decode(raw.slice(sp + 1).trim());
        const [tag, ...classes] = head.split('.');
        let el: HTMLElement;
        switch (tag) {
            case 'b':
            case 'i':
            case 'u':
            case 'ruby':
            case 'rt':
                el = document.createElement(tag);
                break;
            case 'c':
                el = document.createElement('span');
                break;
            case 'v':
                el = document.createElement('span');
                el.dataset.voice = annotation;
                if (annotation) el.title = annotation;
                break;
            case 'lang':
                el = document.createElement('span');
                if (annotation) el.lang = annotation;
                break;
            default:
                continue;
        }
        for (const c of classes) if (/^[\w-]+$/.test(c)) el.classList.add(c);
        top().appendChild(el);
        stack.push({ el, tag: tag! });
    }
    return { fragment, timed };
}

/** Karaoke: zamanı geçen parçalar hp-past, gelecekler hp-future. */
export function markTimed(root: ParentNode, now: number): void {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('.hp-ts'))) {
        const past = Number(el.dataset.t) <= now;
        el.classList.toggle('hp-past', past);
        el.classList.toggle('hp-future', !past);
    }
}
