import type { CoreLocaleStrings } from './types';

/** Ek dil dosyalarının yükleyicileri — bu harita da ayrı parçada, ana pakete girmez. */
const loaders = import.meta.glob<{ default: CoreLocaleStrings }>('./locales/extra/*.ts');

export async function loadExtraLocale(code: string): Promise<CoreLocaleStrings | null> {
    const load = loaders[`./locales/extra/${code}.ts`];
    return load ? (await load()).default : null;
}

type TranslatorApi = {
    availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
    create(o: { sourceLanguage: string; targetLanguage: string }): Promise<{ translate(text: string): Promise<string> }>;
};

/** Listede olmayan dil: tarayıcının yerleşik çevirisi (Chrome Translator API) hazırsa İngilizce metinlerden üretir. */
export async function machineTranslate(locale: string, en: CoreLocaleStrings): Promise<CoreLocaleStrings | null> {
    const T = (globalThis as { Translator?: TranslatorApi }).Translator;
    if (!T) return null;
    const langs = { sourceLanguage: 'en', targetLanguage: locale };
    if ((await T.availability(langs)) !== 'available') return null;
    const translator = await T.create(langs);
    const out: Record<string, unknown> = { ...en, lang: locale };
    await Promise.all(
        Object.entries(en).map(async ([k, v]) => {
            // Yer tutuculu ({device}) ve işlev metinleri İngilizce kalır.
            if (typeof v === 'string' && k !== 'lang' && v.trim() && !v.includes('{')) out[k] = await translator.translate(v);
        })
    );
    return out as CoreLocaleStrings;
}
