import type { ControlBar } from '../controls/ControlBar';
import type { PlayerLogEntry } from '../debug/ErrorLog';
import { cannotPlay, groupSources, type SourceGroup } from '../hls/sourceGroups';
import type { HlsQualityLevel, SourceManager } from '../hls/SourceManager';
import type { HopeLocaleStrings } from '../i18n/types';
import type { HopePlayerOptions, HopeSourceOption } from '../types';

/** Kalite kilidi (ödüllü reklam). */
export interface QualityGate {
    isLocked(height: number | null): boolean;
    requestUnlock(): void;
}

export interface SourceContext {
    host: HTMLElement;
    video: HTMLVideoElement;
    sources: SourceManager;
    i18n: HopeLocaleStrings;
    controlBar(): ControlBar;
    options(): HopePlayerOptions;
    gate(): QualityGate | null;
    log(entry: Omit<PlayerLogEntry, 'source' | 'time' | 'count'>): void;
    dismissError(): void;
    /** Kalite listesi değişti (ödüllü reklam butonu). */
    onQualitiesChanged(): void;
}

/** Kaynağın yüksekliği: `height` ya da etiketten ("1080p" → 1080); bilinmiyorsa null. */
export function sourceHeight(s: HopeSourceOption): number | null {
    if (typeof s.height === 'number' && s.height > 0) return s.height;
    const m = /(\d{3,4})\s*p\b/i.exec(s.label);
    return m ? Number(m[1]) : null;
}

/** `qualityLimit.max` üstü yükseklikler çıkar; hepsi üstündeyse en düşüğü kalır. */
export function limitSources(sources: HopeSourceOption[], max: number | undefined): HopeSourceOption[] {
    if (!max || sources.length < 2) return sources;
    const ok = sources.filter((s) => (sourceHeight(s) ?? 0) <= max);
    if (ok.length) return ok;
    return [sources.reduce((a, b) => ((sourceHeight(b) ?? Infinity) < (sourceHeight(a) ?? Infinity) ? b : a))];
}

/** Veri tasarrufu açık ve bağlantı tasarruf / yavaş ise üst sınır (px). */
export function dataSaverHeight(ds: boolean | number | undefined, c: { saveData?: boolean; effectiveType?: string } | undefined): number | null {
    if (!ds) return null;
    const slow = !!c && (c.saveData === true || ['slow-2g', '2g', '3g'].includes(c.effectiveType ?? ''));
    return slow ? (typeof ds === 'number' && ds > 0 ? ds : 480) : null;
}

const highest = (list: HopeSourceOption[]): HopeSourceOption => list.reduce((a, b) => ((sourceHeight(b) ?? 0) > (sourceHeight(a) ?? 0) ? b : a));

/** Başlangıç kaynağı: tasarrufta sınırın altındaki en yüksek; yoksa `selected` (ya da ilk); kilitliyse serbestlerin en yükseği. */
export function pickInitialSource(sources: HopeSourceOption[], locked: (s: HopeSourceOption) => boolean, saver: number | null): HopeSourceOption | undefined {
    if (saver) {
        const fit = sources.filter((s) => !locked(s) && (sourceHeight(s) ?? Infinity) <= saver);
        if (fit.length) return highest(fit);
    }
    const preferred = sources.find((s) => s.selected) ?? sources[0];
    if (!preferred || !locked(preferred)) return preferred;
    const free = sources.filter((s) => !locked(s));
    return free.length ? highest(free) : preferred;
}

/** HLS seviyeleri: menüde gösterilenler (max üstü yok) ve ABR üst sınırı (kilit / max / tasarruf; -1 = sınırsız). */
export function hlsLevelPlan(
    levels: HlsQualityLevel[],
    o: { max?: number; saver: number | null; locked: (l: HlsQualityLevel) => boolean; gated: boolean }
): { allowed: HlsQualityLevel[]; maxLevel: number } {
    const lowest = levels.reduce((a, b) => (b.height < a.height ? b : a));
    const allowed = o.max ? levels.filter((l) => l.height <= o.max!) : levels;
    if (!allowed.length) allowed.push(lowest);
    const free = allowed.filter((l) => !o.locked(l));
    let pool = o.gated ? (free.length ? free : [lowest]) : allowed;
    if (o.saver) {
        const under = pool.filter((l) => l.height <= o.saver!);
        pool = under.length ? under : [pool.reduce((a, b) => (b.height < a.height ? b : a))];
    }
    const capped = o.gated || !!o.saver || allowed.length < levels.length;
    return { allowed, maxLevel: capped ? pool.reduce((a, b) => (b.height > a.height ? b : a)).index : -1 };
}

/** Kaynaklar: biçim grupları ve yedeğe geçiş, MP4 / HLS kalite menüsü, kalite kilidi ve sınırları. */
export class SourceController {
    /** `sources` biçime göre gruplu, `sourcePriority` sırasıyla; ölümcül hatada sıradakine geçilir. */
    private groups: SourceGroup[] = [];
    private activeGroup = 0;
    /** Çalan grubun kaynakları (kalite menüsü bunlar). */
    private current: HopeSourceOption[] = [];
    /** Sıradaki gruba geçiş başladı — aynı arızanın ikinci hata olayı hata ekranı açmasın. */
    private fallbackPending = false;
    /** hls.js ölümcül hatasının MediaError karşılığı (video.error oluşmaz). */
    streamErrorCode: number | undefined;
    private activeLabel = '';
    private hlsLevels: HlsQualityLevel[] = [];
    private hlsActive = -1;
    private hlsShown = false;

    constructor(private readonly ctx: SourceContext) {}

    /** Çalan grubun kaynağı (ör. Cast için tür). */
    find(src: string): HopeSourceOption | undefined {
        return this.current.find((s) => s.src === src);
    }

    get format(): string | undefined {
        return this.groups[this.activeGroup]?.format;
    }

    get label(): string {
        return this.activeLabel;
    }

    /**
     * İçerik kimliği: `sources` çalıyorsa tüm kaynaklar (kalite değişimi / yedek kaynak aynı içerik), eklentinin
     * yüklediği medya (playlist, hikâye, dublaj) çalıyorsa onun adresi.
     */
    contentKey(): string {
        const all = this.groups.flatMap((g) => g.sources.map((s) => s.src));
        const current = this.ctx.sources.currentSrc ?? '';
        return !current || all.includes(current) ? all.join('|') : current;
    }

    private locked(s: HopeSourceOption): boolean {
        return !!this.ctx.gate()?.isLocked(sourceHeight(s));
    }

    private saver(): number | null {
        const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
        return dataSaverHeight(this.ctx.options().qualityLimit?.dataSaver, c);
    }

    private limit(sources: HopeSourceOption[]): HopeSourceOption[] {
        return limitSources(sources, this.ctx.options().qualityLimit?.max);
    }

    private initial(sources: HopeSourceOption[]): HopeSourceOption | undefined {
        return pickInitialSource(sources, (s) => this.locked(s), this.saver());
    }

    /**
     * Yeni seçenekler: grupları kur, başlangıç kaynağını yükle. O an yüklü kaynak listede varsa (ve kilitli değilse)
     * korunur — seçenekler yeniden uygulanınca kullanıcının seçtiği kalite `selected` olana dönmesin.
     */
    async start(sources: HopeSourceOption[], o: HopePlayerOptions): Promise<void> {
        const { ctx } = this;
        this.groups = groupSources(sources, o.sourcePriority);
        const isLive = (s: HopeSourceOption): boolean => ctx.sources.isLoaded(s.src, s.type) && !this.locked(s);
        const loadedGroup = this.groups.findIndex((g) => g.sources.some(isLive));
        this.activeGroup = loadedGroup !== -1 ? loadedGroup : this.firstPlayable();
        const list = this.limit(this.groups[this.activeGroup]?.sources ?? []);
        this.current = list;
        this.fallbackPending = false;
        const initial = list.find(isLive) ?? this.initial(list);
        // Kaynak değişmediyse yeniden yükleme: başka bir seçenek değişince çalan medya başa sarılmasın.
        if (initial && !ctx.sources.isLoaded(initial.src, initial.type)) {
            // Tek kaynakta önceki listenin kaliteleri kalmasın — yüklemeden ÖNCE temizle (hls.js seviyeleri silinmesin).
            if (list.length <= 1) {
                ctx.controlBar().setQualities([], '');
                this.hlsShown = false;
            }
            await ctx.sources.load(initial.src, initial.type);
            if (o.autoplay) ctx.video.play().catch(() => {});
        }
        if (initial) this.activeLabel = initial.label;
        this.renderQualities();
    }

    /** `from`'dan itibaren oynatılabilen ilk grup (oynatılamayanlar atlanır); yoksa -1 (from 0'sa 0 — yine de dene). */
    private firstPlayable(from = 0): number {
        const { ctx } = this;
        for (let i = from; i < this.groups.length; i++) {
            const g = this.groups[i]!;
            if (!cannotPlay(g, ctx.video)) {
                if (i > from) {
                    const skipped = this.groups[from]!.format;
                    ctx.host.dispatchEvent(new CustomEvent('hp:sourcefallback', { detail: { from: skipped, to: g.format, code: 4, skipped: true } }));
                }
                return i;
            }
            ctx.log({ message: `Source format "${g.format}" is not playable in this browser — skipped`, details: { src: g.sources[0]?.src } });
        }
        return from === 0 ? 0 : -1;
    }

    /** Ölümcül hata: sıradaki biçim grubuna geç (konum ve oynatma korunur). true = geçiliyor, hata ekranı yok. */
    tryNext(): boolean {
        const { ctx } = this;
        if (this.fallbackPending) return true;
        const group = this.groups[this.activeGroup];
        // Eklentinin yüklediği başka medya (playlist, dublaj, hikâye) çalıyorsa gruplara dönülmez.
        if (!group || this.groups.length < 2 || !group.sources.some((s) => s.src === ctx.sources.currentSrc)) return false;
        const v = ctx.video;
        const code = v.error?.code ?? this.streamErrorCode;
        this.streamErrorCode = undefined;
        if (code === 1) return false; // MEDIA_ERR_ABORTED: kaynak değişimi iptali, arıza değil
        const next = this.firstPlayable(this.activeGroup + 1);
        if (next === -1) return false;
        this.fallbackPending = true;
        const resumeTime = Number.isFinite(v.duration) ? v.currentTime : 0;
        const play = !v.paused || !!ctx.options().autoplay;
        const to = this.groups[next]!.format;
        ctx.log({ message: `Source "${group.format}" failed — falling back to "${to}"`, details: { code, src: ctx.sources.currentSrc ?? undefined } });
        ctx.host.dispatchEvent(new CustomEvent('hp:sourcefallback', { detail: { from: group.format, to, code } }));
        // Hata olayının işlenmesi bitsin, sonra yükle (hata dinleyicileri eski kaynağı görsün).
        queueMicrotask(() => void this.activate(next, resumeTime, play));
        return true;
    }

    /** `preferLabel`: varsa aynı kalite etiketiyle başlar (dublaj geçişinde seçili kalite korunur). */
    private async activate(index: number, resumeTime: number, play: boolean, preferLabel?: string): Promise<void> {
        const { ctx } = this;
        const group = this.groups[index];
        if (!group) return;
        this.activeGroup = index;
        this.current = this.limit(group.sources);
        const initial = this.current.find((s) => s.label === preferLabel && !this.locked(s)) ?? this.initial(this.current)!;
        ctx.dismissError();
        ctx.controlBar().setQualities([], '');
        this.hlsShown = false;
        this.activeLabel = initial.label;
        const v = ctx.video;
        if (resumeTime > 0) {
            v.addEventListener('loadedmetadata', () => (v.currentTime = resumeTime), { once: true });
            // WebKit (GStreamer) duraklatılmış yeni kaynakta erken sarmayı başa döndürüyor — bir iki kez yeniden dene.
            let tries = 0;
            const keep = (): void => {
                if (resumeTime > 0.5 && v.currentTime < 0.5 && tries++ < 2) v.currentTime = resumeTime;
                else v.removeEventListener('seeked', keep);
            };
            v.addEventListener('seeked', keep);
        }
        try {
            await ctx.sources.load(initial.src, initial.type);
        } finally {
            this.fallbackPending = false;
        }
        this.renderQualities();
        ctx.onQualitiesChanged();
        if (play) v.play().catch(() => {});
    }

    /** Kaynak listesi değişti (dublaj dili): aynı biçimde (yoksa ilk oynatılabilende) konum, oynatma ve kalite korunur. */
    async switchList(sources: HopeSourceOption[], priority: HopePlayerOptions['sourcePriority']): Promise<void> {
        const v = this.ctx.video;
        const format = this.format;
        const label = this.activeLabel;
        const resume = Number.isFinite(v.duration) ? v.currentTime : 0;
        const play = !v.paused;
        this.groups = groupSources(sources, priority);
        const same = this.groups.findIndex((g) => g.format === format && !cannotPlay(g, v));
        this.fallbackPending = true;
        await this.activate(same >= 0 ? same : this.firstPlayable(), resume, play, label);
    }

    /** Hata ekranındaki "Tekrar dene": birden fazla grup varsa en öncelikli gruptan baştan başla. */
    async retry(): Promise<void> {
        const { ctx } = this;
        const owned = this.groups.some((g) => g.sources.some((s) => s.src === ctx.sources.currentSrc));
        if (this.groups.length < 2 || !owned) return ctx.sources.reload();
        const resumeTime = Number.isFinite(ctx.video.duration) ? ctx.video.currentTime : 0;
        this.fallbackPending = true;
        await this.activate(this.firstPlayable(), resumeTime, true);
    }

    /** MP4 kalitesi değişirken konum ve oynatma durumu korunur. */
    private async switchQuality(source: HopeSourceOption): Promise<void> {
        const { ctx } = this;
        const v = ctx.video;
        this.activeLabel = source.label;
        this.renderQualities();
        const resumeTime = v.currentTime;
        const wasPlaying = !v.paused;
        await ctx.sources.load(source.src, source.type);
        ctx.host.dispatchEvent(new CustomEvent('hp:qualitychange', { detail: { label: source.label, auto: false, height: sourceHeight(source) ?? null, bitrate: null } }));
        const play = (): void => void (wasPlaying && v.play().catch(() => {}));
        if (resumeTime <= 0.5) return play();
        // WebKit meta veriden önceki sarmayı başa alabiliyor: yalnız sıfıra düştüyse yeniden sarılır (kullanıcının sarmasına dokunulmaz).
        let tries = 0;
        const settle = (): void => {
            clearTimeout(timer);
            v.removeEventListener('seeked', keep);
            play();
        };
        const keep = (): void => {
            if (v.currentTime < 0.5 && tries++ < 2) v.currentTime = resumeTime;
            else settle();
        };
        // seeked hiç gelmezse oynatma askıda kalmasın.
        const timer = setTimeout(settle, 3000);
        v.addEventListener('seeked', keep);
        if (v.readyState >= 1) v.currentTime = resumeTime;
        else v.addEventListener('loadedmetadata', () => (v.currentTime = resumeTime), { once: true });
    }

    private renderQualities(): void {
        const sources = this.current;
        if (sources.length <= 1) return;
        const gate = this.ctx.gate();
        this.ctx.controlBar().setQualities(
            sources.map((s) => {
                const locked = this.locked(s);
                return { label: s.label, locked, onSelect: locked ? () => gate?.requestUnlock() : () => void this.switchQuality(s) };
            }),
            this.activeLabel || sources[0]!.label
        );
    }

    /** Kilitli kalite var mı (ödüllü reklam butonu yalnızca o zaman görünür) ve en yükseğinin etiketi. */
    lockedLabel(): string | null {
        const gate = this.ctx.gate();
        if (!gate) return null;
        const heights: number[] = [];
        if (this.hlsLevels.length > 1) {
            for (const l of this.hlsLevels) if (gate.isLocked(l.height)) heights.push(l.height);
        } else {
            for (const s of this.current) {
                const h = sourceHeight(s);
                if (this.current.length > 1 && gate.isLocked(h)) heights.push(h ?? 0);
            }
        }
        if (!heights.length) return null;
        return `${Math.max(...heights)}p`;
    }

    /** Kilit durumu değişti: menüleri yeniden kur, HLS üst sınırını güncelle; `upgrade` ise en iyi kaliteye geç. */
    refreshGate(upgrade: boolean): void {
        if (this.hlsLevels.length > 1) {
            this.onHlsLevels(this.hlsLevels, upgrade ? -1 : this.hlsActive);
            if (upgrade) this.ctx.sources.setLevel(-1);
        } else if (this.current.length > 1) {
            const free = this.current.filter((s) => !this.locked(s));
            const best = upgrade && free.length ? highest(free) : null;
            const active = this.current.find((s) => s.label === this.activeLabel);
            // Kilit geri geldi ve şu an kilitli bir kalitedeysek serbest olanın en yükseğine in.
            const target = best ?? (active && this.locked(active) ? this.initial(this.current) : null);
            if (target && target.label !== this.activeLabel) void this.switchQuality(target);
            else this.renderQualities();
        }
        this.ctx.onQualitiesChanged();
    }

    /** Dil değişince "Otomatik" satırı yeni dilde. */
    refreshLabels(): void {
        if (this.hlsShown) this.onHlsLevels(this.hlsLevels, this.hlsActive);
    }

    readonly onHlsLevels = (levels: HlsQualityLevel[], activeIndex: number): void => {
        const { ctx } = this;
        const bar = ctx.controlBar();
        this.hlsLevels = levels;
        this.hlsActive = activeIndex;
        // Kaynak değişince boş liste gelir — önceki HLS kaynağının seviyeleri menüde (ve kilit hesabında) kalmasın.
        if (levels.length === 0 && this.hlsShown) {
            this.hlsShown = false;
            bar.setQualities([], '');
            return;
        }
        if (levels.length <= 1) return;
        this.hlsShown = true;
        const label = (l: HlsQualityLevel): string => `${l.height}p`;
        const gate = ctx.gate();
        const locked = (l: HlsQualityLevel): boolean => !!gate?.isLocked(l.height);
        const { allowed, maxLevel } = hlsLevelPlan(levels, { max: ctx.options().qualityLimit?.max, saver: this.saver(), locked, gated: !!gate });
        ctx.sources.setMaxLevel(maxLevel);
        bar.setQualities(
            [
                { label: ctx.i18n.autoQuality, onSelect: () => ctx.sources.setLevel(-1) },
                // Yüksekten düşüğe — l.index hls.js'teki gerçek seviye numarası, sıradan bağımsız.
                ...[...allowed]
                    .sort((x, y) => y.height - x.height)
                    .map((l) => ({ label: label(l), locked: locked(l), onSelect: locked(l) ? () => gate?.requestUnlock() : () => ctx.sources.setLevel(l.index) })),
            ],
            activeIndex === -1 || !levels[activeIndex] ? ctx.i18n.autoQuality : label(levels[activeIndex]!)
        );
        ctx.onQualitiesChanged();
    };
}
