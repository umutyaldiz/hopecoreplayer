import { createIcon } from '../icons/Icon';
import { replayAnim } from '../utils/anim';
import type { HopeLocaleStrings } from '../i18n/types';

export interface SettingsQualityOption {
    label: string;
    onSelect: () => void;
    /** Kilitli kalite (ödüllü reklamla açılır) — satırda kilit işareti; seçilince kilit açma akışı başlar. */
    locked?: boolean;
}

/** Kilit işareti (ikon fontunda yok). */
export const LOCK_SVG =
    '<svg class="hp-lock" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z"/></svg>';

export interface SettingsCaptionOption {
    label: string;
    onSelect: () => void;
}

export interface SettingsSubmenuItem {
    label: string;
    active: boolean;
    onSelect: () => void;
    /** Sağdaki değer metni (ör. "150%") — verilirse onay işareti yerine gösterilir. */
    value?: string;
    /** Verilirse satır bir alt menü açar (`onSelect` çağrılmaz) — iç içe menüler için (ör. Erişilebilirlik → Filtre). */
    children?: () => SettingsSubmenuDef;
    /** Seçince menü kapanmasın, aynı alt menü yeniden çizilsin (aç/kapa satırları). */
    keepOpen?: boolean;
}

/** Bir renk paleti satırındaki tek bir swatch — `value` hem swatch'ın KENDİ arkaplanı hem de uygulanacak CSS rengi. */
export interface SettingsColorOption {
    value: string;
    active: boolean;
    ariaLabel: string;
    onSelect: () => void;
}

/** Altyazı açıkken "Altyazı" alt menüsüne eklenen görünüm ayarları (boyut, renkler, konumu sıfırla). */
export interface SettingsCaptionAppearance {
    sizeLabel: string;
    getSizeOptions: () => SettingsSubmenuItem[];
    bgColorLabel: string;
    getBgColorOptions: () => SettingsColorOption[];
    textColorLabel: string;
    getTextColorOptions: () => SettingsColorOption[];
    resetPositionLabel: string;
    onResetPosition: () => void;
}

/** Plugin'lerin ana menüye kendi satır + alt menüsünü eklemesi için. */
export interface SettingsSubmenuDef {
    key: string;
    title: string;
    getValueLabel: () => string;
    getItems: () => SettingsSubmenuItem[];
}

/** Ana menüde tek bir aç/kapa satırı — alt menüye inmez. */
export interface SettingsToggleRow {
    label: string;
    getValueLabel: () => string;
    onToggle: () => void;
}

export type PanelId =
    | 'main'
    | 'speed'
    | 'quality'
    | 'captions'
    | 'captions-settings'
    | 'captions-size'
    | 'captions-bg'
    | 'captions-text'
    | `custom:${string}`;

/** Ayarlar butonu + popup: ana liste (Hız/Kalite/Altyazı) → alt liste. */

/**
 * Çözünürlükten rozet metni: kısa kenara göre 720+ → HD, 1440+ → 2K, 2160+ → 4K, 4320+ → 8K; altı → null (rozet yok).
 * Eşikler biraz aşağıda — kırpılmış kaynaklar (ör. 3840×1600 sinema oranı → kısa kenar 1600) bir alt sınıfa düşmesin
 * diye uzun kenar da sayılır.
 */
export function qualityBadgeText(width: number, height: number): string | null {
    if (!width || !height) return null;
    const short = Math.min(width, height);
    const long = Math.max(width, height);
    if (short >= 4000 || long >= 7600) return '8K';
    if (short >= 2000 || long >= 3800) return '4K';
    if (short >= 1400 || long >= 2500) return '2K';
    if (short >= 700 || long >= 1260) return 'HD';
    // HD altı: en yakın standart yükseklik ("480", "360", "240", "144") — "p" yok, rozet dar kalsın.
    return String(LOW_HEIGHTS.reduce((best, h) => (Math.abs(h - short) < Math.abs(best - short) ? h : best)));
}
const LOW_HEIGHTS = [144, 240, 360, 480, 540, 576];

type Panels = typeof import('../plugins/settings-panels');
/** Çizim parçası (sayfadaki tüm player'lar paylaşır). */
let panels: Panels | null = null;
let loading: Promise<Panels> | null = null;
const loadPanels = (): Promise<Panels> => (loading ??= import('../plugins/settings-panels').then((m) => (panels = m)));

/** Popover + Anchor Positioning varsa panel en üst katmanda açılır; yoksa eski (player içi) yerleşim. */
const topLayer = (): boolean => 'showPopover' in HTMLElement.prototype && !!globalThis.CSS?.supports?.('anchor-name: --a');

export class SettingsMenu {
    readonly el: HTMLDivElement;
    /** @internal */
    readonly button: HTMLButtonElement;
    private readonly badge: HTMLSpanElement;
    private readonly quickSlot: HTMLSpanElement;
    /** Paneli en son açan hızlı erişim butonu — aynı butona tekrar basınca kapatmak için. */
    private quickOwner: HTMLButtonElement | null = null;
    private readonly quickObserver: MutationObserver;
    private badgeEnabled = true;
    /** @internal settings-panels */
    readonly panel: HTMLDivElement;
    /** @internal */
    readonly video: HTMLVideoElement;
    /** @internal */
    playbackRates: number[];
    /** @internal */
    readonly labels: HopeLocaleStrings;

    /** @internal */
    qualities: SettingsQualityOption[] = [];
    /** @internal */
    activeQualityLabel: string;
    /** @internal */
    captions: SettingsCaptionOption[] = [];
    /** @internal */
    activeCaptionLabel: string;
    /** @internal */
    captionAppearance: SettingsCaptionAppearance | null = null;
    /** @internal */
    qrResumeToggle: SettingsToggleRow | null = null;
    private open = false;
    /** Menü açılıp kapanınca — HopePlayerElement açıkken kontrolleri otomatik gizlemez. */
    onOpenChange: ((open: boolean) => void) | null = null;
    private readonly panelObserver: MutationObserver;
    private popoverWatch: ResizeObserver | null = null;
    private readonly abort = new AbortController();
    /** @internal */
    currentPanel: PanelId = 'main';
    /** @internal */
    submenus: SettingsSubmenuDef[] = [];
    /** @internal Eklenti aç / kapa satırları. */
    readonly toggles = new Map<string, SettingsToggleRow>();

    constructor(video: HTMLVideoElement, playbackRates: number[], labels: HopeLocaleStrings) {
        this.video = video;
        this.playbackRates = playbackRates;
        this.labels = labels;
        this.activeQualityLabel = labels.autoQuality;
        this.activeCaptionLabel = labels.captionsOff;

        this.el = document.createElement('div');
        this.el.className = 'hp:relative';

        this.button = document.createElement('button');
        this.button.type = 'button';
        this.button.setAttribute('aria-label', labels.settings);
        this.button.className =
            'hp-chip hp:flex hp:items-center hp:justify-center hp:w-[var(--hp-ctrl-btn-size)] hp:h-[var(--hp-ctrl-btn-size)] hp:cursor-pointer';
        this.button.appendChild(createIcon('settings', 'hp:text-[length:var(--hp-ctrl-icon-size)]'));
        // Oynayan görüntünün çözünürlüğüne göre "HD" / "2K" / "4K" / "8K" rozeti — ayarlar ikonunun sağ üstünde.
        this.badge = document.createElement('span');
        this.badge.className = 'hp-quality-badge';
        this.badge.setAttribute('part', 'quality-badge');
        this.badge.setAttribute('aria-hidden', 'true');
        this.badge.hidden = true;
        for (const ev of ['resize', 'loadedmetadata', 'emptied']) video.addEventListener(ev, this.updateBadge, { signal: this.abort.signal });

        this.panel = document.createElement('div');
        this.panel.className =
            'hp-chip hp-chip-panel hp:hidden hp:absolute hp:bottom-full hp:right-0 hp:mb-2 hp:w-max hp:min-w-48 hp:max-w-[min(18rem,calc(100vw_-_1rem))] hp:max-h-64 hp:overflow-y-auto hp:text-sm hp:py-1';
        // Alt menüye geçince içerik yüksekliği değişir — yerleşimi yeniden hesapla.
        this.panelObserver = new MutationObserver(() => this.fit());
        this.panelObserver.observe(this.panel, { childList: true });
        if (topLayer()) {
            this.panel.popover = 'manual';
            // Ayarlar kutusu DOM'da taşınınca tarayıcı popover'ı sessizce kapatır — açık olmalıysa geri getir.
            this.popoverWatch = new ResizeObserver(() => {
                if (this.open && !this.panel.matches(':popover-open')) this.restack();
            });
            this.popoverWatch.observe(this.panel);
        }

        // Buton + rozet kendi konumlanmış kutusunda (rozet ona göre köşeye oturur); yanında hızlı erişim butonları,
        // panel ise hepsinin üstünde (sağa hizalı) açılır.
        const buttonWrap = document.createElement('span');
        buttonWrap.className = 'hp:relative hp:flex';
        buttonWrap.appendChild(this.button);
        // Rozet butonun DIŞINDA (kardeş, aynı konumlanmış kapsayıcıda): içinde olsaydı görünen "HD" metni butonun adıyla
        // ("Ayarlar") çelişirdi (WCAG 2.5.3, axe label-content-name-mismatch). pointer-events: none — tık butona geçer.
        buttonWrap.appendChild(this.badge);
        // Hızlı erişim butonları (ör. açık erişilebilirlik özellikleri) ayarlar butonunun sağında — panel bunların üstünde
        // açılır; aynı kapsayıcıda oldukları için tıklamaları "menü dışına tıklama" sayılmaz.
        this.quickSlot = document.createElement('span');
        this.quickSlot.className = 'hp-quick-slot hp:flex hp:items-center hp:gap-1';
        this.quickSlot.hidden = true;
        // Boşken yer kaplamasın (grup aralığı) — buton eklenip çıkarıldıkça.
        this.quickObserver = new MutationObserver(() => {
            this.quickSlot.hidden = this.quickSlot.childElementCount === 0;
            if (this.quickOwner && !this.quickOwner.isConnected) this.quickOwner = null;
        });
        this.quickObserver.observe(this.quickSlot, { childList: true });
        this.el.className = 'hp:relative hp:flex hp:items-center hp:gap-1';
        this.el.append(buttonWrap, this.quickSlot, this.panel);

        this.button.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggle();
        });
        // Esc menüyü kapatır, odak ayarlar butonuna döner.
        this.el.addEventListener(
            'keydown',
            (e) => {
                if (e.key !== 'Escape' || !this.open) return;
                e.stopPropagation();
                this.close();
                this.button.focus({ preventScroll: true });
            },
            { signal: this.abort.signal }
        );
        // Çizim parçası: fare / odak yaklaşınca ya da boşta önceden yüklenir — açılışta beklenmez.
        for (const ev of ['pointerenter', 'focusin', 'touchstart']) this.el.addEventListener(ev, () => void loadPanels(), { once: true, passive: true, signal: this.abort.signal });
        const idle = (globalThis as { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
        if (idle) idle(() => void loadPanels(), { timeout: 4000 });
        else setTimeout(() => void loadPanels(), 2000);
    }

    /** Çizim parçası hazırsa hemen, değilse yüklenince (menü hâlâ açıksa) çizer. */
    private draw(fn: (m: Panels) => void): void {
        if (panels) fn(panels);
        else void loadPanels().then((m) => this.open && fn(m));
    }

    /** @internal Açıksa yerleşimi player'a göre ayarlar (parça yüklüyse — menü açıkken hep yüklü). */
    fit(): void {
        if (this.open) panels?.fit(this);
    }

    /** @internal Açık paneli yeniden çizer. */
    render(): void {
        this.draw((m) => m.render(this));
    }

    /** @internal Hız / altyazı görünüm panelleri. */
    showPanel(id: PanelId): void {
        this.currentPanel = id;
        this.draw((m) => this.currentPanel === id && m.renderPanel(this, id));
    }

    /**
     * Ayarlar butonunun sağına hızlı erişim butonu ekler; `def` verilen alt menüyü doğrudan açar (aynı butona tekrar
     * basınca kapanır). `parents`: alt menüdeki "geri" satırının döneceği üst menüler. Kaldırmak için `btn.remove()`.
     */
    addQuickButton(btn: HTMLButtonElement, getDef: () => SettingsSubmenuDef, getParents: () => SettingsSubmenuDef[] = () => []): void {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const def = getDef();
            if (this.open && this.currentPanel === `custom:${def.key}` && this.quickOwner === btn) {
                this.close();
                return;
            }
            this.openSubmenu(def, getParents());
            this.quickOwner = btn;
        });
        this.quickSlot.appendChild(btn);
    }

    /** Menüyü doğrudan bir alt menüde açar (hızlı erişim butonları için). */
    openSubmenu(def: SettingsSubmenuDef, parents: SettingsSubmenuDef[] = []): void {
        if (!this.open) {
            this.open = true;
            this.el.setAttribute('data-open', '');
            this.lastPanelKey = null;
            this.show(true);
            this.onOpenChange?.(true);
        }
        this.currentPanel = `custom:${def.key}`;
        this.draw((m) => {
            m.renderSubmenu(this, def, parents);
            m.fit(this);
        });
    }

    /**
     * `options.playbackRates` — menüdeki hızlar (sıralanır, tekrarlar atılır, geçersizler yok sayılır). Boş dizi: "Oynatma
     * hızı" satırı kalkar. Liste o anki hızı içermiyorsa ve 1 (normal) listedeyse hız 1'e döner — menüde seçili satır
     * olmayan bir hızda kalınmasın.
     */
    setPlaybackRates(rates: number[]): void {
        this.playbackRates = [...new Set(rates.filter((r) => Number.isFinite(r) && r > 0 && r <= 16))].sort((a, b) => a - b);
        if (this.playbackRates.length && !this.playbackRates.includes(this.video.playbackRate) && this.playbackRates.includes(1)) this.video.playbackRate = 1;
        if (this.open && (this.currentPanel === 'main' || this.currentPanel === 'speed')) this.draw((m) => m.renderMain(this));
    }

    /** `options.qualityBadge` — false ise rozet hiç gösterilmez. */
    setQualityBadgeEnabled(enabled: boolean): void {
        this.badgeEnabled = enabled;
        this.updateBadge();
    }

    /**
     * Rozet gerçekten oynayan görüntüden okunur (`videoWidth` / `videoHeight`): menüde "Otomatik" seçiliyken de ABR'nin
     * o an indirdiği kaliteyi gösterir; MP4, hls.js ve Safari'nin kendi HLS oynatıcısında aynı çalışır. Dikey videoda
     * kısa kenar sayılır (1080×1920 → HD). Ses modu / görüntüsüz kaynakta rozet yok.
     */
    /** Son çizilen panel — değişince içerik kayarak gelir (ileri / geri); aynı panel tazelenirse kaymaz. */
    private lastPanelKey: string | null = null;
    /** @internal */
    navBack = false;

    /** @internal Panel çizilmeden önce: kayma yönü (`data-dir`) — yeni satırlar bu yönde kayarak gelir. */
    beginRender(key: string): void {
        const dir = this.lastPanelKey === null || key === this.lastPanelKey ? '' : this.navBack ? 'back' : 'fwd';
        this.navBack = false;
        this.lastPanelKey = key;
        this.panel.dataset.dir = dir;
    }

    private readonly updateBadge = (): void => {
        const text = this.badgeEnabled ? qualityBadgeText(this.video.videoWidth, this.video.videoHeight) : null;
        // Kalite değişince (ör. ABR yükseltti) rozet kısa bir "pop" yapar.
        const prev = this.badge.textContent;
        if (text && prev && prev !== text) replayAnim(this.badge);
        this.badge.textContent = text ?? '';
        this.badge.hidden = !text;
        if (text) this.badge.setAttribute('data-quality', text);
        else this.badge.removeAttribute('data-quality');
        this.badge.toggleAttribute('data-low', !!text && /^\d+$/.test(text));
    };

    /** Kalite menüsünün o anki içeriği (player API'si okur). */
    get qualityState(): { options: readonly SettingsQualityOption[]; active: string } {
        return { options: this.qualities, active: this.activeQualityLabel };
    }

    setQualities(options: SettingsQualityOption[], activeLabel: string): void {
        this.qualities = options;
        this.activeQualityLabel = activeLabel;
        if (this.currentPanel === 'main' || this.currentPanel === 'quality') this.render();
    }

    setCaptions(options: SettingsCaptionOption[], activeLabel: string): void {
        this.captions = options;
        this.activeCaptionLabel = activeLabel;
        if (this.currentPanel === 'main' || this.currentPanel === 'captions') this.render();
    }

    /** Seçili altyazıyı dışarıdan günceller (ör. iOS native tam ekranda yapılan seçim) — seçenekler aynı kalır. */
    setActiveCaption(label: string): void {
        if (this.activeCaptionLabel === label) return;
        this.activeCaptionLabel = label;
        if (this.currentPanel === 'main' || this.currentPanel === 'captions') this.render();
    }

    /** Altyazı AÇIKKEN "Altyazı" alt menüsüne eklenecek Boyut/Renk/Konum satırları — `null` kaldırır. */
    setCaptionAppearance(appearance: SettingsCaptionAppearance | null): void {
        this.captionAppearance = appearance;
        if (
            this.currentPanel === 'captions' ||
            this.currentPanel === 'captions-settings' ||
            this.currentPanel === 'captions-size' ||
            this.currentPanel === 'captions-bg' ||
            this.currentPanel === 'captions-text'
        ) {
            this.render();
        }
    }

    /** Ana menüye tek aç/kapa satırı ekler (ör. QrResume). */
    setQrResumeToggle(toggle: SettingsToggleRow | null): void {
        this.qrResumeToggle = toggle;
        if (this.currentPanel === 'main') this.render();
    }

    /** Plugin'lerin (ör. dubbing) ana menüye kendi satır + alt menüsünü eklemesi için. */
    registerSubmenu(def: SettingsSubmenuDef): void {
        this.submenus = this.submenus.filter((s) => s.key !== def.key);
        this.submenus.push(def);
        if (this.currentPanel === 'main') this.render();
    }

    /** Aç / kapa satırı ekler (aynı anahtar yerine geçer). */
    registerToggle(key: string, row: SettingsToggleRow): void {
        this.toggles.set(key, row);
        if (this.open && this.currentPanel === 'main') this.render();
    }

    unregisterToggle(key: string): void {
        if (!this.toggles.delete(key)) return;
        if (this.open && this.currentPanel === 'main') this.render();
    }

    unregisterSubmenu(key: string): void {
        this.submenus = this.submenus.filter((s) => s.key !== key);
        if (this.currentPanel === 'main' || this.currentPanel === `custom:${key}`) this.draw((m) => m.renderMain(this));
    }

    private toggle(): void {
        this.open ? this.close() : this.openMenu();
    }

    private openMenu(): void {
        this.open = true;
        this.el.setAttribute('data-open', '');
        this.lastPanelKey = null;
        this.currentPanel = 'main';
        this.show(true);
        this.draw((m) => {
            m.renderMain(this);
            m.fit(this);
        });
        this.onOpenChange?.(true);
    }

    get isOpen(): boolean {
        return this.open;
    }

    /** Açıksa menü panelinin ekran dikdörtgeni (tooltip çakışma kontrolü için). */
    get panelRect(): DOMRect | null {
        return this.open ? this.panel.getBoundingClientRect() : null;
    }

    /** Düzen değişince (ör. kompakt ↔ normal) açık menüyü kapat — eski konumunda asılı kalmasın. */
    closeMenu(): void {
        if (this.open) this.close();
    }

    /** @internal */
    close(): void {
        this.open = false;
        this.el.removeAttribute('data-open');
        this.quickOwner = null;
        this.show(false);
        this.onOpenChange?.(false);
    }

    /** Paneli gösterir / gizler; popover ise en üst katmana alınır. */
    private show(on: boolean): void {
        this.panel.classList.toggle('hp:hidden', !on);
        if (!this.panel.popover || !this.panel.isConnected) return;
        try {
            if (on) this.panel.showPopover();
            else this.panel.hidePopover();
        } catch {
            /* zaten açık / kapalı */
        }
    }

    /** Tam ekrana girince ya da player taşınınca panel yeniden en üste alınır. */
    private readonly restack = (): void => {
        if (!this.open || !this.panel.popover) return;
        this.show(false);
        this.show(true);
        this.fit();
    };

    /** PiP penceresi gibi ek bir belgede de dışarı tıklayınca kapansın. */
    readonly onDocumentClick = (e: MouseEvent): void => {
        // composedPath(): Shadow DOM'da e.target host'a retarget edilir; contains() menünün kendi satırlarını "dışarı tıklama" sanardı.
        if (this.open && !e.composedPath().includes(this.el)) this.close();
    };

    /** Dil sonradan değişince statik buton etiketini tazeler + mevcut panel zaten güncel `this.labels`'ı okuyarak yeniden render edilir. */
    refreshLabels(): void {
        this.button.setAttribute('aria-label', this.labels.settings);
        this.render();
    }

    /** Dışarı tıklayınca kapanma (sayfa dinleyicisi; ControlBar bağlanınca kurar). */
    private doc: AbortController | null = null;
    connect(): void {
        // Taşınan player'da açık menü sayfadan çıkınca gizlenir — yeniden göster.
        this.restack();
        if (this.doc) return;
        this.doc = new AbortController();
        document.addEventListener('click', this.onDocumentClick, { capture: true, signal: this.doc.signal });
        document.addEventListener('fullscreenchange', this.restack, { signal: this.doc.signal });
    }

    disconnect(): void {
        this.doc?.abort();
        this.doc = null;
    }

    destroy(): void {
        this.disconnect();
        this.abort.abort();
        this.panelObserver.disconnect();
        this.quickObserver.disconnect();
        this.popoverWatch?.disconnect();
    }
}
