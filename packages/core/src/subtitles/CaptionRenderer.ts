import type { HopeLocaleStrings } from '../i18n/types';
import { storageGet, storageSet } from '../utils/storage';
import { isFileTrack, trackStyleBlocks } from './attachTracks';
import type { CueBox } from './advanced';

/** Yazar stillerinin kapsamı — çekirdek CSS'ten daha özgül olsun. */
const STYLE_SCOPE = '.hp-caption-layer[data-cue-styles]';
type Advanced = typeof import('./advanced');

export type CaptionFontSize = 'small' | 'normal' | 'large';

const ROWS = 6;
/** En üst satırla video tepesi arasındaki boşluk (balon yüksekliğine eklenir). */
const TOP_GAP_PX = 20;
const GAP_ABOVE_SEEKBAR_PX = 14;
/** Kompakt (küçük player) düzende seek bar üstü boşluk — dikey alan kıt, altyazı üst bara binmesin. */
const GAP_ABOVE_SEEKBAR_COMPACT_PX = 6;
/** Kontroller gizliyken en alt satırın video altından boşluğu — video yüksekliğinin %4'ü, en az bu kadar px. */
const BOTTOM_GAP_MIN_PX = 10;
const DRAG_TAP_THRESHOLD_PX = 3;
const STORAGE_KEY_ROW = 'hope-caption-row';
const STORAGE_KEY_SIZE = 'hope-caption-font-size';
const STORAGE_KEY_BG_COLOR = 'hope-caption-bg-color';
const STORAGE_KEY_TEXT_COLOR = 'hope-caption-text-color';

const FONT_SIZE_MULTIPLIER: Record<CaptionFontSize, number> = {
    small: 0.78,
    normal: 1,
    large: 1.35,
};

/** YouTube tarzı hazır renk paleti — her ikisi de ayarlar menüsünde swatch grid'i olarak gösteriliyor (bkz. SettingsMenu.renderCaptionColorPanel). İlk eleman her zaman varsayılan. */
const BG_COLOR_PRESETS = [
    'rgba(0, 0, 0, 0.75)',
    'rgba(0, 0, 0, 0)',
    'rgba(255, 255, 255, 0.85)',
    'rgba(183, 28, 28, 0.8)',
    'rgba(13, 71, 161, 0.8)',
    'rgba(27, 94, 32, 0.8)',
];
const TEXT_COLOR_PRESETS = ['#ffffff', '#000000', '#ffeb3b', '#ff5252', '#18ffff', '#69f0ae'];

interface CueWithHtml extends TextTrackCue {
    getCueAsHTML?(): DocumentFragment;
    text?: string;
}

function readStoredRow(): number {
    try {
        const raw = storageGet(STORAGE_KEY_ROW);
        const n = raw === null ? 0 : Number(raw);
        return Number.isFinite(n) && n >= 0 && n < ROWS ? n : 0;
    } catch {
        return 0;
    }
}

function readStoredFontSize(): CaptionFontSize {
    try {
        const raw = storageGet(STORAGE_KEY_SIZE);
        return raw === 'small' || raw === 'normal' || raw === 'large' ? raw : 'normal';
    } catch {
        return 'normal';
    }
}

function readStoredColor(key: string, presets: readonly string[]): string {
    const fallback = presets[0] ?? '';
    try {
        const raw = storageGet(key);
        return raw !== null && presets.includes(raw) ? raw : fallback;
    } catch {
        return fallback;
    }
}

/** Altyazıyı native render yerine kendi <div>'imizde çizer — YouTube tarzı sürükle-bırak, boyut/renk ayarları. */
export class CaptionRenderer {
    static readonly BG_COLOR_PRESETS: readonly string[] = BG_COLOR_PRESETS;
    static readonly TEXT_COLOR_PRESETS: readonly string[] = TEXT_COLOR_PRESETS;

    readonly layerEl: HTMLDivElement;
    private readonly bubbleEl: HTMLDivElement;
    private readonly videoArea: HTMLElement;
    private readonly seekBarEl: HTMLElement;

    private activeTrack: TextTrack | null = null;
    private fontSize: CaptionFontSize = readStoredFontSize();
    private bgColor: string = readStoredColor(STORAGE_KEY_BG_COLOR, BG_COLOR_PRESETS);
    private textColor: string = readStoredColor(STORAGE_KEY_TEXT_COLOR, TEXT_COLOR_PRESETS);
    private rowIndex = readStoredRow();
    private dragging = false;
    /** Kontrol çubuğu görünür mü — görünürken altyazı seek bar'ın üstünde, değilken en altta. */
    private chromeVisible = true;
    private dragStartClientY = 0;
    private dragStartBottomPx = 0;
    private dragMoved = false;
    private rafId: number | null = null;
    private pendingDeltaPx = 0;
    private readonly resizeObserver: ResizeObserver;
    private readonly video: HTMLVideoElement;
    private readonly styleEl: HTMLStyleElement;
    private styleSource: string[] | null = null;
    private boxes: CueBox[] = [];
    private timed = false;
    private adv: Advanced | null = null;
    private advLoading = false;

    constructor(video: HTMLVideoElement, videoArea: HTMLElement, seekBarEl: HTMLElement, labels: HopeLocaleStrings) {
        this.video = video;
        this.videoArea = videoArea;
        this.seekBarEl = seekBarEl;

        this.layerEl = document.createElement('div');
        this.layerEl.className = 'hp-caption-layer';
        this.layerEl.setAttribute('part', 'caption-layer');

        this.bubbleEl = document.createElement('div');
        this.bubbleEl.className = 'hp-caption-bubble';
        this.bubbleEl.setAttribute('part', 'caption-bubble');
        this.bubbleEl.setAttribute('role', 'note');
        this.bubbleEl.setAttribute('aria-label', labels.captionDragHandle);
        this.bubbleEl.tabIndex = -1;
        this.applyFontSizeVar();
        this.styleEl = document.createElement('style');
        this.layerEl.appendChild(this.styleEl);
        this.applyColorVars();
        this.layerEl.appendChild(this.bubbleEl);

        this.bubbleEl.addEventListener('pointerdown', this.onPointerDown);

        this.resizeObserver = new ResizeObserver(() => {
            this.fitBubble();
            this.recomputePosition();
        });
        this.resizeObserver.observe(this.videoArea);

        this.recomputePosition();
    }

    /** `applyOptions()`'tan — hangi track aktif (ya da null = kapalı). */
    setActiveTrack(track: TextTrack | null): void {
        if (this.activeTrack) this.activeTrack.removeEventListener('cuechange', this.onCueChange);
        this.activeTrack = track;
        if (this.activeTrack) this.activeTrack.addEventListener('cuechange', this.onCueChange);
        this.onCueChange();
    }

    getFontSize(): CaptionFontSize {
        return this.fontSize;
    }

    setFontSize(size: CaptionFontSize): void {
        this.fontSize = size;
        this.applyFontSizeVar();
        // Boyut büyüyünce balon da büyür — en üst satırdaysa `bounds()`'un
        // tepe boşluğu (bkz. aşağıdaki not) YENİ yüksekliğe göre yeniden
        // hesaplanmazsa balon video'nun tepesinden TAŞABİLİRDİ.
        this.recomputePosition();
        try {
            storageSet(STORAGE_KEY_SIZE, size);
        } catch {
            /* gizli mod vb. — sessizce yoksay */
        }
    }

    getBgColor(): string {
        return this.bgColor;
    }

    setBgColor(color: string): void {
        this.bgColor = color;
        this.applyColorVars();
        try {
            storageSet(STORAGE_KEY_BG_COLOR, color);
        } catch {
            /* gizli mod vb. — sessizce yoksay */
        }
    }

    getTextColor(): string {
        return this.textColor;
    }

    setTextColor(color: string): void {
        this.textColor = color;
        this.applyColorVars();
        try {
            storageSet(STORAGE_KEY_TEXT_COLOR, color);
        } catch {
            /* gizli mod vb. — sessizce yoksay */
        }
    }

    /** Ayarlar menüsündeki "Konumu sıfırla". */
    resetPosition(): void {
        this.setRowIndex(0, true);
    }

    /** Dil sonradan değişince aria-label'ı tazeler. */
    refreshLabels(labels: HopeLocaleStrings): void {
        this.bubbleEl.setAttribute('aria-label', labels.captionDragHandle);
    }

    private applyFontSizeVar(): void {
        const v = String(FONT_SIZE_MULTIPLIER[this.fontSize]);
        this.bubbleEl.style.setProperty('--hp-caption-size-multiplier', v);
        this.layerEl?.style.setProperty('--hp-caption-size-multiplier', v);
    }

    /** Renkler katmana da yazılır (konumlu kutular); kullanıcı seçtiyse yazar stilinin önüne geçer. */
    private applyColorVars(): void {
        for (const el of [this.bubbleEl, this.layerEl]) {
            el.style.setProperty('--hp-caption-bg', this.bgColor);
            el.style.setProperty('--hp-caption-text', this.textColor);
        }
        this.layerEl.toggleAttribute('data-user-bg', this.bgColor !== BG_COLOR_PRESETS[0]);
        this.layerEl.toggleAttribute('data-user-text', this.textColor !== TEXT_COLOR_PRESETS[0]);
    }

    /** WebVTT çizim parçası: dosyadan altyazı açılınca bir kez indirilir, inince yeniden çizilir. */
    private loadAdvanced(): void {
        if (this.advLoading) return;
        this.advLoading = true;
        void import('./advanced').then(
            (m) => {
                this.adv = m;
                m.installCueStyles(this.layerEl);
                this.styleSource = null;
                this.onCueChange();
            },
            () => {
                this.advLoading = false;
            }
        );
    }

    /** Dosyanın STYLE blokları (değişince) güvenli CSS'e çevrilip katmana uygulanır. */
    private syncStyles(adv: Advanced): void {
        const blocks = this.activeTrack && isFileTrack(this.activeTrack) ? trackStyleBlocks(this.activeTrack) : [];
        if (blocks === this.styleSource) return;
        this.styleSource = blocks;
        const { css, rootBackground } = adv.compileCueStyles(blocks, STYLE_SCOPE);
        this.styleEl.textContent = css;
        this.layerEl.toggleAttribute('data-cue-styles', !!css);
        this.layerEl.toggleAttribute('data-cue-bg', rootBackground);
    }

    private readonly onCueChange = (): void => {
        const cues = this.activeTrack?.activeCues;
        for (const b of this.boxes) b.el.remove();
        this.boxes = [];
        this.bubbleEl.textContent = '';
        if (!this.activeTrack || !cues || cues.length === 0) {
            this.bubbleEl.classList.remove('hp-caption-visible');
            this.setTimed(false);
            return;
        }
        const own = isFileTrack(this.activeTrack);
        if (own && !this.adv) this.loadAdvanced();
        if (own && this.adv) {
            this.syncStyles(this.adv);
            const built = this.adv.buildCues(Array.from(cues) as VTTCue[], this.layerEl, this.bubbleEl);
            this.boxes = built.boxes;
            this.bubbleEl.classList.toggle('hp-caption-visible', built.inBubble > 0);
            this.fitBubble();
            this.layoutBoxes();
            this.setTimed(built.timed);
            return;
        }
        // Yayın izleri (HLS / CEA-608) ve parça inene kadar: tek balonda, tarayıcının HTML'i.
        for (let i = 0; i < cues.length; i++) {
            const cue = cues[i] as CueWithHtml;
            if (i > 0) this.bubbleEl.appendChild(document.createElement('br'));
            if (typeof cue.getCueAsHTML === 'function') this.bubbleEl.appendChild(cue.getCueAsHTML());
            else this.bubbleEl.appendChild(document.createTextNode(cue.text ?? ''));
        }
        this.bubbleEl.classList.add('hp-caption-visible');
        this.fitBubble();
        this.setTimed(false);
    };

    /** text-wrap: balance satırları kısaltır ama kutu geniş kalır: kutu en uzun satıra daralır. */
    private fitBubble(): void {
        const b = this.bubbleEl;
        b.style.width = '';
        if (!b.classList.contains('hp-caption-visible')) return;
        const range = document.createRange();
        range.selectNodeContents(b);
        let line = 0;
        for (const r of range.getClientRects()) line = Math.max(line, r.width);
        const cs = getComputedStyle(b);
        const inner = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        const gap = inner - Math.ceil(line) - 1;
        if (line > 0 && gap > 0) b.style.width = `${b.offsetWidth - gap}px`;
    }

    /** Karaoke zaman damgaları: oynarken geçen / gelen parçalar işaretlenir. */
    private setTimed(on: boolean): void {
        if (on !== this.timed) {
            this.timed = on;
            if (on) this.video.addEventListener('timeupdate', this.onTimedTick);
            else this.video.removeEventListener('timeupdate', this.onTimedTick);
        }
        if (on) this.onTimedTick();
    }

    private readonly onTimedTick = (): void => this.adv?.markTimed(this.layerEl, this.video.currentTime);

    /** Konumlu kutular videonun görüntü alanına (letterbox hariç) yerleşir, seek bar'ın üstüne taşmaz. */
    private layoutBoxes(): void {
        if (!this.boxes.length || !this.adv) return;
        const layer = this.layerEl.getBoundingClientRect();
        const v = this.video.getBoundingClientRect();
        let { width, height } = v;
        const vw = this.video.videoWidth;
        const vh = this.video.videoHeight;
        if (vw && vh && width && height) {
            const scale = Math.min(width / vw, height / vh);
            width = vw * scale;
            height = vh * scale;
        }
        const rect = { left: v.left - layer.left + (v.width - width) / 2, top: v.top - layer.top + (v.height - height) / 2, width, height };
        this.adv.layoutBoxes(this.boxes, rect, layer.height - this.bounds().min);
    }

    private bounds(): { min: number; max: number } {
        const areaRect = this.videoArea.getBoundingClientRect();
        const seekRect = this.seekBarEl.getBoundingClientRect();
        // Tepe boşluğu balonun kendi yüksekliği + sabit boşluk.
        const bubbleHeight = this.bubbleEl.getBoundingClientRect().height || 32;
        const topMargin = bubbleHeight + TOP_GAP_PX;
        // Kontroller görünürken seek bar'ın üstü, gizliyken (ya da seek bar gizliyse) videonun en altı.
        const bottomGap = Math.max(BOTTOM_GAP_MIN_PX, Math.round(areaRect.height * 0.04));
        const min =
            this.chromeVisible && seekRect.height > 0
                ? Math.max(0, Math.round(areaRect.bottom - seekRect.top + (this.videoArea.hasAttribute('data-compact') ? GAP_ABOVE_SEEKBAR_COMPACT_PX : GAP_ABOVE_SEEKBAR_PX)))
                : bottomGap;
        const max = Math.max(min, Math.round(areaRect.height - topMargin));
        return { min, max };
    }

    private pxForRow(rowIndex: number): number {
        const { min, max } = this.bounds();
        if (ROWS <= 1) return min;
        const ratio = rowIndex / (ROWS - 1);
        return Math.round(min + ratio * (max - min));
    }

    /**
     * Balonun EKRANDA şu an durduğu konum (bottom, px): yazılı `bottom` + o anki transform'un dikey kayması.
     * Sürükleme her karede bir kez çiziliyor — hızlı fırlatmada son hareket çizilmeden bırakılınca, son fare konumundan
     * başlayan animasyon balonu önce oraya ışınlıyordu (zıplama). Süren bir kayma animasyonunun ortası da böyle okunur.
     */
    private visualBottomPx(): number {
        const bottom = parseFloat(this.bubbleEl.style.bottom || '0');
        try {
            const transform = getComputedStyle(this.bubbleEl).transform;
            if (!transform || transform === 'none') return bottom;
            // translateY pozitif = aşağı = daha küçük bottom.
            return bottom - new DOMMatrixReadOnly(transform).m42;
        } catch {
            return bottom;
        }
    }

    /** FLIP: bottom anında yazılır, yalnızca transform animasyonlanır — bottom'u animasyonlamak bırakınca zıplatıyordu. */
    private setRowIndex(rowIndex: number, animate: boolean): void {
        this.rowIndex = Math.min(ROWS - 1, Math.max(0, rowIndex));
        const targetPx = this.pxForRow(this.rowIndex);
        const prevPx = this.visualBottomPx();

        if (animate && Math.abs(prevPx - targetPx) > 0.5) {
            this.bubbleEl.classList.add('hp-caption-no-transition');
            this.bubbleEl.style.bottom = `${targetPx}px`;
            // bottom azalınca balon aşağı iner — eski yerinde görünmesi için o kadar YUKARI (negatif Y) kaydırılır.
            // (İşaret ters olunca balon önce iki kat aşağı sıçrayıp sonra geri kayıyordu.)
            this.bubbleEl.style.transform = `translateX(-50%) translateY(${targetPx - prevPx}px)`;
            void this.bubbleEl.offsetHeight; // reflow'u zorla — sıradaki transform değişikliği animasyonlansın
            this.bubbleEl.classList.remove('hp-caption-no-transition');
            this.bubbleEl.style.transform = 'translateX(-50%)';
        } else {
            // Anında konumlanma da geçişsiz yazılır: sürükleme bitince transition yeniden açık — transform'u sıfırlamak
            // 240 ms'lik bir kaymaya dönüşüyor, balon (bottom zaten yeni yerindeyken) önce ters yöne fırlıyordu.
            this.bubbleEl.classList.add('hp-caption-no-transition');
            this.bubbleEl.style.transform = 'translateX(-50%)';
            this.bubbleEl.style.bottom = `${targetPx}px`;
            void this.bubbleEl.offsetHeight;
            this.bubbleEl.classList.remove('hp-caption-no-transition');
        }

        try {
            storageSet(STORAGE_KEY_ROW, String(this.rowIndex));
        } catch {
            /* gizli mod vb. — sessizce yoksay */
        }
    }

    /** Boyut değişimi (ör. fullscreen'e giriş) sonrası AYNI satıra, YENİ sınırlara göre yeniden konumlan — animasyonsuz (boyut değişimi anlık olmalı). */
    /** HopePlayerElement.setChromeOpacity'den — kontroller açılıp kapanınca balon yumuşakça yukarı/aşağı kayar (satır korunur). */
    setChromeVisible(visible: boolean): void {
        if (visible === this.chromeVisible) return;
        this.chromeVisible = visible;
        if (!this.dragging) this.setRowIndex(this.rowIndex, true);
        this.layoutBoxes();
    }

    recomputePosition(): void {
        this.layoutBoxes();
        if (this.dragging) return;
        this.setRowIndex(this.rowIndex, false);
    }

    private readonly onPointerDown = (e: PointerEvent): void => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        this.dragging = true;
        this.dragMoved = false;
        this.dragStartClientY = e.clientY;
        this.dragStartBottomPx = this.pxForRow(this.rowIndex);
        this.bubbleEl.setPointerCapture(e.pointerId);
        this.bubbleEl.classList.add('hp-caption-dragging');
        this.bubbleEl.addEventListener('pointermove', this.onPointerMove);
        this.bubbleEl.addEventListener('pointerup', this.onPointerUp);
        this.bubbleEl.addEventListener('pointercancel', this.onPointerUp);
    };

    private readonly onPointerMove = (e: PointerEvent): void => {
        if (!this.dragging) return;
        this.pendingDeltaPx = e.clientY - this.dragStartClientY;
        if (Math.abs(this.pendingDeltaPx) > DRAG_TAP_THRESHOLD_PX) this.dragMoved = true;
        if (this.rafId === null) this.rafId = requestAnimationFrame(this.applyPendingDrag);
    };

    private readonly applyPendingDrag = (): void => {
        this.rafId = null;
        if (!this.dragging) return;
        const { min, max } = this.bounds();
        // Aşağı sürüklemek (deltaPx pozitif) effective bottom'u AZALTMALI.
        const targetBottom = Math.min(max, Math.max(min, this.dragStartBottomPx - this.pendingDeltaPx));
        const translatePx = this.dragStartBottomPx - targetBottom;
        this.bubbleEl.style.transform = `translateX(-50%) translateY(${translatePx}px)`;
    };

    private readonly onPointerUp = (e: PointerEvent): void => {
        if (!this.dragging) return;
        this.dragging = false;
        this.bubbleEl.releasePointerCapture(e.pointerId);
        this.bubbleEl.removeEventListener('pointermove', this.onPointerMove);
        this.bubbleEl.removeEventListener('pointerup', this.onPointerUp);
        this.bubbleEl.removeEventListener('pointercancel', this.onPointerUp);
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        // Sınıfı kaldırmak transform'u değiştirmez — animasyon yine balonun ekrandaki yerinden başlar (bkz. visualBottomPx).
        this.bubbleEl.classList.remove('hp-caption-dragging');
        if (!this.dragMoved) return;
        const { min, max } = this.bounds();
        const finalBottom = Math.min(max, Math.max(min, this.dragStartBottomPx - this.pendingDeltaPx));
        const ratio = max > min ? (finalBottom - min) / (max - min) : 0;
        const snappedIndex = Math.round(ratio * (ROWS - 1));
        this.setRowIndex(snappedIndex, true);
    };

    destroy(): void {
        if (this.activeTrack) this.activeTrack.removeEventListener('cuechange', this.onCueChange);
        this.setTimed(false);
        this.resizeObserver.disconnect();
        if (this.rafId !== null) cancelAnimationFrame(this.rafId);
        this.bubbleEl.removeEventListener('pointerdown', this.onPointerDown);
    }
}
