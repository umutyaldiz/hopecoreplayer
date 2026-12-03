import { createStore, type Store } from './store';

/** Player'ın paylaşılan, seyrek değişen durumu (currentTime gibi sık değişenler burada değil). */
export interface PlayerState {
    /** Kontroller (chrome) görünür mü. */
    chromeVisible: boolean;
    /** Yükleme halkası açık (medya takıldı / preroll bekleniyor). */
    loading: boolean;
    /** Fare bir kontrolün (buton / seek bar) üzerinde. */
    pointerOverControls: boolean;
    /** Kontrolleri açık tutan panel sayısı (klip seçici, notlar…). */
    chromeHolds: number;
    /** Eklentinin kontrolleri engellemesi: 'hidden' (geri sayım / geo) baskın, 'reduced' (reklam) — null yok. */
    chromeBlock: 'hidden' | 'reduced' | null;
    /** Reklam kontrolleri engelliyor (isAdPlaying). */
    adBlocking: boolean;
}

export type PlayerStore = Store<PlayerState>;

export function createPlayerStore(): PlayerStore {
    return createStore<PlayerState>({ chromeVisible: true, loading: false, pointerOverControls: false, chromeHolds: 0, chromeBlock: null, adBlocking: false });
}

/** Store dışındaki anlık bilgiler (video / menü / mod). */
export interface ChromeFacts {
    paused: boolean;
    audioMode: boolean;
    settingsOpen: boolean;
}

/** Gizleme sayacı dolunca kontroller yine de açık kalsın mı. */
export function keepChromeVisible(s: Readonly<PlayerState>, f: ChromeFacts): boolean {
    return f.audioMode || f.paused || s.loading || s.pointerOverControls || f.settingsOpen || s.chromeHolds > 0;
}

/** Dokunmatikte en az bu kadar beklenir (parmak kalkar kalkmaz kaybolmasın). */
export const TOUCH_AUTO_HIDE_DELAY_MS = 3000;

/** Kontrollerin gizlenme gecikmesi: fareyle ayar, dokunmatikte en az 3 sn. */
export function autoHideDelay(pointer: string, delayMs: number): number {
    return pointer === 'mouse' ? delayMs : Math.max(delayMs, TOUCH_AUTO_HIDE_DELAY_MS);
}

/** Engelleyicilerden etkin mod: biri 'hidden' ise o, yoksa 'reduced', hiçbiri yoksa null. */
export function blockMode(blockers: Iterable<'hidden' | 'reduced'>): 'hidden' | 'reduced' | null {
    let mode: 'hidden' | 'reduced' | null = null;
    for (const m of blockers) {
        if (m === 'hidden') return 'hidden';
        mode = 'reduced';
    }
    return mode;
}
