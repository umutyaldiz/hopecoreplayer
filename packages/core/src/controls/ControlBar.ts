import { applyShortcut } from '../keyboard/keys';
import { SeekBar, LIVE_EDGE_TOLERANCE_SEC } from './SeekBar';
import { VolumePanel, type VolumePanelAdHooks } from './VolumePanel';
import { SettingsMenu, type SettingsCaptionOption, type SettingsQualityOption } from './SettingsMenu';
import { formatTime } from '../utils/format-time';
import { seekBy } from '../utils/seek-by';
import { createIcon, setIconName } from '../icons/Icon';
import { replayAnim } from '../utils/anim';
import type { HopeLocaleStrings } from '../i18n/types';

/** `title` bilerek set edilmiyor — tooltip'i Tooltip.ts gösteriyor, native tooltip üstüne binmesin. */
/** Player bu genişliğin (px) altındaysa kompakt (mobil) düzen: sağ grup üst sağa, tam ekran altta. */
const COMPACT_MAX_WIDTH = 480;
/** Mobil düzen için dokunmatik (fare yok). */
const TOUCH_QUERY = '(hover: none) and (pointer: coarse)';
/** Bundan kısa beklemelerde (ms) yükleme halkası hiç görünmez — kısa takılmalarda yanıp sönmesin. */
const LOADING_RING_DELAY_MS = 150;
/** Göründüyse halka en az bu kadar (ms) kalır — açılıp hemen kapanarak yanıp sönmesin. */
const LOADING_RING_MIN_MS = 400;

/** Altyazı (CC) ikonu: yuvarlatılmış kutu + "CC". */
const CC_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/>' +
    '<path d="M10.6 10.3a2.2 2.2 0 1 0 0 3.4M16.4 10.3a2.2 2.2 0 1 0 0 3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

/** Tam ekran ikonu: dört köşe parantezi (giriş hâli; çıkışta CSS ile her köşe kendi merkezinde 180° döner). */
const FULLSCREEN_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<path class="hp-fs-c hp-fs-tl" d="M4 9V4h5"/><path class="hp-fs-c hp-fs-tr" d="M15 4h5v5"/>' +
    '<path class="hp-fs-c hp-fs-br" d="M20 15v5h-5"/><path class="hp-fs-c hp-fs-bl" d="M9 20H4v-5"/></svg>';

/** Sarma butonu: yuvarlak ok ikonu + ortasında süre. */
const LOADING_START_EVENTS = ['waiting', 'seeking'] as const;
const LOADING_END_EVENTS = ['playing', 'canplay', 'canplaythrough', 'seeked', 'pause', 'error', 'emptied'] as const;

function skipButton(direction: 'back' | 'forward', part: string): { btn: HTMLButtonElement; num: HTMLSpanElement } {
    const { btn } = iconButton('', `skip-${direction}`);
    btn.classList.add('hp-skip-btn');
    btn.setAttribute('part', part);
    const num = document.createElement('span');
    num.className = 'hp-skip-num';
    num.setAttribute('aria-hidden', 'true');
    btn.appendChild(num);
    btn.style.display = 'none';
    return { btn, num };
}

/** Değişmeyen değeri yeniden yazma (timeupdate saniyede ~4 kez gelir). */
function setText(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
}
function setDisplay(el: HTMLElement, shown: boolean): void {
    const v = shown ? '' : 'none';
    if (el.style.display !== v) el.style.display = v;
}

function setButtonLabel(btn: HTMLButtonElement, label: string): void {
    btn.setAttribute('aria-label', label);
}

/** `shortcut`: Tooltip.ts'in gösterdiği küçük "pill" (ör. "F") — yalnızca `KeyboardController`'daki GERÇEK bir tuşla birebir eşleşiyorsa veriliyor, uydurma değil. */
function iconButton(label: string, iconName: string, shortcut?: string): { btn: HTMLButtonElement; icon: HTMLElement } {
    const btn = document.createElement('button');
    btn.type = 'button';
    setButtonLabel(btn, label);
    if (shortcut) btn.dataset.shortcut = shortcut;
    // hp-chip: tema yüzeyi; boyut --hp-ctrl-* token'larından (fullscreen/dokunmatikte büyür).
    btn.className =
        'hp-chip hp:flex hp:items-center hp:justify-center hp:w-[var(--hp-ctrl-btn-size)] hp:h-[var(--hp-ctrl-btn-size)] hp:cursor-pointer hp:shrink-0';
    const icon = createIcon(iconName, 'hp:text-[length:var(--hp-ctrl-icon-size)]');
    btn.appendChild(icon);
    return { btn, icon };
}

export interface ControlBarCallbacks {
    onRequestFullscreen: () => void;
    onExitFullscreen: () => void;
    isFullscreen: () => boolean;
    /** Reklam modunda oynat/duraklat reklamı yönetir — IMA reklamı içerikten ayrı bir video'da oynatır. */
    isAdActive: () => boolean;
    adTogglePlay: () => void;
    adIsPaused: () => boolean;
    adVolume: VolumePanelAdHooks;
    /** hls.js'in hedef canlı konumu (canlı ucun ~3 segment gerisi) — rozet "geride" kararı ve "canlıya dön" için. */
    liveSyncPosition?(): number | null;
    /** Canlı yayında canlı uca gelindi / geride kalındı (`behind`: saniye). */
    onLiveState?(atLiveEdge: boolean, behind: number): void;
    /**
     * Oynat/duraklat butonu ve klavyeden önce sorulur — true dönerse tıklama orada işlenmiştir.
     * Preroll beklenirken basılan "duraklat" beklemeyi iptal eder (video zaten duraklatılmış durumda).
     */
    interceptTogglePlay?(): boolean;
    /** Yükleme halkası (medya takılması ya da preroll beklemesi) açıldı / kapandı — kontroller bu sırada gizlenmesin. */
    onLoadingChange?(loading: boolean): void;
    /** PiP butonu: true dönerse player işledi (Document PiP), yoksa normal PiP. */
    onTogglePip?(): boolean;
}

/** Alt kontrol çubuğunu kurar; alt bileşenleri (SeekBar/VolumePanel/SettingsMenu) birleştirir. */
/** Kontrol çubuğu sıralaması (`controlsOrder`). */
export interface ControlsOrder {
    left?: readonly string[];
    right?: readonly string[];
}

export class ControlBar {
    readonly el: HTMLDivElement;
    readonly seekBar: SeekBar;
    readonly volumePanel: VolumePanel;
    readonly settingsMenu: SettingsMenu;

    private readonly video: HTMLVideoElement;
    private readonly labels: HopeLocaleStrings;
    private readonly playButton: HTMLButtonElement;
    private readonly playIcon: HTMLElement;
    private readonly pipButton: HTMLButtonElement;
    /** Kompakt düzende kalabalık sağ grubu daraltan / açan ok ("‹" ↔ "›"). */
    private readonly moreBtn: HTMLButtonElement;
    private moreOpen = false;
    private readonly skipBack: { btn: HTMLButtonElement; num: HTMLSpanElement };
    private readonly skipForward: { btn: HTMLButtonElement; num: HTMLSpanElement };
    /** Etkin sarma süreleri (sn); null = buton gizli. */
    private skipSeconds: { back: number | null; forward: number | null } = { back: null, forward: null };
    private seekingEnabled = true;
    private readonly leftGroup: HTMLDivElement;
    private loadingTimer: ReturnType<typeof setTimeout> | null = null;
    /** Medya halkasının kapanması (en az görünme süresi dolunca). */
    private loadingOffTimer: ReturnType<typeof setTimeout> | null = null;
    private mediaLoadingAt = 0;
    /** Halkayı açık tutan sebepler: 'media' (buffer bekleniyor) ve player'ın verdikleri (ör. 'preroll'). */
    private readonly loadingReasons = new Set<string>();
    /** Preroll beklenirken video duraklatılmış olsa da kullanıcı oynatmak istedi — buton "duraklat" görünür. */
    private pendingPlay = false;
    /** Sarma butonuyla sarıldığında (sn, negatif = geri) — sarma bildirimi için. */
    onSkip: ((delta: number) => void) | null = null;
    private readonly fullscreenButton: HTMLButtonElement;
    private readonly fullscreenIcon: HTMLElement;
    private readonly timeLabel: HTMLButtonElement;
    /** Reklam sırasında süre etiketinin yerinde: "Reklam 2/3 · 0:12". */
    private readonly adInfoEl: HTMLSpanElement;
    private showRemaining = false;
    /** Kompakt düzende (player < 480px) sağ grubun taşındığı üst bar; tam ekran altta kalır. */
    readonly topEl: HTMLDivElement;
    readonly bottomRow: HTMLDivElement;
    private readonly rightGroup: HTMLDivElement;
    private readonly fullscreenSlot: HTMLDivElement;
    private compact = false;
    /** options.mobileLayout — dar + dokunmatik ekranda sade alt satır (tailwind.css `[data-mobile]`). */
    private mobileLayout: boolean | 'always' = 'always';
    private mobile = false;
    /** Mobil düzen açılıp kapandığında (çift dokunuşla sarma buna bağlı). */
    onMobileChange: ((mobile: boolean) => void) | null = null;
    /** İnce ses çubuğu (audio.layout: 'compact'): dar ekranda da tek satır — üst bar yok. */
    private forceInline = false;
    /** İnce ses çubuğunda başlık / sanatçı (+ çalarken ekolayzır) — boşluk elemanının içinde. */
    private barMetaEl: HTMLDivElement | null = null;
    private spacerEl!: HTMLDivElement;
    private readonly resizeObserver: ResizeObserver;
    private readonly abort = new AbortController();
    /** Sayfa geneli dinleyiciler: ayrılınca kalkar, bağlanınca geri gelir. */
    private page: AbortController | null = null;
    private readonly liveBadge: HTMLButtonElement;
    private readonly liveText: HTMLSpanElement;
    private adMode = false;
    private hideLiveSeekBar = false;
    /** Ses modu: tam ekran / PiP yok — dar düzende tam ekran kutusu da boş kalmasın. */
    private audioMode = false;
    private showPipButton = true;
    private showFullscreenButton = true;
    private readonly callbacks: ControlBarCallbacks;
    private row!: HTMLDivElement;
    private extraButtonAnchor!: HTMLElement;
    private ringEl!: HTMLElement;
    /** Kullanıcının sıralaması (`controlsOrder`); null = varsayılan. */
    private order: ControlsOrder | null = null;
    /** Doğal (varsayılan) sıra ve grup: kuruluş sırası + eklentilerin eklendiği yer. Sıralama hep buradan kurulur. */
    private natural: Array<{ el: HTMLElement; group: 'left' | 'right' }> = [];

    constructor(video: HTMLVideoElement, playbackRates: number[], callbacks: ControlBarCallbacks, labels: HopeLocaleStrings) {
        this.video = video;
        this.callbacks = callbacks;
        this.labels = labels;

        this.el = document.createElement('div');
        this.el.setAttribute('part', 'control-bar');
        // pointer-events-none: kapsayıcı alt şeridin tamamını kaplıyor; açık olsaydı boş alanlar reklamın
        // "Reklamı Geç" butonu dahil alttaki tıklamaları yutardı. Yalnızca gerçek yüzeyler pointer-events-auto.
        this.el.className =
            'hp:absolute hp:inset-x-0 hp:bottom-0 hp:flex hp:flex-col hp:gap-1 hp:px-3 hp:pb-2 hp:pt-6 hp:pointer-events-none ' +
            'hp:transition-opacity hp:duration-200';

        this.seekBar = new SeekBar(video, labels);
        this.seekBar.el.classList.add('hp:pointer-events-auto');
        // Canlıda seek bar'ın sağ ucu = canlı rozetinin ölçtüğü hedef (hls.js'in canlı konumu).
        this.seekBar.liveTarget = () => this.callbacks.liveSyncPosition?.() ?? null;
        this.el.appendChild(this.seekBar.el);

        const row = document.createElement('div');
        row.className = 'hp:flex hp:items-center hp:gap-2';
        this.el.appendChild(row);
        this.bottomRow = row;

        // Sol küme: oynat/duraklat + ses + süre — kendi transparan "pill"
        // yüzeyini paylaşıyor (`.hp-group`, theme/tailwind.css).
        const leftGroup = document.createElement('div');
        leftGroup.className = 'hp-group hp-group-left hp:flex hp:items-center hp:gap-1 hp:px-1.5 hp:py-1 hp:shrink-0 hp:pointer-events-auto';
        row.appendChild(leftGroup);
        this.leftGroup = leftGroup;

        // Yükleme halkası: medya beklenirken grubun kenarında dolaşan ışık (tailwind.css `.hp-loading-ring`).
        const ring = document.createElement('span');
        ring.className = 'hp-loading-ring';
        ring.setAttribute('aria-hidden', 'true');
        this.ringEl = ring;
        // Dış katman parıltı (filter), iç katman kenara kırpan maske — filter maskeden önce uygulandığı için ayrı.
        const ringMask = document.createElement('span');
        ringMask.className = 'hp-loading-ring-mask';
        ringMask.appendChild(document.createElement('span'));
        ring.appendChild(ringMask);
        leftGroup.appendChild(ring);

        const play = iconButton(labels.play, 'play', 'K');
        // Oynat ↔ duraklat dönüşümü: üçgen iki yarıdan, duraklat iki çubuktan — clip-path geçişiyle (CSS .hp-pp).
        play.icon.classList.add('hp-pp');
        play.icon.append(document.createElement('span'), document.createElement('span'));
        this.playButton = play.btn;
        this.playIcon = play.icon;
        this.playButton.setAttribute('part', 'play-pause-button');
        this.playButton.dataset.ctrl = 'play';
        this.playButton.addEventListener('click', () => this.togglePlay());
        leftGroup.appendChild(this.playButton);

        this.skipBack = skipButton('back', 'skip-back-button');
        this.skipBack.btn.addEventListener('click', () => this.skip(-(this.skipSeconds.back ?? 0)));
        this.skipForward = skipButton('forward', 'skip-forward-button');
        this.skipForward.btn.addEventListener('click', () => this.skip(this.skipSeconds.forward ?? 0));
        this.skipBack.btn.dataset.ctrl = 'skipBack';
        this.skipForward.btn.dataset.ctrl = 'skipForward';
        leftGroup.append(this.skipBack.btn, this.skipForward.btn);

        this.volumePanel = new VolumePanel(video, labels, callbacks.adVolume);
        this.volumePanel.el.dataset.ctrl = 'volume';
        leftGroup.appendChild(this.volumePanel.el);

        this.timeLabel = document.createElement('button');
        this.timeLabel.type = 'button';
        this.timeLabel.setAttribute('part', 'time-display');
        this.timeLabel.dataset.ctrl = 'time';
        this.timeLabel.className =
            'hp:text-xs hp:text-on-surface hp:tabular-nums hp:whitespace-nowrap hp:px-1 hp:bg-transparent hp:border-0 hp:cursor-pointer hp:select-none hp:p-0 hp:hover:opacity-80 hp:transition-opacity hp:rounded';
        this.timeLabel.textContent = '0:00 / 0:00';
        this.timeLabel.addEventListener('click', this.onTimeClick);
        leftGroup.appendChild(this.timeLabel);

        this.adInfoEl = document.createElement('span');
        this.adInfoEl.setAttribute('part', 'ad-countdown');
        this.adInfoEl.className = 'hp:text-xs hp:text-on-surface hp:tabular-nums hp:whitespace-nowrap hp:px-1 hp:select-none';
        this.adInfoEl.setAttribute('aria-live', 'off');
        this.adInfoEl.style.display = 'none';

        // Canlı yayında (duration === Infinity) süre etiketinin YERİNE —
        // YouTube tarzı "● CANLI": canlı uçtayken nokta kırmızı, geriye
        // sarılmışsa gri ve tıklayınca canlı uca döner.
        this.liveBadge = document.createElement('button');
        this.liveBadge.type = 'button';
        this.liveBadge.className = 'hp-live-badge';
        this.liveBadge.setAttribute('part', 'live-badge');
        this.liveBadge.setAttribute('aria-label', labels.goToLive);
        const liveDot = document.createElement('span');
        liveDot.className = 'hp-live-dot';
        this.liveText = document.createElement('span');
        this.liveText.textContent = labels.live;
        this.liveBadge.append(liveDot, this.liveText);
        this.liveBadge.style.display = 'none';
        this.liveBadge.addEventListener('click', this.goToLive);
        leftGroup.appendChild(this.liveBadge);
        // Süre etiketi / canlı rozetinden sonra (reklam sırasında ikisi de gizli, gösterge onların yerinde görünür).
        leftGroup.appendChild(this.adInfoEl);

        const spacer = document.createElement('div');
        spacer.className = 'hp:flex-1 hp:min-w-0';
        row.appendChild(spacer);
        this.spacerEl = spacer;

        // Sağ küme: ayarlar + plugin'lerin addButton/addElement ile eklediği
        // kendi butonları (ayarlardan ÖNCE eklenir) + PIP + tam ekran — aynı
        // pill yüzeyi.
        const rightGroup = document.createElement('div');
        rightGroup.className = 'hp-group hp:flex hp:items-center hp:gap-1 hp:px-1.5 hp:py-1 hp:shrink-0 hp:pointer-events-auto';
        row.appendChild(rightGroup);
        this.rightGroup = rightGroup;

        // Altyazı (CC) aç / kapat — yalnızca altyazı varken görünür; açıkken altında vurgu çizgisi.
        const cc = iconButton(labels.captionsTurnOn, CC_SVG, 'C');
        this.captionsButton = cc.btn;
        this.captionsButton.setAttribute('part', 'captions-button');
        this.captionsButton.setAttribute('aria-pressed', 'false');
        this.captionsButton.classList.add('hp-cc');
        this.captionsButton.dataset.ctrl = 'captions';
        this.captionsButton.style.display = 'none';
        this.captionsButton.addEventListener('click', () => this.onCaptionsToggle?.());
        rightGroup.appendChild(this.captionsButton);

        this.settingsMenu = new SettingsMenu(video, playbackRates, labels);
        this.settingsMenu.el.dataset.ctrl = 'settings';
        rightGroup.appendChild(this.settingsMenu.el);
        this.extraButtonAnchor = this.settingsMenu.el;
        this.row = rightGroup;

        const pip = iconButton(labels.pip, 'pip');
        this.pipButton = pip.btn;
        this.pipButton.dataset.ctrl = 'pip';
        this.pipButton.addEventListener('click', () => this.togglePip());
        rightGroup.appendChild(this.pipButton);

        const more = iconButton(labels.moreControls, 'chevron-left');
        this.moreBtn = more.btn;
        this.moreBtn.classList.add('hp-more');
        this.moreBtn.hidden = true;
        this.moreBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.moreOpen = !this.moreOpen;
            this.updateOverflow();
        });
        rightGroup.appendChild(this.moreBtn);
        this.settingsMenu.el.classList.add('hp-settings');
        // Eklentiler butonlarını sonradan gösterip gizliyor (ör. Cast cihaz bulunca) — sayım güncel kalsın.
        new MutationObserver(() => this.updateOverflow()).observe(rightGroup, { childList: true, subtree: true, attributeFilter: ['style', 'hidden'] });

        // Dört köşe parantez: tam ekrana girişte dışa, tam ekrandayken içe bakar (köşeler kendi merkezinde döner).
        const fullscreen = iconButton(labels.fullscreenEnter, FULLSCREEN_SVG, 'F');
        fullscreen.icon.classList.add('hp-fs-icon');
        this.fullscreenButton = fullscreen.btn;
        this.fullscreenIcon = fullscreen.icon;
        this.fullscreenButton.dataset.ctrl = 'fullscreen';
        this.fullscreenButton.addEventListener('click', () => this.toggleFullscreen());
        rightGroup.appendChild(this.fullscreenButton);
        this.natural = [
            ...[this.playButton, this.skipBack.btn, this.skipForward.btn, this.volumePanel.el, this.timeLabel].map((el) => ({ el, group: 'left' as const })),
            ...[this.captionsButton, this.settingsMenu.el, this.pipButton, this.fullscreenButton].map((el) => ({ el, group: 'right' as const })),
        ];
        // PiP desteklenmiyorsa baştan gizli (applyButtonVisibility).
        if (!document.pictureInPictureEnabled) this.pipButton.style.display = 'none';

        this.topEl = document.createElement('div');
        this.topEl.className = 'hp-top-bar';
        this.topEl.setAttribute('part', 'top-bar');
        this.fullscreenSlot = document.createElement('div');
        this.fullscreenSlot.className = 'hp-group hp:items-center hp:px-1.5 hp:py-1 hp:shrink-0 hp:pointer-events-auto';
        this.fullscreenSlot.style.display = 'none';
        row.appendChild(this.fullscreenSlot);

        this.resizeObserver = new ResizeObserver(() => this.updateLayout());
        this.resizeObserver.observe(this.el);

        this.connect();
        const o = { signal: this.abort.signal };
        video.addEventListener('play', this.renderPlayState, o);
        video.addEventListener('pause', this.renderPlayState, o);
        video.addEventListener('timeupdate', this.renderTime, o);
        video.addEventListener('loadedmetadata', this.renderTime, o);
        video.addEventListener('durationchange', this.renderTime, o);
        video.addEventListener('progress', this.renderTime, o);
        // Kaynak değişince süre NaN'a döner ama durationchange gelmez — önceki videonun "0:00 / 0:15"u kalmasın.
        video.addEventListener('emptied', this.renderTime, o);
        for (const ev of LOADING_START_EVENTS) video.addEventListener(ev, this.onLoadingStart, o);
        for (const ev of LOADING_END_EVENTS) video.addEventListener(ev, this.onLoadingEnd, o);
        this.renderPlayState();
        this.renderTime();
    }

    /** Player genişliğine göre normal / kompakt (mobil) düzen arasında geçiş — yalnızca eşik geçilince DOM taşınır. */
    private updateLayout(): void {
        const width = this.el.getBoundingClientRect().width;
        if (width === 0) return;
        const compact = !this.forceInline && width < COMPACT_MAX_WIDTH;
        this.syncMobile(compact);
        if (compact === this.compact) return;
        this.compact = compact;
        this.settingsMenu.closeMenu();
        this.el.toggleAttribute('data-compact', compact);
        // Video alanı da bilsin — altyazı boyutu küçük player'da küçülüyor (tailwind.css `.video-area[data-compact]`).
        this.el.closest('.video-area')?.toggleAttribute('data-compact', compact);
        if (compact) {
            this.fullscreenSlot.appendChild(this.fullscreenButton);
            this.applyButtonVisibility();
            this.topEl.appendChild(this.rightGroup);
        } else {
            this.rightGroup.appendChild(this.fullscreenButton);
            this.bottomRow.insertBefore(this.rightGroup, this.fullscreenSlot);
            this.fullscreenSlot.style.display = 'none';
        }
        this.moreOpen = false;
        this.applyOrder();
        this.updateOverflow();
    }

    /** Kompakt düzende ayarlar dışında birden fazla buton varsa grup daralır: ayarlar + "‹"; açınca hepsi + "›". */
    private updateOverflow(): void {
        const g = this.rightGroup;
        const visible = Array.from(g.children as HTMLCollectionOf<HTMLElement>).filter(
            // Ayarlar ve altyazı (CC) daralmaz — mobilde en çok kullanılanlar.
            (c) => c !== this.moreBtn && c !== this.settingsMenu.el && c !== this.captionsButton && !c.hidden && c.style.display !== 'none'
        ).length;
        const show = this.compact && visible > 1;
        const open = show && this.moreOpen;
        if (this.moreBtn.hidden === show) this.moreBtn.hidden = !show;
        if (g.hasAttribute('data-collapsed') !== (show && !open)) g.toggleAttribute('data-collapsed', show && !open);
        if (this.moreBtn.hasAttribute('data-open') === open) return;
        this.moreBtn.toggleAttribute('data-open', open);
        this.moreBtn.setAttribute('aria-expanded', String(open));
        setButtonLabel(this.moreBtn, open ? this.labels.close : this.labels.moreControls);
    }

    /** options.mobileLayout (varsayılan açık). */
    setMobileLayout(on: boolean | 'always'): void {
        this.mobileLayout = on;
        this.syncMobile(this.compact);
    }

    /** Mobil düzen: kompakt + dokunmatik (fare yok) + açık; 'always' = dokunmatik olmasa da. */
    private syncMobile(compact: boolean): void {
        const touch = typeof matchMedia === 'function' && matchMedia(TOUCH_QUERY).matches;
        const mobile = compact && (this.mobileLayout === 'always' || (this.mobileLayout && touch));
        if (mobile === this.mobile) return;
        this.mobile = mobile;
        this.el.toggleAttribute('data-mobile', mobile);
        this.onMobileChange?.(mobile);
    }

    get isMobileLayout(): boolean {
        return this.mobile;
    }

    /**
     * İnce ses çubuğu: başlık / sanatçı kontrol satırının ortasında; dar ekranda da kompakt (üst bar) düzene geçilmez.
     * `null` kaldırır.
     */
    setAudioBar(meta: { title: string; subtitle: string } | null): void {
        this.forceInline = !!meta;
        if (meta) {
            if (!this.barMetaEl) {
                const el = document.createElement('div');
                el.className = 'hp-bar-meta';
                el.setAttribute('part', 'audio-bar-meta');
                el.innerHTML =
                    '<span class="hp-bar-eq" aria-hidden="true"><i></i><i></i><i></i></span>' +
                    '<span class="hp-bar-text"><span class="hp-bar-title"></span><span class="hp-bar-sub"></span></span>';
                this.spacerEl.appendChild(el);
                this.barMetaEl = el;
            }
            this.barMetaEl.querySelector('.hp-bar-title')!.textContent = meta.title;
            this.barMetaEl.querySelector('.hp-bar-sub')!.textContent = meta.subtitle;
            this.barMetaEl.toggleAttribute('data-empty', !meta.title && !meta.subtitle);
        } else {
            this.barMetaEl?.remove();
            this.barMetaEl = null;
        }
        this.renderPlayState();
        this.updateLayout();
    }

    /** Ses modu: görüntü olmadığı için tam ekran ve PiP butonları gizlenir. */
    setAudioMode(on: boolean): void {
        this.audioMode = on;
        this.applyButtonVisibility();
    }

    /** `options.pipButton` / `options.fullscreenButton` — false ise buton gösterilmez. */
    setButtonsVisible({ pip, fullscreen }: { pip: boolean; fullscreen: boolean }): void {
        this.showPipButton = pip;
        this.showFullscreenButton = fullscreen;
        this.applyButtonVisibility();
    }

    /**
     * Tam ekran ve PiP butonlarının görünürlüğü tek yerden: seçenek, ses modu (görüntü yok), reklam modu, tarayıcı
     * desteği (PiP) ve kompakt düzende tam ekranın ayrı yuvası — hepsi birlikte değerlendirilir, biri diğerini açmasın.
     */
    private applyButtonVisibility(): void {
        const fullscreen = this.showFullscreenButton && !this.audioMode && !this.docPipActive;
        this.fullscreenButton.style.display = fullscreen ? '' : 'none';
        if (this.compact) this.fullscreenSlot.style.display = fullscreen && !this.adMode ? 'flex' : 'none';
        this.pipButton.style.display = this.showPipButton && !this.audioMode && (document.pictureInPictureEnabled || this.docPipAvailable) ? '' : 'none';
    }

    /** Altyazı (CC) butonu: `options.captionsButton`. */
    readonly captionsButton: HTMLButtonElement;
    onCaptionsToggle: (() => void) | null = null;
    private captionsButtonEnabled = true;
    private captionsAvailable = false;
    private captionsOn = false;

    setCaptionsButtonEnabled(enabled: boolean): void {
        this.captionsButtonEnabled = enabled;
        this.renderCaptionsButton();
    }

    /** Altyazı var mı / açık mı — buton görünürlüğü, vurgu çizgisi ve etiketi. */
    setCaptionsState(available: boolean, on: boolean): void {
        if (on !== this.captionsOn && this.captionsAvailable) replayAnim(this.captionsButton);
        this.captionsAvailable = available;
        this.captionsOn = on;
        this.renderCaptionsButton();
    }

    private renderCaptionsButton(): void {
        const b = this.captionsButton;
        b.style.display = this.captionsButtonEnabled && this.captionsAvailable ? '' : 'none';
        b.toggleAttribute('data-active', this.captionsOn);
        b.setAttribute('aria-pressed', String(this.captionsOn));
        setButtonLabel(b, this.captionsOn ? this.labels.captionsTurnOff : this.labels.captionsTurnOn);
    }

    setFullscreenState(isFullscreen: boolean): void {
        if (this.fullscreenIcon.hasAttribute('data-exit') !== isFullscreen) replayAnim(this.fullscreenButton);
        this.fullscreenIcon.toggleAttribute('data-exit', isFullscreen);
        setButtonLabel(this.fullscreenButton, isFullscreen ? this.labels.fullscreenExit : this.labels.fullscreenEnter);
    }

    /** Dil sonradan değişince (`options.locale`/`labels`) statik (reaktif olarak yeniden render edilmeyen) etiketleri tazeler. */
    /** Geri/ileri sarma butonları — `null` süre o butonu gizler. */
    setSkipButtons(back: number | null, forward: number | null): void {
        this.skipSeconds = { back, forward };
        this.renderSkipButtons();
    }

    /** DAI reklam arasında seek kapalıyken sarma butonları da devre dışı. */
    setSeekingEnabled(enabled: boolean): void {
        this.seekingEnabled = enabled;
        this.skipBack.btn.disabled = !enabled;
        this.skipForward.btn.disabled = !enabled;
    }

    private renderSkipButtons(): void {
        const render = (b: { btn: HTMLButtonElement; num: HTMLSpanElement }, seconds: number | null, label: (s: number) => string): void => {
            b.btn.style.display = seconds === null || this.adMode ? 'none' : '';
            if (seconds === null) return;
            b.num.textContent = String(seconds);
            b.num.toggleAttribute('data-long', String(seconds).length > 2);
            setButtonLabel(b.btn, label(seconds));
        };
        render(this.skipBack, this.skipSeconds.back, this.labels.skipBack);
        render(this.skipForward, this.skipSeconds.forward, this.labels.skipForward);
    }

    private skip(delta: number): void {
        if (!delta || !this.seekingEnabled) return;
        replayAnim(delta < 0 ? this.skipBack.btn : this.skipForward.btn);
        seekBy(this.video, delta);
        this.onSkip?.(delta);
    }

    /** Kısayollar değişince buton ipuçları + aria-keyshortcuts. */
    setShortcuts(keys: { play: string[]; captions: string[]; pip: string[]; fullscreen: string[]; mute: string[] }): void {
        applyShortcut(this.playButton, keys.play);
        applyShortcut(this.captionsButton, keys.captions);
        applyShortcut(this.pipButton, keys.pip);
        applyShortcut(this.fullscreenButton, keys.fullscreen);
        this.volumePanel.setShortcut(keys.mute);
    }

    refreshLabels(): void {
        this.renderPlayState();
        this.renderCaptionsButton();
        this.renderSkipButtons();
        setButtonLabel(this.pipButton, this.labels.pip);
        // Etiket yenilensin diye durum bir an ters çevrilir; updateOverflow doğrusunu yazar.
        this.moreBtn.toggleAttribute('data-open', !this.moreBtn.hasAttribute('data-open'));
        this.updateOverflow();
        setButtonLabel(this.liveBadge, this.labels.goToLive);
        this.liveText.textContent = this.labels.live;
        this.setFullscreenState(this.callbacks.isFullscreen());
        this.seekBar.refreshLabels();
        this.volumePanel.refreshLabels();
        this.settingsMenu.refreshLabels();
    }

    /** Reklam modu: seek bar, süre ve sağ grup gizlenir; oynat/duraklat + ses kalır. */
    setAdMode(active: boolean): void {
        const display = active ? 'none' : '';
        this.adMode = active;
        this.renderSkipButtons();
        this.applySeekBarVisibility();
        this.row.style.display = display;
        this.applyButtonVisibility();
        // Süre etiketi / canlı rozeti hangisinin görüneceğine renderTime karar veriyor (ad modunda ikisi de gizli).
        this.renderTime();
        if (!active) this.setAdInfo(null);
        // Oynat/duraklat ikonu + ses göstergesi, ad moduna girer/çıkarken
        // doğru kaynağı (reklam ya da içerik) hemen yansıtsın.
        this.renderPlayState();
        this.volumePanel.refreshForAdMode();
    }

    /**
     * Reklam geri sayımı + pod göstergesi ("Reklam 2/3 · 0:12"). `null` → gizle. Pod tek reklamsa yalnızca "Reklam · 0:12";
     * kalan süre bilinmiyorsa (bazı VPAID reklamları) yalnızca etiket.
     */
    setAdInfo(info: { remaining: number; position: number; total: number } | null): void {
        if (!info || !this.adMode) {
            this.adInfoEl.style.display = 'none';
            this.adInfoEl.textContent = '';
            return;
        }
        const pod = info.total > 1 ? ` ${info.position}/${info.total}` : '';
        const time = info.remaining >= 0 ? ` · ${formatTime(Math.ceil(info.remaining))}` : '';
        this.adInfoEl.textContent = `${this.labels.adLabel}${pod}${time}`;
        this.adInfoEl.style.display = '';
    }

    /** `AdsController`'ın IMA'nın KENDİ UI'ı üzerinden (ör. reklam video'suna tıklama) gelen PAUSED/RESUMED event'leri için — oynat/duraklat ikonunu tazeler. */
    refreshAdPlayState(): void {
        this.renderPlayState();
    }

    setQualities(options: SettingsQualityOption[], activeLabel: string): void {
        this.settingsMenu.setQualities(options, activeLabel);
    }

    setCaptions(options: SettingsCaptionOption[], activeLabel: string): void {
        this.settingsMenu.setCaptions(options, activeLabel);
    }

    /** Plugin'lerin (loop-section vb.) kontrol çubuğuna kendi butonlarını eklemesi için — ayarlar menüsünden önce yerleştirilir. */
    addButton(label: string, iconName: string, onClick: () => void, key?: string): { btn: HTMLButtonElement; icon: HTMLElement } {
        const { btn, icon } = iconButton(label, iconName);
        btn.addEventListener('click', onClick);
        if (key) btn.dataset.ctrl = key;
        this.row.insertBefore(btn, this.extraButtonAnchor);
        this.addNatural(btn, 'right', 'before', this.settingsMenu.el);
        return { btn, icon };
    }

    /** Süre etiketine tıklama: geçen süre ↔ kalan süre. */
    private readonly onTimeClick = (e: MouseEvent): void => {
        e.stopPropagation();
        this.toggleTimeMode();
    };

    toggleTimeMode(): void {
        this.showRemaining = !this.showRemaining;
        this.renderTime();
    }

    setShowRemaining(show: boolean): void {
        if (this.showRemaining === show) return;
        this.showRemaining = show;
        this.renderTime();
    }

    getShowRemaining(): boolean {
        return this.showRemaining;
    }

    /**
     * Eklenti butonu: sol grubun sonu ya da ayarlardan önce; `before` / `after` verilirse o kontrolün yanına
     * (anahtarla: 'settings', 'play', başka bir eklentinin id'si…). `key`: `controlsOrder`'da kullanılan ad.
     */
    addPluginButton(btn: HTMLButtonElement, position: 'left' | 'right', place: { key?: string; before?: string; after?: string } = {}): void {
        if (place.key) btn.dataset.ctrl = place.key;
        const target = this.findControl(place.before ?? place.after);
        const targetGroup = target ? this.natural.find((n) => n.el === target)?.group : undefined;
        this.leftGroup.appendChild(btn);
        if (target && targetGroup) this.addNatural(btn, targetGroup, place.before ? 'before' : 'after', target);
        else if (position === 'left') this.addNatural(btn, 'left', 'end');
        else this.addNatural(btn, 'right', 'before', this.settingsMenu.el);
    }

    /** Plugin'lerin (live-wall-clock vb.) kontrol çubuğuna buton olmayan bir element (ör. saat göstergesi) eklemesi için. */
    addElement(el: HTMLElement, key?: string): void {
        if (key) el.dataset.ctrl = key;
        this.row.insertBefore(el, this.extraButtonAnchor);
        this.addNatural(el, 'right', 'before', this.settingsMenu.el);
    }

    /** Doğal sıraya ekler (`before` / `after` hedefin yanına, `end` grubun sonuna) ve sıralamayı uygular. */
    private addNatural(el: HTMLElement, group: 'left' | 'right', where: 'before' | 'after' | 'end', target?: HTMLElement): void {
        this.natural = this.natural.filter((n) => n.el !== el);
        const i = target ? this.natural.findIndex((n) => n.el === target) : -1;
        if (where === 'end' || i < 0) {
            let last = -1;
            this.natural.forEach((n, j) => {
                if (n.group === group) last = j;
            });
            this.natural.splice(last + 1, 0, { el, group });
        } else this.natural.splice(where === 'before' ? i : i + 1, 0, { el, group });
        this.applyOrder();
    }

    /** `controlsOrder`: kontrollerin sırası ve grubu. null = varsayılan sıra. */
    setOrder(order: ControlsOrder | null): void {
        this.order = order && (order.left?.length || order.right?.length) ? order : null;
        this.applyOrder();
    }

    private findControl(key: string | undefined): HTMLElement | null {
        if (!key) return null;
        for (const g of [this.leftGroup, this.rightGroup, this.fullscreenSlot]) {
            for (const c of Array.from(g.children) as HTMLElement[]) if (c.dataset.ctrl === key) return c;
        }
        return null;
    }

    /**
     * Sıralama doğal sıradan kurulur: `controlsOrder` listesindeki anahtarlar verilen sırayla; listede olmayanlar kendi
     * doğal sıralarıyla `'...'` yer tutucusunun yerine, yoksa grubun sonuna. Başka gruptaki bir anahtar o gruba taşınır.
     * Süre etiketinin yanındaki canlı rozeti ve reklam sayacı onunla birlikte, "daha fazla" butonu grubun sonunda kalır.
     */
    private applyOrder(): void {
        this.natural = this.natural.filter((n) => n.el.isConnected);
        const byKey = (key: string): HTMLElement | undefined => this.natural.find((n) => n.el.dataset.ctrl === key)?.el;
        const usable = (el: HTMLElement): boolean => !(this.compact && el === this.fullscreenButton);
        const lists = { left: this.order?.left ?? [], right: this.order?.right ?? [] };
        const listedAnywhere = new Set<HTMLElement>();
        for (const k of [...lists.left, ...lists.right]) {
            const el = byKey(k);
            if (el) listedAnywhere.add(el);
        }
        for (const side of ['left', 'right'] as const) {
            const group = side === 'left' ? this.leftGroup : this.rightGroup;
            const keys = lists[side];
            const pick = (k: readonly string[]): HTMLElement[] => k.map(byKey).filter((el): el is HTMLElement => !!el && usable(el));
            const rest = keys.indexOf('...');
            const head = pick(rest < 0 ? keys : keys.slice(0, rest));
            const tail = rest < 0 ? [] : pick(keys.slice(rest + 1));
            const others = this.natural.filter((n) => n.group === side && !listedAnywhere.has(n.el) && usable(n.el)).map((n) => n.el);
            const final = keys.length ? [...head, ...others, ...tail] : others;
            if (side === 'left') group.appendChild(this.ringEl);
            for (const el of final) {
                group.appendChild(el);
                if (el === this.timeLabel) group.append(this.liveBadge, this.adInfoEl);
            }
            if (side === 'right') {
                // "Daha fazla" (kompakt) en sonda; tam ekran butonu sondaysa ondan önce.
                const last = group.lastElementChild;
                if (last === this.fullscreenButton) group.insertBefore(this.moreBtn, last);
                else group.appendChild(this.moreBtn);
            }
        }
    }

    private togglePlay(): void {
        if (this.callbacks.interceptTogglePlay?.()) {
            this.renderPlayState();
            return;
        }
        if (this.callbacks.isAdActive()) {
            this.callbacks.adTogglePlay();
            this.renderPlayState();
            return;
        }
        if (this.video.paused) void this.video.play();
        else this.video.pause();
    }

    /** Document PiP kullanılabiliyor (normal PiP olmasa da buton görünsün) / açık (tam ekran butonu gizli). */
    setDocPip(available: boolean, active: boolean): void {
        this.docPipAvailable = available;
        this.docPipActive = active;
        this.applyButtonVisibility();
    }

    private docPipAvailable = false;
    private docPipActive = false;

    private async togglePip(): Promise<void> {
        if (this.callbacks.onTogglePip?.()) return;
        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
            } else {
                await this.video.requestPictureInPicture();
            }
        } catch {
            // PIP desteklenmiyor/izin verilmedi — sessizce yoksay.
        }
    }

    private toggleFullscreen(): void {
        if (this.callbacks.isFullscreen()) this.callbacks.onExitFullscreen();
        else this.callbacks.onRequestFullscreen();
    }

    /** Preroll beklemesi: video duraklatılmış ama oynatma istendi — buton "duraklat" görünsün. */
    setPendingPlay(pending: boolean): void {
        this.pendingPlay = pending;
        this.renderPlayState();
    }

    /** Player'ın kendi bekleme durumları (ör. 'preroll') için yükleme halkası — medya takılmasından bağımsız. */
    setLoading(reason: string, on: boolean): void {
        if (on) this.loadingReasons.add(reason);
        else this.loadingReasons.delete(reason);
        this.renderLoading();
    }

    get isLoading(): boolean {
        return this.loadingReasons.size > 0;
    }

    private renderLoading(): void {
        const loading = this.loadingReasons.size > 0;
        if (loading === this.leftGroup.hasAttribute('data-loading')) return;
        this.leftGroup.toggleAttribute('data-loading', loading);
        this.callbacks.onLoadingChange?.(loading);
    }

    private readonly renderPlayState = (): void => {
        const paused = this.callbacks.isAdActive() ? this.callbacks.adIsPaused() : this.video.paused && !this.pendingPlay && !this.seekBar.scrubbing;
        setIconName(this.playIcon, paused ? 'play' : 'pause');
        setButtonLabel(this.playButton, paused ? this.labels.play : this.labels.pause);
        this.barMetaEl?.toggleAttribute('data-playing', !paused && !this.callbacks.isAdActive());
    };

    /** Canlı uç (media-time) — seekable sonu; native HLS'te DVR'sız canlıda seekable boş kalabildiği için buffered sonu (bkz. LiveWallClock.isLive notu). */
    private liveEdge(): number | null {
        const { seekable, buffered } = this.video;
        if (seekable.length) return seekable.end(seekable.length - 1);
        if (buffered.length) return buffered.end(buffered.length - 1);
        return null;
    }

    /** `options.liveSeekBar: false` — canlı yayında ilerleme çubuğu gizlenir. */
    setLiveSeekBar(show: boolean): void {
        this.hideLiveSeekBar = !show;
        this.applySeekBarVisibility();
    }

    /** Reklamda ve (istenirse) canlı yayında seek bar gizli. */
    private applySeekBarVisibility(): void {
        const hidden = this.adMode || (this.hideLiveSeekBar && this.video.duration === Infinity);
        setDisplay(this.seekBar.el, !hidden);
    }

    private readonly renderTime = (): void => {
        const isLive = this.video.duration === Infinity;
        this.applySeekBarVisibility();
        setDisplay(this.timeLabel, !(this.adMode || isLive));
        setDisplay(this.liveBadge, !this.adMode && isLive);

        if (!isLive) {
            this.lastLiveBehind = null;
            const duration = this.video.duration;
            const current = this.video.currentTime;
            if (this.showRemaining) {
                // Görünen tam saniyelerden: ⌊süre⌋ − ⌊geçen⌋ — iki modda gösterilen değerlerin toplamı her zaman görünen süreyi tutar.
                const total = Number.isFinite(duration) ? Math.floor(duration) : 0;
                const remaining = Math.max(0, total - Math.floor(current));
                setText(this.timeLabel, `-${formatTime(remaining)} / ${formatTime(duration)}`);
            } else {
                setText(this.timeLabel, `${formatTime(current)} / ${formatTime(duration)}`);
            }
            return;
        }
        // Canlı konumdan LIVE_EDGE_TOLERANCE_SEC'ten fazla gerideyse "geride" (gri nokta, tıklanınca uca döner). hls.js
        // yayını bilerek uçtan ~3 segment geride oynatır — ölçü onun hedef konumu, yoksa seekable sonu.
        const target = this.callbacks.liveSyncPosition?.() ?? this.liveEdge();
        const behind = target !== null && target - this.video.currentTime > LIVE_EDGE_TOLERANCE_SEC;
        this.liveBadge.toggleAttribute('data-behind', behind);
        if (target !== null && behind !== this.lastLiveBehind) {
            this.lastLiveBehind = behind;
            this.callbacks.onLiveState?.(!behind, Math.max(0, Math.round(target - this.video.currentTime)));
        }
    };
    private lastLiveBehind: boolean | null = null;

    /** Buffer bekleniyor (oynarken takılma ya da buffer'lanmamış bir yere atlama). */
    private readonly onLoadingStart = (e: Event): void => {
        // Buffer'lı bir yere atlarken (veri hazır) halka gösterilmez.
        if (e.type === 'seeking' && this.video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return;
        // Kapanmak üzereyken yeniden beklemeye girdi: açık kalır.
        if (this.loadingOffTimer) clearTimeout(this.loadingOffTimer);
        this.loadingOffTimer = null;
        if (this.loadingTimer || this.loadingReasons.has('media')) return;
        this.loadingTimer = setTimeout(() => {
            this.loadingTimer = null;
            this.mediaLoadingAt = performance.now();
            this.setLoading('media', true);
        }, LOADING_RING_DELAY_MS);
    };

    private readonly onLoadingEnd = (e: Event): void => {
        // seeked geldiğinde veri hâlâ yoksa bekleme sürüyor (waiting/canplay kararı verir).
        if (e.type === 'seeked' && this.video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA && !this.video.paused) return;
        if (this.loadingTimer) clearTimeout(this.loadingTimer);
        this.loadingTimer = null;
        if (!this.loadingReasons.has('media') || this.loadingOffTimer) return;
        const left = LOADING_RING_MIN_MS - (performance.now() - this.mediaLoadingAt);
        if (left <= 0) return this.setLoading('media', false);
        this.loadingOffTimer = setTimeout(() => {
            this.loadingOffTimer = null;
            this.setLoading('media', false);
        }, left);
    };

    private readonly goToLive = (): void => {
        const sync = this.callbacks.liveSyncPosition?.();
        const edge = this.liveEdge();
        if (edge === null && sync == null) return;
        // hls.js'in hedef canlı konumu; yoksa tam uca değil biraz gerisine — en sona seek edince oynatma takılabiliyor.
        this.video.currentTime = sync ?? Math.max(0, edge! - 1);
        if (this.video.paused) void this.video.play().catch(() => {});
        this.renderTime();
    };

    /** Sayfaya (yeniden) bağlanınca: sayfa geneli dinleyiciler. */
    connect(): void {
        if (this.page) return;
        const o = { signal: (this.page = new AbortController()).signal };
        // Dokunmatik ↔ fare değişince (tablete klavye / fare takılması, geliştirici araçlarında cihaz görünümü) mobil düzen yenilensin.
        if (typeof matchMedia === 'function') matchMedia(TOUCH_QUERY).addEventListener('change', () => this.syncMobile(this.compact), o);
        this.settingsMenu.connect();
    }

    /** Sayfadan ayrılınca: DOM ve kendi dinleyicileri kalır (geri eklenince çalışır), sayfaya bağlı olanlar kalkar. */
    disconnect(): void {
        this.page?.abort();
        this.page = null;
        this.settingsMenu.disconnect();
        this.seekBar.disconnect();
    }

    destroy(): void {
        this.disconnect();
        this.abort.abort();
        if (this.loadingTimer) clearTimeout(this.loadingTimer);
        if (this.loadingOffTimer) clearTimeout(this.loadingOffTimer);
        this.resizeObserver.disconnect();
        this.topEl.remove();
        this.seekBar.destroy();
        this.settingsMenu.destroy();
    }
}
