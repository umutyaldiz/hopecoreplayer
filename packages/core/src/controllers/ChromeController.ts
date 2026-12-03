import { autoHideDelay, blockMode, keepChromeVisible, type PlayerStore } from '../state/playerState';

export interface ChromeContext {
    host: HTMLElement;
    chromeEl: HTMLElement;
    videoArea: HTMLElement;
    video: HTMLVideoElement;
    centerPlayButton: HTMLElement;
    store: PlayerStore;
    audioMode(): boolean;
    settingsOpen(): boolean;
    pointerType(): string;
    autoHideDelayMs(): number;
    /** null = imleç gizlenmez. */
    cursorHideDelayMs(): number | null;
    /** Görünürlük değişti (altyazı konumu, seek bar çizimi). */
    onVisibleChange(visible: boolean): void;
    /** Mini ilerleme çizgisini göster / gizle (kurulu değilse yok sayılır). */
    setMiniProgress(visible: boolean): void;
    /** Reklam kontrolleri azalttı mı (yalnızca oynat + ses). */
    setAdMode(reduced: boolean): void;
    /** Reklam arası başladı / bitti. */
    onAdPhase(): void;
}

/** Kontrollerin (chrome) görünürlüğü: otomatik gizleme, engelleyiciler, açık paneller, imleç. */
export class ChromeController {
    private hideTimer: ReturnType<typeof setTimeout> | null = null;
    private cursorTimer: ReturnType<typeof setTimeout> | null = null;
    // Değer: 'hidden' (tamamen gizle — countdown/geo) ya da 'reduced' (yalnızca oynat/duraklat + ses — ads).
    private readonly blockers = new Map<string, 'hidden' | 'reduced'>();
    private readonly holds = new Set<string>();

    constructor(private readonly ctx: ChromeContext) {
        ctx.store.select(
            (s) => s.chromeVisible,
            (visible) => {
                ctx.host.dispatchEvent(new CustomEvent('hp:controls', { detail: { visible } }));
                // Kontrollerin üstüne binmemek için yer değiştiren katmanlar (ör. sponsor logosu) kontroller gizliyken köşeye döner.
                ctx.videoArea.toggleAttribute('data-chrome-hidden', !visible);
                ctx.onVisibleChange(visible);
            }
        );
    }

    get visible(): boolean {
        return this.ctx.store.get().chromeVisible;
    }

    get blocked(): boolean {
        return this.blockers.size > 0;
    }

    get fullyHidden(): boolean {
        return this.ctx.store.get().chromeBlock === 'hidden';
    }

    /** Reklam kontrolleri engelliyor (isAdPlaying). */
    get adBlocking(): boolean {
        return this.blockers.has('ads');
    }

    /** Kontrollerin görünürlüğünün tek giriş noktası. */
    setVisible(visible: boolean): void {
        this.ctx.chromeEl.style.opacity = visible ? '1' : '0';
        this.ctx.store.set({ chromeVisible: visible });
        this.updateMiniProgress();
    }

    show(): void {
        this.setVisible(true);
    }

    cancelAutoHide(): void {
        if (this.hideTimer) clearTimeout(this.hideTimer);
        this.hideTimer = null;
    }

    /** Göster ve (oynuyorsa) gecikmeyle gizle. */
    readonly scheduleAutoHide = (): void => {
        this.show();
        if (this.hideTimer) clearTimeout(this.hideTimer);
        const { ctx } = this;
        if (ctx.video.paused || ctx.store.get().loading) return;
        // Ses modunda kontroller hep görünür.
        if (ctx.audioMode()) return;
        this.hideTimer = setTimeout(() => {
            // Duraklatılmışken, yüklenirken, fare kontrollerin üzerindeyken ya da ayarlar menüsü açıkken gizleme.
            if (keepChromeVisible(ctx.store.get(), { paused: ctx.video.paused, audioMode: ctx.audioMode(), settingsOpen: ctx.settingsOpen() })) return;
            this.setVisible(false);
        }, autoHideDelay(ctx.pointerType(), ctx.autoHideDelayMs()));
    };

    /** Dar player'da boş alana dokunuş: açık ve oynuyorsa gizle, değilse göster (gizleme sayacıyla). */
    toggleFromTap(): void {
        if (this.visible && !this.ctx.video.paused) {
            if (this.hideTimer) clearTimeout(this.hideTimer);
            this.setVisible(false);
        } else {
            this.scheduleAutoHide();
        }
    }

    /** Açık panel (klip seçici, notlar…) varken kontroller otomatik gizlenmez. */
    hold(key: string, hold: boolean): void {
        if (hold) {
            this.holds.add(key);
            this.ctx.store.set({ chromeHolds: this.holds.size });
            this.cancelAutoHide();
            if (!this.blocked) this.show();
        } else if (this.holds.delete(key)) {
            this.ctx.store.set({ chromeHolds: this.holds.size });
            this.scheduleAutoHide();
        }
    }

    /** Yükleme halkası açılınca kontroller görünür kalır; kapanınca normal otomatik gizleme sürer. */
    setLoading(loading: boolean): void {
        this.ctx.store.set({ loading });
        if (loading) {
            this.cancelAutoHide();
            if (!this.fullyHidden) this.show();
        } else if (!this.ctx.video.paused && !this.blocked) {
            this.scheduleAutoHide();
        }
    }

    /**
     * Eklenti (ads/countdown/geo) kontrolleri kendi key'iyle gizler; unblock aynı key'le açar.
     * 'reduced' (ads): yalnızca oynat/duraklat + ses kalır. Merkez buton her modda gizli.
     */
    block(key: string, mode: 'hidden' | 'reduced' = 'hidden'): void {
        const { ctx } = this;
        const adStart = key === 'ads' && !this.blockers.has('ads');
        this.blockers.set(key, mode);
        this.syncBlock();
        if (adStart) ctx.onAdPhase();
        this.updateMiniProgress();
        if (this.hideTimer) clearTimeout(this.hideTimer);
        ctx.centerPlayButton.style.opacity = '0';
        ctx.centerPlayButton.style.pointerEvents = 'none';
        if (this.fullyHidden) {
            this.setVisible(false);
            ctx.chromeEl.style.pointerEvents = 'none';
        } else {
            // pointerEvents'e inline dokunma — CSS'teki pointer-events-none'ı ezip reklamın "Reklamı Geç" butonunu kapatırdı.
            this.setVisible(true);
        }
        ctx.setAdMode(this.blockers.get('ads') === 'reduced');
    }

    /** Engelleyen eklenti işini bitirince çağırır — başka bir engelleyici hâlâ varsa kontroller açılmaz. */
    unblock(key: string): void {
        const { ctx } = this;
        const adEnd = key === 'ads' && this.blockers.has('ads');
        this.blockers.delete(key);
        this.syncBlock();
        if (adEnd) ctx.onAdPhase();
        this.updateMiniProgress();
        ctx.setAdMode(this.blockers.get('ads') === 'reduced');
        if (this.blocked) {
            if (this.fullyHidden) {
                this.setVisible(false);
                ctx.chromeEl.style.pointerEvents = 'none';
            } else {
                // bkz. block'taki not — pointerEvents'a KASITLI dokunulmuyor.
                this.setVisible(true);
                ctx.chromeEl.style.pointerEvents = '';
            }
            return;
        }

        ctx.chromeEl.style.pointerEvents = '';
        if (ctx.video.paused) {
            ctx.centerPlayButton.style.opacity = '1';
            ctx.centerPlayButton.style.pointerEvents = 'auto';
            this.show();
        } else {
            this.scheduleAutoHide();
        }
    }

    private syncBlock(): void {
        this.ctx.store.set({ chromeBlock: blockMode(this.blockers.values()), adBlocking: this.blockers.has('ads') });
    }

    /** İnce ilerleme çizgisi: yalnızca kontroller gizliyken; reklam / giriş ekranı (engelli) sırasında değil. */
    updateMiniProgress(): void {
        this.ctx.setMiniProgress(!this.visible && !this.blocked);
    }

    readonly onPointerMove = (e: PointerEvent): void => {
        // Dokunmatikte pointermove kontrolleri AÇMAZ, yalnızca açıksa süresini uzatır: Android'de (ör. Honor/Magic OS)
        // parmak dokunurken 1-2px kayıp pointermove üretiyor — kontroller açılıp hemen ardından gelen dokunuş
        // ("açıksa gizle") onları kapatıyor, toolbar yanıp sönüyordu. Dokunmada aç/kapa kararı toggleFromTap'te.
        if (e.pointerType !== 'mouse') {
            if (this.visible) this.scheduleAutoHide();
            return;
        }
        // chromeEl pointer-events-none; olay yolunda yalnızca imleç bir kontrolün (pointer-events-auto) üzerindeyse görünür.
        this.ctx.store.set({ pointerOverControls: e.composedPath().includes(this.ctx.chromeEl) });
        this.scheduleAutoHide();
        this.scheduleCursorHide();
    };

    readonly onPointerLeave = (e: PointerEvent): void => {
        if (e.pointerType !== 'mouse') return;
        this.ctx.store.set({ pointerOverControls: false });
        this.scheduleAutoHide();
        this.showCursor();
    };

    /** Fare kıpırdadı: imleci göster, hareketsiz kalırsa gizlemek için sayacı yeniden kur (tailwind.css `:host([data-cursor-hidden])`). */
    scheduleCursorHide(): void {
        this.showCursor();
        const delay = this.ctx.cursorHideDelayMs();
        if (delay === null) return;
        this.cursorTimer = setTimeout(() => {
            this.cursorTimer = null;
            // Duraklatılmışken, menü açıkken ya da imleç bir kontrolün üzerindeyken gizleme (YouTube gibi).
            if (this.ctx.video.paused || this.ctx.store.get().pointerOverControls || this.ctx.settingsOpen()) return;
            this.ctx.host.setAttribute('data-cursor-hidden', '');
        }, delay);
    }

    showCursor(): void {
        if (this.cursorTimer) clearTimeout(this.cursorTimer);
        this.cursorTimer = null;
        this.ctx.host.removeAttribute('data-cursor-hidden');
    }

    /** Sayfadan çıkarken zamanlayıcılar. */
    stop(): void {
        this.showCursor();
        if (this.hideTimer) clearTimeout(this.hideTimer);
    }
}
