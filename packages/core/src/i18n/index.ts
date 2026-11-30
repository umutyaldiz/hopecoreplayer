import { tr } from './locales/tr';
import { en } from './locales/en';
import type { CoreLocaleStrings, HopeLocale, HopeLocaleStrings } from './types';

/** Ana pakette gelen diller; diğerleri seçilince ayrı dosyadan iner (locales/extra). */
const loaded: Record<string, CoreLocaleStrings> = { tr, en };
/** locales/extra'daki diller (test: locales.test.ts listeyle dosyaları karşılaştırır). */
export const EXTRA_LOCALES =
    'ar az bg bn ca cs cy da de el es et eu fa fi fr gd gl he hi hr hu hy id it ja ka ko lt lv mr ms nb ne nl nn pl pt-BR pt ro ru sk sl sq sr sv sw ta te th uk ur vi zh-CN zh-TW'.split(' ');

/** Eklentilerin kendi metinleri — eklenti yüklenince eklenir, böylece ana pakete girmez. */
type PluginStrings = { tr: Partial<HopeLocaleStrings>; en: Partial<HopeLocaleStrings> };
const pluginStrings: PluginStrings[] = [];
const listeners = new Set<() => void>();

/** Sağdan sola yazılan diller. */
const RTL = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'yi', 'ckb', 'dv', 'ug']);
export function isRtl(lang: string): boolean {
    return RTL.has(lang.toLowerCase().split('-')[0]!);
}

/** "pt-BR" → "pt-BR" (varsa) → "pt"; "zh-Hant" / "zh-TW" → "zh-TW"; bilinmiyorsa null. */
function resolveCode(locale: string): string | null {
    const lower = locale.toLowerCase();
    const known = [...Object.keys(loaded), ...EXTRA_LOCALES];
    const exact = known.find((k) => k.toLowerCase() === lower);
    if (exact) return exact;
    if (/^zh-(hant|tw|hk|mo)/.test(lower) && known.includes('zh-TW')) return 'zh-TW';
    if (lower.startsWith('zh') && known.includes('zh-CN')) return 'zh-CN';
    const base = lower.split('-')[0]!;
    return known.find((k) => k.toLowerCase() === base) ?? known.find((k) => k.toLowerCase().startsWith(`${base}-`)) ?? null;
}

/** Eklenti modülü yüklenince çağrılır; açık player'lar sözlüklerini hemen tamamlar. */
export function registerLocaleStrings(strings: PluginStrings): void {
    if (pluginStrings.includes(strings)) return;
    pluginStrings.push(strings);
    for (const fn of listeners) fn();
}

/** Yeni eklenti metni / dil dosyası gelince haber ver (player sözlüğünü yeniler). */
export function onLocaleStrings(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** Paylaşılan, mutable dil sözlüğü üretir (bkz. HopePlayerElement.i18n). Henüz inmemiş dil İngilizce başlar. */
export function createLocaleStrings(locale?: HopeLocale, overrides?: Partial<HopeLocaleStrings>): HopeLocaleStrings {
    const code = locale ? (resolveCode(locale) ?? locale) : 'tr';
    const base = loaded[code] ?? en;
    // Eklenti metinleri yalnızca tr / en; diğer dillerde İngilizce.
    const extra = Object.assign({}, ...pluginStrings.map((p) => (code === 'tr' ? p.tr : p.en))) as Partial<HopeLocaleStrings>;
    return { ...base, ...extra, ...overrides } as HopeLocaleStrings;
}

/** Var olan (mutable, paylaşılan) bir i18n objesinin alanlarını YERİNDE günceller — referansı korur. */
export function applyLocale(target: HopeLocaleStrings, locale?: HopeLocale, overrides?: Partial<HopeLocaleStrings>): void {
    Object.assign(target, createLocaleStrings(locale, overrides));
}

const pending = new Map<string, Promise<boolean>>();

/** Dil hazır değilse indirir (ya da tarayıcının yerleşik çevirisiyle üretir); yeni geldiyse true. */
export function ensureLocale(locale: HopeLocale | undefined): Promise<boolean> {
    if (!locale) return Promise.resolve(false);
    const code = resolveCode(locale);
    if (code && loaded[code]) return Promise.resolve(false);
    const key = code ?? locale;
    let p = pending.get(key);
    if (!p) {
        p = (async () => {
            const strings = code ? await (await import('./load-extra')).loadExtraLocale(code) : await (await import('./load-extra')).machineTranslate(locale, en);
            if (!strings) return false;
            loaded[code ?? locale] = strings;
            return true;
        })().catch(() => false);
        pending.set(key, p);
    }
    return p;
}

export { tr, en };
export type { HopeLocale, HopeLocaleStrings };
