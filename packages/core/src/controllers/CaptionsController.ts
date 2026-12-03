import type { StreamTextTrack } from '../hls/SourceManager';
import type { HopeLocaleStrings } from '../i18n/types';
import type { HopeSubtitleInfo, HopeSubtitleOption } from '../types';
import type { ControlBar } from '../controls/ControlBar';
import type { SettingsCaptionAppearance, SettingsColorOption } from '../controls/SettingsMenu';
import {
    attachSubtitleTracks,
    clearPooledTracks,
    clearSubtitleTracks,
    isPooledTrack,
    pooledTrack,
    selectSubtitleTrack,
    type AttachedTrack,
} from '../subtitles/attachTracks';
import { CaptionRenderer, type CaptionFontSize } from '../subtitles/CaptionRenderer';

export interface CaptionsContext {
    host: HTMLElement;
    video: HTMLVideoElement;
    i18n: HopeLocaleStrings;
    locale(): string;
    controlBar(): ControlBar;
    renderer(): CaptionRenderer;
    /** hls.js / dash.js tarafında altyazı izini seç (null = kapalı). */
    selectStreamTrack(id: string | null): void;
    /** dash.js izleri kendi yolundan gelir — native izler yok sayılır. */
    isDash(): boolean;
    /** Seçim / iz listesi değişti (transkript). */
    onTracksChanged(): void;
}

/**
 * Yayın izinin menü adı: manifestteki ad teknik / boşsa ("stream_5", "und", dil kodunun kendisi) dil kodundan
 * player diliyle dil adı üretilir ("en" → "İngilizce" / "English").
 */
export function streamTrackLabel(name: string, lang: string, locale: string): string {
    const generic = !name || name.toLowerCase() === lang.toLowerCase() || /^(stream|audio|track|text|sub|subtitle|und)[\s_-]*\d*$/i.test(name);
    if (!generic || !lang || lang === 'und') return name || lang;
    try {
        const display = new Intl.DisplayNames([locale], { type: 'language' }).of(lang);
        if (display) return display.charAt(0).toLocaleUpperCase(locale) + display.slice(1);
    } catch {
        // Geçersiz dil kodu — ham adı kullan.
    }
    return name || lang;
}

/** Aynı adlı iz varsa (ör. options.subtitles'ta da "English") dil / sırayla ayırt edilir. */
export function uniqueLabel(label: string, suffix: string, taken: Set<string>): string {
    const unique = taken.has(label) ? `${label} (${suffix})` : label;
    taken.add(unique);
    return unique;
}

/** Altyazı izleri (options.subtitles + yayın + native), seçim, menü, iPhone tam ekran devri, hp:subtitlechange. */
export class CaptionsController {
    private tracks: AttachedTrack[] = [];
    /** Seçimin tek giriş noktası; iz yoksa null. */
    private select: ((label: string | null) => void) | null = null;
    /** `options.subtitles` izleri. */
    private optionTracks: AttachedTrack[] = [];
    /** Yayının izleri: hls.js'ten (havuzda, `sub:` / `cc:`) ya da native HLS in-band izleri (`native:`). */
    private streamTracks: (AttachedTrack & { id: string })[] = [];
    /** hls.js aynı cue'yu (seek sonrası) yeniden gönderebilir — iz başına eklenenler. */
    private readonly cueKeys = new Map<TextTrack, Set<string>>();
    /** Seçili altyazı — yayın izleri sonradan gelince seçim korunur. */
    private active: string | null = null;
    /** CC butonu son açılanı hatırlar. */
    private lastActive: string | null = null;
    /** Son bildirilen — olay yalnızca değişince. */
    private lastEmitted: string | null = null;
    /** Aktif bir iz seçili (dil değişince Boyut / Konum satırlarını tazelemek için). */
    private trackActive = false;

    constructor(private readonly ctx: CaptionsContext) {}

    get activeLabel(): string | null {
        return this.active;
    }

    /** Transkript vb. için izler. */
    list(): { label: string; track: TextTrack }[] {
        return this.tracks.map(({ label, track }) => ({ label, track }));
    }

    info(): HopeSubtitleInfo[] {
        return this.tracks.map(({ label, track }) => ({ label, srclang: track.language || undefined, active: label === this.active }));
    }

    /** Etiket ya da dil koduyla seç; `null` kapatır. Bulunamazsa false. */
    set(labelOrLang: string | null): boolean {
        if (!this.select) return labelOrLang === null;
        if (labelOrLang === null) {
            this.select(null);
            return true;
        }
        const t = this.tracks.find((x) => x.label === labelOrLang) ?? this.tracks.find((x) => x.track.language === labelOrLang);
        if (!t) return false;
        this.select(t.label);
        return true;
    }

    /** CC butonu / `C`: açıksa kapatır, kapalıysa son açılanı (yoksa ilkini) açar. Altyazı yoksa false. */
    toggle(): boolean {
        if (!this.select || !this.tracks.length) return false;
        if (this.active) {
            this.select(null);
            return true;
        }
        const last = this.lastActive;
        this.select(last && this.tracks.some((t) => t.label === last) ? last : this.tracks[0]!.label);
        return true;
    }

    /** options.subtitles uygulanır; varsayılan iz seçilir. */
    setOptionTracks(subtitles: HopeSubtitleOption[] | undefined): void {
        if (subtitles?.length) {
            this.optionTracks = attachSubtitleTracks(this.ctx.video, subtitles);
        } else {
            clearSubtitleTracks(this.ctx.video);
            this.optionTracks = [];
        }
        this.rebuild(subtitles?.find((s) => s.default)?.label ?? null);
    }

    /** Dil değişince menüdeki "Kapalı" ve Boyut / Renk satırları yeni dilde. */
    refreshLabels(): void {
        if (this.select) this.rebuild(this.active);
        if (this.trackActive) this.ctx.controlBar().settingsMenu.setCaptionAppearance(this.appearance());
    }

    /** iPhone native tam ekranında bizim katmanımız görünmez — seçili izi 'showing' yapıp iOS'un çizmesine bırakırız. */
    showNatively(): void {
        for (const { track } of this.tracks) if (track.mode === 'hidden') track.mode = 'showing';
    }

    /** Native tam ekrandan dönüş: iOS menüsünde seçilen izi bizim tarafa aktar (hiçbiri showing değilse kapatılmıştır). */
    syncFromNative(): void {
        if (!this.select) return;
        const showing = this.tracks.find(({ track }) => track.mode === 'showing');
        this.select(showing?.label ?? null);
    }

    /** Altyazı menüsünü `options.subtitles` + yayın izlerinden kurar; `activeLabel` varsa onu seçer. */
    private rebuild(activeLabel: string | null): void {
        const { ctx } = this;
        const bar = ctx.controlBar();
        this.tracks = [...this.optionTracks, ...this.streamTracks];
        if (!this.tracks.length) {
            this.emit(null);
            this.select = null;
            this.active = null;
            bar.setCaptions([], ctx.i18n.captionsOff);
            bar.setCaptionsState(false, false);
            ctx.renderer().setActiveTrack(null);
            this.trackActive = false;
            bar.settingsMenu.setCaptionAppearance(null);
            ctx.selectStreamTrack(null);
            ctx.onTracksChanged();
            return;
        }
        // Seçimin tek doğruluk kaynağı (track mode + renderer + ayarlar menüsü + hls.js).
        const select = (label: string | null): void => {
            const track = selectSubtitleTrack(this.tracks, label);
            this.active = track ? label : null;
            ctx.selectStreamTrack(this.streamTracks.find((t) => t.label === label)?.id ?? null);
            ctx.renderer().setActiveTrack(track);
            this.trackActive = track !== null;
            bar.settingsMenu.setActiveCaption(track ? label! : ctx.i18n.captionsOff);
            bar.settingsMenu.setCaptionAppearance(track !== null ? this.appearance() : null);
            ctx.onTracksChanged();
            this.emit(track ? label : null, track?.language);
            if (track) this.lastActive = label;
            bar.setCaptionsState(true, track !== null);
        };
        this.select = select;
        const active = activeLabel && this.tracks.some((t) => t.label === activeLabel) ? activeLabel : null;
        bar.setCaptions(
            [{ label: ctx.i18n.captionsOff, onSelect: () => select(null) }, ...this.tracks.map(({ label }) => ({ label, onSelect: () => select(label) }))],
            active ?? ctx.i18n.captionsOff
        );
        select(active);
    }

    private label(name: string, lang: string): string {
        return streamTrackLabel(name, lang, this.ctx.locale());
    }

    readonly onStreamTextTracks = (tracks: StreamTextTrack[]): void => {
        const native = this.streamTracks.filter((t) => t.id.startsWith('native:'));
        if (!tracks.length) {
            clearPooledTracks(this.ctx.video, 'stream');
            this.cueKeys.clear();
            this.streamTracks = native;
        } else {
            const taken = new Set([...this.optionTracks, ...native].map((t) => t.label));
            this.streamTracks = [
                ...native,
                ...tracks.map((t) => {
                    // CEA-608 genelde manifest altyazısıyla aynı adı taşır ("English") — "(CC)" ile ayırt edilir.
                    const label = uniqueLabel(this.label(t.label, t.lang) || t.id, t.kind === 'captions' ? 'CC' : t.lang || t.kind, taken);
                    return { id: t.id, label, track: pooledTrack(this.ctx.video, 'stream', t.kind, label, t.lang) };
                }),
            ];
        }
        this.rebuild(this.active);
    };

    readonly onStreamCues = (trackId: string, cues: VTTCue[]): void => {
        const track = this.streamTracks.find((t) => t.id === trackId)?.track;
        if (!track) return;
        let keys = this.cueKeys.get(track);
        if (!keys) this.cueKeys.set(track, (keys = new Set()));
        for (const cue of cues) {
            const key = `${cue.startTime}|${cue.endTime}|${cue.text}`;
            if (keys.has(key)) continue;
            keys.add(key);
            track.addCue(cue);
        }
    };

    /** Tarayıcının kendi (native HLS) altyazı izleri — bizim havuz izlerimiz ve metadata izleri hariç. */
    readonly onNativeTracksChanged = (): void => {
        const { ctx } = this;
        // dash.js'in kendi izleri: altyazılar DashEngine üzerinden (stream izleri) gelir.
        if (ctx.isDash()) return;
        const list = Array.from(ctx.video.textTracks).filter((t) => (t.kind === 'subtitles' || t.kind === 'captions') && !isPooledTrack(t));
        const hadNative = this.streamTracks.some((t) => t.id.startsWith('native:'));
        if (!list.length && !hadNative) return;
        const fromHls = this.streamTracks.filter((t) => !t.id.startsWith('native:'));
        const taken = new Set([...this.optionTracks, ...fromHls].map((t) => t.label));
        this.streamTracks = [
            ...fromHls,
            ...list.map((track, i) => ({
                id: `native:${i}`,
                label: uniqueLabel(track.label || track.language || `${ctx.i18n.captions} ${i + 1}`, track.language || String(i + 1), taken),
                track,
            })),
        ];
        this.rebuild(this.active);
    };

    /** Seçim değişince hp:subtitlechange (aynı seçim tekrar gelirse olay yok). */
    private emit(label: string | null, srclang?: string): void {
        if (label === this.lastEmitted) return;
        this.lastEmitted = label;
        this.ctx.host.dispatchEvent(new CustomEvent('hp:subtitlechange', { detail: { label, srclang: label ? srclang || undefined : undefined } }));
    }

    /** Ayarlar menüsünün "Altyazı" alt menüsündeki Boyut / Renk / Konum satırları — her zaman güncel i18n'i okur. */
    private appearance(): SettingsCaptionAppearance {
        const { i18n } = this.ctx;
        const r = (): CaptionRenderer => this.ctx.renderer();
        const sizes: CaptionFontSize[] = ['small', 'normal', 'large'];
        const colors = (presets: readonly string[], get: () => string, set: (value: string) => void, label: string): SettingsColorOption[] =>
            presets.map((value, i) => ({ value, active: get() === value, ariaLabel: `${label} ${i + 1}`, onSelect: () => set(value) }));
        return {
            sizeLabel: i18n.captionSize,
            getSizeOptions: () =>
                sizes.map((size) => ({
                    label: size === 'small' ? i18n.captionSizeSmall : size === 'large' ? i18n.captionSizeLarge : i18n.captionSizeNormal,
                    active: r().getFontSize() === size,
                    onSelect: () => r().setFontSize(size),
                })),
            bgColorLabel: i18n.captionBgColor,
            getBgColorOptions: () => colors(CaptionRenderer.BG_COLOR_PRESETS, () => r().getBgColor(), (v) => r().setBgColor(v), i18n.captionBgColor),
            textColorLabel: i18n.captionTextColor,
            getTextColorOptions: () => colors(CaptionRenderer.TEXT_COLOR_PRESETS, () => r().getTextColor(), (v) => r().setTextColor(v), i18n.captionTextColor),
            resetPositionLabel: i18n.captionResetPosition,
            onResetPosition: () => r().resetPosition(),
        };
    }
}
