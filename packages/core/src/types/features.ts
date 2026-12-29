// Özellik / eklenti seçenekleri (playlist, story, işaretler, inceleme, paylaşım, Cast, çoklu kamera…).
import type { HopeSourceOption } from './media';

/** Basılı tutma: mobilde ileri sarma (step), masaüstünde playbackRate. */
export interface GestureOptions {
    /** Masaüstünde hedef playbackRate, mobilde sarma hızı çarpanı. */
    holdRate?: number;
    /** Mobil: kaç ms'de bir ileri sarılacak. */
    holdIntervalMs?: number;
    /** Basılı tutmanın "hold" sayılması için gereken gecikme. */
    holdDelayMs?: number;
}

/** Ses modundaki plak. */
export interface VinylOptions {
    /**
     * Plağın yeri. 'right' (varsayılan): kapaktan sağa doğru yarısı çıkmış plak. 'left': sola doğru.
     * 'center': kapak gösterilmez, plak ortada; kapak plağın etiketinde.
     */
    position?: 'center' | 'left' | 'right';
    /** Plak (ve kapak) yüksekliği, player yüksekliğine oranla — 0.3 ile 1 arası. Varsayılan 0.78. */
    size?: number;
    /**
     * Dakikadaki devir: 33.3 (varsayılan), 45, 78. Plak çalarken bu hızda döner; elle çevrilen her tur
     * (60 / rpm) saniye ileri/geri sarar — 33⅓'te bir tur ≈ 1,8 sn, gerçek bir plak gibi.
     */
    rpm?: number;
    /** Plağı tutup çevirerek ileri/geri sarma (fare ve dokunma). Varsayılan true. */
    scratch?: boolean;
    /**
     * Scratch sırasında gerçek plak sesi (ileri / geri, hıza göre) — Web Audio ile. Varsayılan false.
     * Ses dosyası bir kez indirilip çözülür; 15 dakikadan uzun dosyalarda, HLS'te, CORS izni olmayan başka sunucudaki
     * dosyalarda ya da AudioWorklet olmayan tarayıcıda scratch sessiz çalışır. iPhone sessiz modda bu sesi kısar.
     */
    scratchSound?: boolean;
    /** Çalarken plağın üzerine inen pikap kolu. Varsayılan true. */
    tonearm?: boolean;
}

/** TV'ye gönderilecek kaynak: adres ya da adres + MIME türü. */
export type CastSource = string | { src: string; type?: string };

/**
 * TV'ye yayın (Google Cast / AirPlay). Hepsi varsayılan olarak kapalı — açtığınız yollar kontrol çubuğuna buton
 * olarak gelir; buton yalnızca yakında uygun bir cihaz varken görünür.
 */
export interface CastOptions {
    /**
     * Google Cast: Chromecast, Google TV, Android TV ve Cast destekli TV'ler. Chrome / Edge (masaüstü ve Android),
     * yalnızca HTTPS. Cast SDK yalnızca bu açıksa ve tarayıcı destekliyorsa yüklenir. Varsayılan false.
     */
    chromecast?: boolean;
    /** AirPlay: Safari (iPhone, iPad, Mac) → Apple TV / AirPlay destekli TV. Varsayılan false. */
    airplay?: boolean;
    /**
     * Tarayıcının kendi "cihaza yayınla" seçicisi (Remote Playback API) — Cast SDK'sız Android Chrome gibi durumlar için.
     * Yalnızca doğrudan adresli kaynaklarda (MP4 vb., hls.js değil). Varsayılan false.
     */
    remotePlayback?: boolean;
    /** Cast receiver uygulama kimliği. Varsayılan Google'ın Default Media Receiver'ı ('CC1AD845'). */
    receiverAppId?: string;
    /**
     * TV'ye gönderilecek ayrı kaynak (ör. TV'ye özel imzalı adres). Fonksiyon o an çalan kaynağı alır.
     * Verilmezse çalan kaynak gönderilir (TV adrese erişebilmeli; HLS için CORS gerekir).
     */
    source?: CastSource | ((current: { src: string; type?: string }) => CastSource);
    /** TV ekranında gösterilecek bilgiler. Verilmezse ses modunun başlık / sanatçı / kapağı ya da `poster`. */
    metadata?: { title?: string; subtitle?: string; image?: string };
    /**
     * TV'de reklam (Google Cast). true (varsayılan): `ads` seçeneğindeki VMAP ya da preroll / midroll / postroll
     * VAST tag'leri receiver'a gönderilir, reklamları TV oynatır. false: reklamsız. Nesne: TV'ye özel tag'ler.
     */
    ads?: boolean | { vmap?: string; preroll?: string; midroll?: string; midrollIntervalSeconds?: number; postroll?: string };
    /** HLS segment biçimi (receiver bunu tahmin edemez): 'ts' (varsayılan) ya da 'fmp4'. */
    hlsSegmentFormat?: 'ts' | 'fmp4';
}

export interface AudioOptions {
    /** Kapak görseli. Verilmezse `poster` kullanılır; o da yoksa temanın renkleriyle düz bir zemin. */
    cover?: string;
    title?: string;
    artist?: string;
    album?: string;
    /**
     * 'full' (varsayılan): kapak, plak, başlık. 'compact': yalnızca kontrol çubuğu kadar ince bir player — başlık ve
     * sanatçı çubuğun içinde; kapak / plak gösterilmez. Yükseklik CSS'ten: `--hp-audio-bar-height` (varsayılan 84px).
     */
    layout?: 'full' | 'compact';
    /** Plak. `false`: yalnızca kapak. Varsayılan açık. */
    vinyl?: boolean | VinylOptions;
    /**
     * İşletim sisteminin medya kontrolleri (kilit ekranı, bildirim, klavye medya tuşları): başlık, sanatçı, kapak ve
     * oynat / duraklat / ileri-geri sar. Varsayılan true.
     */
    mediaSession?: boolean;
    /**
     * Ses reklamı sırasında gösterilecek görsel. Verilmezse reklam boyunca player'ın kendi kapak / plak sahnesi görünür.
     * Verilirse IMA bunu (reklamın kendi görseli yoksa) çizer — IMA görseli ölçeklemez: genişliği player'dan,
     * yüksekliği player'dan 75 px az olmalı. Ses reklamı için reklam tag'inde `ad_type=audio` ya da
     * `ad_type=audio_video` (ve `vpmute=0`) olmalıdır.
     */
    adPoster?: string;
}

export interface LoopSectionOptions {
    /** "Son N saniye" döngüsü için varsayılan uzunluk. */
    seconds?: number;
}

export interface InViewAutoplayOptions {
    /** 0–1, bu orandan az görünürse otomatik duraklatılır. */
    threshold?: number;
    /** true ise yalnızca sessizken (autoplay politikası) viewport'a girince otomatik oynatmayı dener. */
    onlyIfMuted?: boolean;
}

export type StickyCorner = 'br' | 'bl' | 'tr' | 'tl';

export interface StickyOptions {
    enabled?: boolean;
    corner?: StickyCorner;
    /** Yalnızca oynatma aktifken (içerik ya da reklam) sticky'ye izin ver. false: hiç başlatılmamış ya da duraklatılmış player da köşeye yapışır. Varsayılan true. */
    requirePlaying?: boolean;
    /** Video bitince sticky kapanıp player yerine döner. false: bitince köşede kalır. Varsayılan true. */
    closeOnEnd?: boolean;
    /** Sticky'ye geçmeden önce viewport'ta en az bu kadar ms oynatılmış olmalı. */
    minPlayMs?: number;
    /** Sayfada aynı anda yalnızca bir sticky player. */
    onlyOneSticky?: boolean;
    /** Başka bir player kullanıcı etkileşimiyle play olunca aktif sticky'yi kapat. */
    closeActiveStickyOnAnotherPlay?: boolean;
    userGestureWindowMs?: number;
    /** 'preroll-only' (vars.) yalnızca içerik hiç başlamamışken reklam sticky tetikleyebilir. */
    adCanTriggerSticky?: 'preroll-only' | 'always' | 'never';
    dismissMode?: 'cooldown' | 'never' | 'none';
    cooldownMinutes?: number;
    storage?: 'local' | 'session' | 'memory';
    closeButton?: boolean;
    /** Mini player tutup sürüklenir, bırakınca en yakın köşeye oturur. Varsayılan true. */
    draggable?: boolean;
    /** Ekrana yapışık olmayan köşelerden çekerek boyutlandırma (oran korunur). Varsayılan true. */
    resizable?: boolean;
    /** Boyutlandırmada en küçük genişlik (px). Varsayılan 200. */
    minWidth?: number;
    /** Boyutlandırmada en büyük genişlik (px; ekranı aşmaz). Varsayılan 640. */
    maxWidth?: number;
    /** İzleyicinin seçtiği köşe ve boyut tarayıcıda hatırlanır (gizlilik onayına uyar). Varsayılan true. */
    rememberPosition?: boolean;
    /** Köşeye yapışırken ve yerine dönerken kayarak geçiş (hareketi azalt tercihinde yok). Varsayılan true. */
    animate?: boolean;
    /** Sticky dock'un yerleştirileceği üst kapsayıcı — verilmezse player'ın parentElement'i kullanılır. */
    wrapperSelector?: string;
}

/** playlist-runner ve story ortak kaynak şeması. */
export interface PlayableItem {
    title?: string;
    spot?: string;
    image?: string;
    date?: string;
    time?: string;
    category?: string;
    duration?: string;
    mp4?: HopeSourceOption[];
    hls?: HopeSourceOption[];
    /** Item bazlı reklam etiketi — verilmezse player/playlist genel adTagPreroll kullanılır. */
    adTagPreroll?: string;
}

export interface PlaylistUiOptions {
    title?: string;
    showCount?: boolean;
    showMeta?: boolean;
}

export interface PlaylistOptions {
    items: PlayableItem[];
    /** 'after_current' (vars.) mevcut video bitene kadar playlist'i başlatmaz. */
    startMode?: 'immediate' | 'after_current';
    startIndex?: number;
    loop?: boolean;
    autoplayNext?: boolean;
    preferHls?: boolean;
    /** item değişiminde AdsController'ın retry/VMAP durumunu sıfırlayıp yeniden reklam iste. */
    adsOnItemChange?: boolean;
    adTagPreroll?: string;
    ui?: PlaylistUiOptions;
}

export interface StoryUiOptions {
    counter?: boolean;
    title?: boolean;
    spot?: boolean;
    dots?: boolean;
    progress?: boolean;
}

export interface StoryGestureOptions {
    swipe?: boolean;
    swipeThreshold?: number;
    wheel?: boolean;
    wheelThreshold?: number;
    wheelCooldownMs?: number;
    keyboard?: boolean;
}

export interface StoryOptions {
    items: PlayableItem[];
    startIndex?: number;
    loop?: boolean;
    autoplayNext?: boolean;
    preferHls?: boolean;
    transitionMs?: number;
    adsOnItemChange?: boolean;
    adTagPreroll?: string;
    gestures?: StoryGestureOptions;
    ui?: StoryUiOptions;
}

export interface MarkerPopupOptions {
    enabled?: boolean;
    mode?: 'rich' | 'text';
    text?: string;
    imageUrl?: string;
    imageAlt?: string;
    linkUrl?: string;
    linkText?: string;
    continueText?: string;
    showContinue?: boolean;
    showClose?: boolean;
    autoplayOnClose?: boolean;
    autoplayOnContinue?: boolean;
}

export interface MarkerPingOptions {
    enabled?: boolean;
    url?: string;
    method?: 'GET' | 'POST';
    includeMarker?: boolean;
}

export interface MarkerAction {
    type: 'log' | 'datalayer' | 'custom';
    name?: string;
    payload?: unknown;
}

export interface MarkerItem {
    time: number;
    color?: string;
    label?: string;
    /** true (vars.) ise marker'a ulaşınca oynatma duraklatılır. */
    pauseOnHit?: boolean;
    /** true (vars.) ise marker yalnızca bir kez tetiklenir; false ise cooldownMs ile tekrar tetiklenebilir. */
    once?: boolean;
    tolerance?: number;
    cooldownMs?: number;
    action?: MarkerAction;
    /** Marker-bazlı popup override — verilmezse options.markerPopup kullanılır. */
    popup?: MarkerPopupOptions;
    pingUrl?: string;
}

export interface MarkersOptions {
    items: MarkerItem[];
    /** Seek bar'daki tüm işaret noktalarının rengi (öğedeki `color` önceliklidir). CSS: `--hp-seek-marker-color`. */
    color?: string;
    /** true ise seek sırasında da marker tetiklenebilir — vars. false (yalnızca normal oynatma ilerlemesi tetikler). */
    triggerOnSeek?: boolean;
    seekJumpThresholdSec?: number;
    seekIgnoreWindowMs?: number;
    popup?: MarkerPopupOptions;
    ping?: MarkerPingOptions;
}

export interface SegmentItem {
    start: number;
    end: number;
    text?: string;
    color?: string;
}

/** Erişilebilirlik görüntü filtresi. `none` = doğal (filtre yok). */
export type AccessibilityFilter = 'none' | 'grayscale' | 'daylight' | 'night' | 'contrast' | 'protanopia' | 'deuteranopia' | 'tritanopia';

/** İzleyicinin erişilebilirlik tercihleri (`hp:accessibility` olayının detayı). */
export interface AccessibilityState {
    /** Yakınlaştırma çarpanı (1 = yok). */
    zoom: number;
    filter: AccessibilityFilter;
    /** İki kanal tek kanala karıştırılır (tek kulakla duyanlar için). */
    mono: boolean;
    /** Ses güçlendirme çarpanı (1 = yok). */
    boost: number;
    largeControls: boolean;
}

/**
 * `options.accessibility` — ayarlar menüsünde "Erişilebilirlik" alt menüsü. `true` hepsini açar; nesneyle tek tek
 * kapatılabilir / listeler değiştirilebilir. İzleyicinin seçimleri bu sitede hatırlanır (`remember`).
 */
export interface AccessibilityOptions {
    /** Yakınlaştırma seviyeleri ya da false. Varsayılan [1, 1.25, 1.5, 2, 3]. Sürükle / Shift+ok ile kaydır, iki parmakla büyüt. */
    zoom?: boolean | number[];
    /** Sunulan filtreler ya da false. Varsayılan hepsi. */
    filters?: boolean | AccessibilityFilter[];
    /**
     * Mono ses ve ses güçlendirme (Web Audio). Varsayılan true. Başka alan adından gelen ve CORS izni olmayan kaynakta
     * Web Audio sesi kısardı — orada satırlar "kullanılamaz" görünür.
     */
    audio?: boolean;
    /** Ses güçlendirme seviyeleri. Varsayılan [1, 1.5, 2, 3]. */
    boostLevels?: number[];
    /** "Büyük kontroller". Varsayılan true. */
    largeControls?: boolean;
    /** "Klavye kısayolları" paneli (menü satırı ve `?` tuşu). Varsayılan true. */
    shortcuts?: boolean;
    /** Seçimler tarayıcıda (localStorage) hatırlansın. Varsayılan true. */
    remember?: boolean;
}

/** `options.history` — zaman ve ses geçmişi (tarayıcıda, localStorage). */
export interface HistoryOptions {
    /** Kaldığı yerden devam. Varsayılan true. */
    position?: boolean;
    /** Ses seviyesi ve sessiz durumu sitede hatırlanır. Varsayılan true. `muted: true` (sessiz otomatik oynatma) her zaman kazanır. */
    volume?: boolean;
    /** Videonun kimliği — verilmezse kaynak adresi. Aynı video farklı adreslerden (imzalı URL, CDN) geliyorsa verin. */
    id?: string;
    /** "Kaldığınız yerden devam: 0:42 · Baştan başla" bildirimi. Varsayılan true. */
    notice?: boolean;
    /** Bu kadar saniye izlenmeden konum kaydedilmez. Varsayılan 10. */
    minWatched?: number;
    /** Sona bu kadar saniye kala izlenmiş sayılır, kayıt silinir. Varsayılan 15. */
    endMargin?: number;
    /** En fazla kaç videonun konumu tutulsun (en yeniler). Varsayılan 50. */
    maxEntries?: number;
    /** Bu kadar gün açılmayan videonun kaydı silinir. Varsayılan 30. */
    ttlDays?: number;
}

/** Atlanabilir bölüm türü — butonun varsayılan metnini belirler ("İntroyu atla", "Özeti atla", "Jeneriği atla", "Atla"). */
export type SkipSegmentType = 'intro' | 'recap' | 'credits' | 'custom';

/** "İntroyu atla" gibi bir buton: bölüm oynarken görünür, basınca bölümün sonuna atlar. */
export interface SkipSegment {
    /** Bölümün başlangıcı (sn). Buton bu andan itibaren görünür (bkz. `showFrom`). */
    start: number;
    /** Bölümün sonu (sn) — buton buraya atlar. Verilmezse videonun sonu (jenerik: playlist'te sıradakine geçer). */
    end?: number;
    /** Varsayılan `'intro'`. */
    type?: SkipSegmentType;
    /** Buton metni — verilmezse türe göre dil dosyasından. */
    label?: string;
    /** Varsayılan `'bottom-right'`. */
    position?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
    /**
     * Butonun ekranda görünmeye başladığı an (sn, videonun zamanı) — varsayılan `start`. Ör. intro 0–90 sn ama buton
     * 5. sn'de çıksın: `{ start: 0, end: 90, showFrom: 5 }`. `start`'tan önce olamaz.
     */
    showFrom?: number;
    /** Butonun kalktığı an (sn) — varsayılan `end`. Bölüm sürse de buton daha erken kalksın diye. Atlama yine `end`'e. */
    showUntil?: number;
    /**
     * Buton ilk göründükten bu kadar sn sonra kendiliğinden gizlenir; kontroller açıldığında (fare / dokunuş) bölüm
     * bitene kadar yeniden görünür. Varsayılan 0 = bölüm boyunca hep görünür.
     */
    hideAfter?: number;
    /**
     * Basılmasa da atla. `true`: hemen; sayı: o kadar sn geri sayımla (buton dolar, basınca hemen atlar).
     * Kullanıcı bölüm içinde geri sararsa otomatik atlama o gösterim için iptal olur. Varsayılan false.
     */
    autoSkip?: boolean | number;
}

export interface SpriteThumbnailsOptions {
    /**
     * Sprite sheet URL'i. Tek görsel → tüm videoyu kapsar. Çok parçalı setlerde
     * sheet numarası için şablon: `%d` (1, 2, 3…) ya da sıfır dolgulu `%03d`
     * (001, 002…) — numaralandırma `firstSheetIndex`'ten başlar.
     */
    url?: string;
    /** `url` şablonu yerine sheet URL'lerinin sıralı, açık listesi (her biri `sheetDuration` saniye). */
    sheets?: string[];
    /** WebVTT thumbnail dosyası (`sprite.jpg#xywh=x,y,w,h` cue'ları) — verilirse `url`/`sheets`/kare boyutu/`interval` kullanılmaz. */
    vtt?: string;
    /** Bir karenin piksel boyutu (`url`/`sheets` modunda zorunlu). */
    width?: number;
    height?: number;
    /** Kareler arası saniye. */
    interval?: number;
    /** Bir sheet'in kapsadığı saniye. Verilmezse ilk sheet'in ızgara kapasitesinden hesaplanır: sütun × satır × `interval`. */
    sheetDuration?: number;
    /** Şablondaki ilk sheet numarası (`%d`). */
    firstSheetIndex?: number;
    /** İmlecin altındaki sheet'in iki yanından kaçar sheet önceden yüklensin. */
    preloadSheets?: number;
    /** Player bu genişlikten (px) darsa tooltip boyutu orantılı küçülür. */
    responsive?: number;
    /** navigator.connection.downlink bu değerin altındaysa (ve sheet daha önce cache'lenmediyse) sprite atlanır. */
    downlink?: number;
    /** Önizlemenin ekrandaki genişliği (CSS px). Kare daha büyükse (ör. 320×180 → 160) retina'da keskin görünür. */
    displayWidth?: number;
    /** Tüm videoyu kapsayan küçük sheet: asıl sheet inene kadar anında (bulanık) önizleme. */
    lowRes?: SpriteLowResOptions;
}

/** `spriteThumbnails.lowRes` — ör. 48×27 karelerden tek görsel. */
export interface SpriteLowResOptions {
    url: string;
    width: number;
    height: number;
    /** Kareler arası saniye; verilmezse `süre / kare sayısı`. */
    interval?: number;
}

export interface CountdownScreenOptions {
    /** Hedef tarih/saat — Date() ile parse edilebilir herhangi bir string. */
    time: string;
    title?: string;
    spot?: string;
    description?: string;
    coverImage?: string | string[];
    imageChangeInterval?: number;
}

/** Yaş grubu — analitik için ham doğum tarihi yerine bu kullanılır. */
export type AgeGroup = '0-12' | '13-17' | '18-24' | '25-34' | '35-44' | '45-54' | '55-64' | '65+';

/** Yaş ekranında girilen değerin sonucu (`ageGate.onSubmit`). */
export interface AgeGateSubmit {
    /** Girilen doğum tarihi, `YYYY-AA-GG`. Yalnızca `onSubmit`'e verilir — `hp:agegate` olayına ve analitiğe girmez. */
    dateOfBirth: string;
    age: number;
    ageGroup: AgeGroup;
    /** `minAge` ve üzeri mi. */
    passed: boolean;
}

export interface AgeGateOptions {
    /** Asgari yaş. Varsayılan 18. */
    minAge?: number;
    /** Başlık ve açıklama; verilmezse dil dosyasındaki metin ("Bu içerik 18 yaş ve üzeri içindir"). */
    title?: string;
    text?: string;
    /** Butonun altındaki küçük not (ör. gizlilik açıklamanız). */
    note?: string;
    /** Arka plan görseli; verilmezse poster bulanık görünür. */
    image?: string;
    /**
     * Sonucu hatırla: `'session'` (sekme kapanana kadar, varsayılan), gün sayısı ya da `false` (her açılışta sor).
     * İşlevsel çerez onayı yoksa (`privacy`) yalnızca bu sayfa açıkken hatırlanır.
     */
    remember?: 'session' | number | false;
    /** Reddedilen izleyici yeni bir tarih girebilir mi. Varsayılan false — sonuç hatırlanırken yeniden sorulmaz. */
    retry?: boolean;
    /** Sitenizin kendi doğrulaması (ör. yaşı bilinen, giriş yapmış üye): `true` → ekran hiç çıkmaz. */
    checkAge?: () => boolean | Promise<boolean>;
    /**
     * Tarih gönderilince çağrılır — kendi sisteminize / dataLayer'a yazmak için. `false` döndürür ya da `false` ile
     * çözülürse izleyici reddedilir (ör. sunucunuz kabul etmedi). Yanıt gelene kadar buton bekler.
     */
    onSubmit?: (result: AgeGateSubmit) => boolean | void | Promise<boolean | void>;
}

/** Reklam engelleyicinin bulunduğu tarayıcı — adım metinleri buna göre seçilir. */
export type AdblockBrowser = 'brave' | 'opera' | 'firefox' | 'safari' | 'ios' | 'edge' | 'chrome' | 'other';

export interface AdblockResult {
    blocked: boolean;
    /** `element`: yem öğe gizlendi (eklenti), `network`: reklam adresi isteği engellendi (yerleşik engelleyici / eklenti / DNS). */
    method?: 'element' | 'network';
    browser: AdblockBrowser;
}

export interface AdblockDetectorOptions {
    /** Başlık ve açıklama; verilmezse dil dosyasındaki metin. */
    title?: string;
    text?: string;
    /** Adımlar; verilmezse tarayıcıya göre hazır adımlar (Brave kalkanı, Opera, Safari içerik engelleyicileri, eklenti). `false` → adım yok. */
    steps?: string[] | false;
    /** Butonların altındaki küçük not. */
    note?: string;
    /** Arka plan görseli; verilmezse poster bulanık görünür. */
    image?: string;
    /** "Yine de devam et" butonu; geçen izleyiciye bu sekmede yeniden sorulmaz. Varsayılan false (duvar). */
    dismissible?: boolean;
    /**
     * Ağ denemesi: reklam adresine çerezsiz, yanıtı okunmayan tek istek (`HEAD`). Yerleşik engelleyicileri (Opera, Brave)
     * bu yakalar. Varsayılan Google AdSense betiği; kendi adres(ler)inizi verebilir, `false` ile kapatabilirsiniz.
     */
    network?: boolean | string[];
    /** Sitenizin kendi kararı (ör. reklamsız abonelik): `true` → kontrol yapılmaz, ekran çıkmaz. */
    skip?: () => boolean | Promise<boolean>;
    /** Engelleyici bulununca çağrılır. */
    onDetect?: (result: AdblockResult) => void;
}

export interface GeoCheckerOptions {
    allowedCountries?: string[];
    region?: 'EU' | 'MENA';
    warningMessages?: string[];
    /** Ülkeyi döndüren JSON API'si (GET). Varsayılan: ücretsiz, anahtarsız geojs — `https://get.geojs.io/v1/ip/geo.json`. */
    apiUrl?: string;
    parameter?: string;
    /** Kendi tespitiniz: ülke kodunu döndüren fonksiyon (ör. header/token gerektiren bir API, sunucu tarafı tespit). Verilirse `apiUrl`/`parameter` kullanılmaz. */
    getCountry?: () => string | Promise<string>;
}

export interface RedirectScreenSuggestion {
    url: string;
    title: string;
    image?: string;
    /** Başlığın altındaki kısa metin (kanal, izlenme…). */
    subtitle?: string;
    /** Görselin üstündeki süre rozeti, ör. "12:34". */
    duration?: string;
}

/** Paylaşım ağları. */
export type ShareNetwork = 'x' | 'whatsapp' | 'facebook' | 'linkedin' | 'telegram' | 'reddit' | 'email';

export interface ShareOptions {
    /** Paylaşılacak adres. Varsayılan: sayfanın canonical adresi, yoksa sayfa adresi. */
    url?: string;
    /** Paylaşım metni. Varsayılan sayfa başlığı. */
    title?: string;
    /** Gösterilecek ağlar ve sırası. Varsayılan ['x', 'whatsapp', 'facebook', 'linkedin', 'telegram', 'email']; [] → yalnızca kopyala. */
    networks?: ShareNetwork[];
    /** "Bu andan başlat" seçeneği (bağlantıya ?t= eklenir). Varsayılan true. */
    startAt?: boolean;
    /** Zaman parametresinin adı. Varsayılan 't'. */
    param?: string;
    /** Sayfa ?t=… ile açılınca o saniyeden başlat (90, 1:30, 1m30s). Varsayılan true. */
    readParam?: boolean;
    /** Kontrol çubuğu butonu. Varsayılan true (`player.openShare()` ile de açılır). */
    button?: boolean;
}

/** İnceleme konusu: düz metin (kimliği de odur) ya da `{ id, label }`. */
export type ReviewCategory = string | { id: string; label: string };

/** İncelemeyi gönderen kişi — sunucu bunu doğrulamalı (oturumdan), istemciye güvenmemeli. */
export interface HopeReviewer {
    id?: string;
    name?: string;
    email?: string;
}

/** Sunucuya giden inceleme paketi (şema `hopecoreplayer.review/1`). */
export interface HopeReviewPayload {
    schema: 'hopecoreplayer.review/1';
    /** İstemcinin ürettiği benzersiz kimlik (UUID) — `Idempotency-Key` başlığıyla da gelir; tekrar denemede aynı kalır. */
    id: string;
    /** ISO 8601 (UTC). */
    createdAt: string;
    video: {
        id: string;
        /** Kaynak adresi — sorgu ve hash temizlenir (imzalı adreslerdeki anahtar gitmesin). */
        src: string;
        title: string | null;
        /** Saniye; canlıda null. */
        duration: number | null;
        live: boolean;
    };
    moment: {
        /** Saniye (3 ondalık). */
        time: number;
        /** "01:02:05.250" */
        timecode: string;
        /** Karede işaretlenen nokta — videonun görüntü alanına göre 0–1. */
        point: { x: number; y: number } | null;
        /** JPEG kare görüntüsü (data URL), izleyici eklediyse. */
        snapshot: { type: 'image/jpeg'; width: number; height: number; dataUrl: string } | null;
    };
    review: {
        text: string;
        category: string | null;
        /** 1–5; `rating` kapalıysa null. */
        rating: number | null;
    };
    /** `anonymous` seçildiyse null. */
    reviewer: HopeReviewer | null;
    anonymous: boolean;
    /** `collect.playback: false` ise null. */
    playback: {
        quality: string | null;
        height: number | null;
        rate: number;
        volume: number;
        muted: boolean;
        captions: string | null;
        fullscreen: boolean;
        paused: boolean;
    } | null;
    /** `collect.device: false` ise null. */
    client: {
        language: string;
        locale: string;
        timezone: string | null;
        userAgent: string;
        viewport: { width: number; height: number };
        screen: { width: number; height: number; dpr: number };
        player: { width: number; height: number };
        /** Sayfanın adresi (yalnızca origin + yol; `collect.page: false` ise null). */
        page: string | null;
        playerVersion: string;
    } | null;
    /** `metadata` seçeneğinden — sizin ek alanlarınız. */
    metadata: Record<string, unknown> | null;
}

/** Gönderilmiş bir inceleme (sayaç ve "Gönderdiklerin" listesi). */
export interface HopeReviewItem {
    id: string;
    time: number;
    category?: string | null;
    /** Metnin başı (liste için). */
    excerpt?: string;
    createdAt?: string;
    /** Sunucudaki durum, ör. 'open' | 'resolved' — listede rozet olarak görünür. */
    status?: string;
}

/** Gönderim yanıtı (POST gövdesi, JSON). Hepsi isteğe bağlı. */
export interface HopeReviewResult {
    id?: string;
    /** İzleyicinin bu videodaki toplam inceleme sayısı — verilirse sayaç bununla güncellenir. */
    count?: number;
    status?: string;
}

export interface ReviewOptions {
    /** POST adresi (JSON). https ya da aynı site olmalı (localhost serbest). `submit` verilirse kullanılmaz. */
    endpoint?: string;
    /** Kendi gönderiminiz (GraphQL, SDK…) — verilirse `endpoint` kullanılmaz. Hata fırlatırsa "Gönderilemedi" gösterilir. */
    submit?: (payload: HopeReviewPayload, init: { signal: AbortSignal }) => Promise<HopeReviewResult | void> | HopeReviewResult | void;
    /** Ek istek başlıkları (ör. `Authorization`) — fonksiyon her gönderimde çağrılır (taze token). */
    headers?: Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>);
    /** fetch `credentials`. Varsayılan 'same-origin' (çerez yalnızca aynı sitede gider). */
    credentials?: RequestCredentials;
    /**
     * İzleyicinin önceki incelemeleri (sayaç + liste): GET adresi (`?videoId=&reviewerId=` eklenir) ya da fonksiyon.
     * Yanıt `{ count, items }` ya da `HopeReviewItem[]`. Verilmezse bu tarayıcıda gönderilenler sayılır.
     */
    history?: string | ((query: { videoId: string; reviewer: HopeReviewer | null }) => Promise<{ count?: number; items?: HopeReviewItem[] } | HopeReviewItem[]>);
    /** Video kimliği. Varsayılan `options.id`, yoksa kaynak adresi (sorgusuz). */
    videoId?: string;
    /** Video başlığı. Varsayılan sayfa başlığı. */
    title?: string;
    /** Gönderen — panelde "… olarak gönderilecek" yazar. */
    reviewer?: HopeReviewer | (() => HopeReviewer | null);
    /** "İsmimi gösterme" seçeneği (reviewer null gider). Varsayılan false. */
    allowAnonymous?: boolean;
    /** Konular. Varsayılan Genel / Hata / Öneri / Soru; `false` gizler. */
    categories?: ReviewCategory[] | false;
    /** 1–5 yıldız puanı. Varsayılan false. */
    rating?: boolean;
    /** Karede nokta işaretleme. Varsayılan true. */
    pin?: boolean;
    /** "Kareyi ekle" seçeneği (JPEG). Varsayılan true; CORS izni olmayan ya da DRM'li videoda görünmez. */
    snapshot?: boolean;
    /** En az / en çok karakter. Varsayılan 3 / 2000. */
    minLength?: number;
    maxLength?: number;
    /** Hangi bağlam bilgileri gönderilsin. Varsayılan hepsi true. Panelde "Gönderilecek bilgiler" listesi buna uyar. */
    collect?: { playback?: boolean; device?: boolean; page?: boolean };
    /** Pakete eklenecek kendi alanlarınız. */
    metadata?: Record<string, unknown> | (() => Record<string, unknown>);
    /** Gönderimden hemen önce paketi değiştirin; `false` → gönderilmez. */
    beforeSend?: (payload: HopeReviewPayload) => HopeReviewPayload | false | Promise<HopeReviewPayload | false>;
    /** Panel açılınca video durur, kapanınca devam eder. Varsayılan true. */
    pauseOnOpen?: boolean;
    /** İstek zaman aşımı (ms). Varsayılan 15000. */
    timeoutMs?: number;
    /** Kontrol çubuğu butonu (sayaç rozetiyle). Varsayılan true; `player.openReview()` ile de açılır. */
    button?: boolean;
}

/** Bağlantı koptu ekranı: ağ gidince otomatik yeniden bağlanma. Canlı yayında varsayılan açık. */
export interface ReconnectOptions {
    /** Video (VOD) için de kullan — konum korunur. Varsayılan false (yalnızca canlı yayın). */
    vod?: boolean;
    /** En fazla deneme; sonra normal hata ekranı. Varsayılan 20. */
    maxAttempts?: number;
    /** İlk bekleme (sn), her denemede ikiye katlanır. Varsayılan 2. */
    initialDelay?: number;
    /** En uzun bekleme (sn). Varsayılan 30. */
    maxDelay?: number;
    /** Canlıda görüntü bu kadar saniye donarsa bağlantı kopmuş sayılır. Varsayılan 15; 0 kapatır. */
    stallTimeout?: number;
}

export interface AudioDescriptionOptions {
    /** Ayrı anlatım dosyası (mp3 / m4a): videoyla eş zamanlı çalar, orijinal sesin üstüne karışır. */
    src?: string;
    /** Başlangıçta açık (izleyicinin kayıtlı tercihi yoksa). Varsayılan false. */
    default?: boolean;
    /** Anlatımın ses düzeyi (0–1), player sesiyle çarpılır. Varsayılan 1. */
    volume?: number;
}

/** Ödeme duvarı butonu (abone ol / giriş yap). */
export interface PaywallAction {
    /** Buton metni. Varsayılan dil dosyasındaki metin. */
    label?: string;
    /** Açılacak adres (http(s) ya da göreli). Verilmezse yalnızca `hp:paywall` olayı gelir. */
    url?: string;
    /**
     * Sitenizin kendi abonelik / giriş akışı (ör. modal pencere). Verilirse adres açılmaz. `true` döndürür ya da `true`
     * ile çözülürse (abone oldu / giriş yaptı) kilit açılır ve video kaldığı yerden sürer.
     */
    onClick?: () => boolean | void | Promise<boolean | void>;
}

export interface PaywallOptions {
    /** Ücretsiz önizleme süresi (sn). VOD'da videonun o saniyesi, canlıda izlenen süre. */
    previewSeconds: number;
    /** Önizleme bitince çıkan ekranın başlığı ve metni. */
    title?: string;
    text?: string;
    /** Ana buton ("Abone ol"). */
    subscribe?: PaywallAction;
    /** İkinci buton ("Giriş yap"); `false` gizler. */
    login?: PaywallAction | false;
    /** Ekranın arka plan görseli (verilmezse video karesi bulanık görünür). */
    image?: string;
    /** Önizleme sırasında köşede kalan süre rozeti. Varsayılan true. */
    badge?: boolean;
    /** true → kilit açık (abone / giriş yapmış): duvar hiç devreye girmez. */
    unlocked?: boolean;
    /**
     * Sitenizin üyelik sistemine sorulur (oturum, token…): ilk oynatmada önceden — `true` → kilit açılır, abone sınırda
     * hiç durmaz; `false` ise önizleme bitince bir kez daha (bu arada giriş yapmış olabilir), yanıt gelene kadar video durur.
     */
    checkAccess?: () => boolean | Promise<boolean>;
}

export interface WatermarkOptions {
    /** Gösterilecek metin — ör. kullanıcının e-postası, kimliği ya da oturum kodu. */
    text: string;
    /** Opaklık (0–1). Varsayılan 0.3. */
    opacity?: number;
    /** Kaç saniyede bir yer değiştirsin. Varsayılan 15; 0 → sabit (`position`). */
    moveEvery?: number;
    /** Sabit konum (`moveEvery: 0` iken). Varsayılan 'bottom-right'. */
    position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
    /** Yazı boyutu (px). Varsayılan 14. */
    fontSize?: number;
    /** Yazı rengi. Varsayılan beyaz. */
    color?: string;
}

export interface ClipOptions {
    /** En kısa / en uzun klip (sn). Varsayılan 3 / 60. */
    minDuration?: number;
    maxDuration?: number;
    /** Klip açılınca seçilen uzunluk (sn). Varsayılan 15. */
    defaultDuration?: number;
    /** Paylaşılacak adres. Varsayılan: canonical, yoksa sayfa adresi. */
    url?: string;
    /** Paylaşım metni. Varsayılan sayfa başlığı. */
    title?: string;
    /** Paneldeki ağlar. Varsayılan ['x', 'whatsapp', 'telegram', 'email']; [] → yalnızca kopyala. */
    networks?: ShareNetwork[];
    /** Adres parametresi (`?clip=80-105`). Varsayılan 'clip'. */
    param?: string;
    /** Sayfa `?clip=` ile açılınca klibi oynat. Varsayılan true. */
    readParam?: boolean;
    /** Klip sonunda başa dön. Varsayılan true. */
    loop?: boolean;
    /** Kontrol çubuğu butonu. Varsayılan true (`player.openClip()` ile de açılır). */
    button?: boolean;
}

/** Birlikte izle mesajı — player'lar arasında sizin kanalınızla (WebSocket, Firebase…) taşınır. */
export interface WatchPartyMessage {
    type: 'play' | 'pause' | 'seek' | 'rate' | 'sync';
    /** Mesaj anındaki video saniyesi. */
    time: number;
    paused: boolean;
    rate: number;
    /** Gönderildiği an (Date.now()) — gecikme telafisi için. */
    at: number;
    /** Gönderen (`name`). */
    from?: string;
}

export interface WatchPartyOptions {
    /** Bu izleyicinin adı (diğerlerinin bildirimlerinde görünür). */
    name?: string;
    /** Yerel değişiklik olunca çağrılır — mesajı kanalınıza gönderin. `hp:watchparty` (`send`) olayı da gelir. */
    send?: (message: WatchPartyMessage) => void;
    /** Bu kadar saniyeden fazla fark varsa hizala. Varsayılan 1. */
    tolerance?: number;
    /** Oynarken kaç saniyede bir `sync` gönderilsin. Varsayılan 5; 0 → yalnızca değişikliklerde. */
    heartbeat?: number;
    /** "Ali durdurdu" gibi bildirimler. Varsayılan true. */
    notify?: boolean;
}

/** Zamanlı yorum (VOD: o saniyede ekrandan akar). */
export interface TimedComment {
    time: number;
    text: string;
    author?: string;
}

export interface ReactionsOptions {
    /** Tepki tepsisindeki emojiler. Varsayılan ['👍', '❤️', '😂', '😮', '👏', '🔥']. */
    emojis?: string[];
    /** Videoya bağlı yorumlar — o saniyede ekranın üstünden akar. */
    comments?: TimedComment[];
    /** Tepsiye yorum yazma kutusu. Varsayılan false. */
    input?: boolean;
    /** Ekranda aynı anda en fazla yorum. Varsayılan 6. */
    maxComments?: number;
    /** Yorumlar başlangıçta açık (ayarlar menüsünden kapatılabilir). Varsayılan true. */
    showComments?: boolean;
    /** Kontrol çubuğu butonu. Varsayılan true. */
    button?: boolean;
}

/** Eğitim modunda zamana bağlı not. */
export interface CourseNote {
    id: string;
    time: number;
    text: string;
}

export interface CourseProgress {
    /** İzlenen benzersiz süre (sn) ve süreye oranı (0–100). */
    watched: number;
    percent: number;
    completed: boolean;
    /** İzlenen aralıklar [başlangıç, bitiş]. */
    ranges: Array<[number, number]>;
    notes: CourseNote[];
}

export interface CourseOptions {
    /** Ders kimliği — ilerleme ve notlar bu anahtarla bu tarayıcıda saklanır. */
    id: string;
    /** İzlenmemiş kısma ileri sarmayı engelle. Varsayılan true. */
    preventSkip?: boolean;
    /** Tamamlandı sayılma oranı (0–1). Varsayılan 0.9. */
    completeAt?: number;
    /** `hp:course` `progress` olayının geldiği yüzdeler. Varsayılan [25, 50, 75, 100]. */
    milestones?: number[];
    /** Seek bar'da izlenen kısımlar. Varsayılan true. */
    showWatched?: boolean;
    /** Not paneli (zamana bağlı notlar ve yer imleri). Varsayılan true. */
    notes?: boolean;
    /** En yüksek oynatma hızı (ör. 1.5). Varsayılan sınırsız. */
    maxRate?: number;
    /** Önceden kaydedilmiş ilerleme (ör. sunucunuzdan) — yereldekiyle birleştirilir. */
    initial?: Partial<Pick<CourseProgress, 'ranges' | 'notes'>>;
}

export interface PodcastOptions {
    /** Uyku zamanlayıcısı (ayarlar menüsü). Varsayılan true; dakika listesi verilebilir (varsayılan [5, 15, 30, 45, 60]). */
    sleepTimer?: boolean | { minutes?: number[] };
    /**
     * Sessiz kısımları hızlı geç (ayarlar menüsünde açılır). Sesi Web Audio ile dinler — kaynak başka alan adındaysa CORS
     * gerekir. `threshold`: sessizlik eşiği (dB, varsayılan -45), `minDuration`: en kısa sessizlik (sn, 0.5),
     * `rate`: sessizlikte hız (varsayılan 3).
     */
    skipSilence?: boolean | { threshold?: number; minDuration?: number; rate?: number; default?: boolean };
    /**
     * Seek bar yerine dalga formu. `data`: hazır tepe değerleri; `src`: o değerlerin JSON adresi; `true` → ses dosyası
     * indirilip hesaplanır (CORS gerekir, büyük dosyalarda önerilmez). `bars`: çubuk sayısı (varsayılan 120).
     */
    waveform?: boolean | { data?: number[]; src?: string; bars?: number };
}

/** Gizlilik onayı kategorileri — bkz. `privacy`. */
export interface PrivacyConsent {
    /** Reklam gösterilsin mi; false → hiç reklam isteği yapılmaz (IMA, Prebid, DAI, duraklatma reklamı, tetikleyiciler). */
    ads?: boolean;
    /** Kişiselleştirilmiş (hedefli) reklam; false → GAM etiketlerine npa=1, GPT nonPersonalizedAds, Prebid açık artırması yok. */
    personalizedAds?: boolean;
    /** Ölçüm: QoE / GA4 analitiği, izleme pikselleri (sponsorluk, reklam tetikleyici, işaretler), CMCD oturum kimliği. */
    analytics?: boolean;
    /** İşlevsel: tercihlerin / ilerlemenin cihazda saklanması (localStorage), konum API'si, Cast SDK. */
    functional?: boolean;
}

/** OneTrust kategori kimlikleri (Cookie Consent'te "Category ID"); bir kategoriye birden fazla grup verilebilir. */
export interface PrivacyGroupMap {
    personalizedAds?: string | string[];
    analytics?: string | string[];
    functional?: string | string[];
    ads?: string | string[];
}

export interface PrivacyOptions extends PrivacyConsent {
    /**
     * Onay kaynağı: 'onetrust' (OnetrustActiveGroups), 'cookiebot' (Cookiebot.consent), 'tcf' (IAB TCF v2 — __tcfapi;
     * Didomi, Quantcast, Usercentrics, OneTrust TCF modu…). Verilmezse yalnızca bu seçenekteki değerler ve
     * `getConsent` / `player.setPrivacy()` kullanılır.
     */
    source?: 'onetrust' | 'cookiebot' | 'tcf';
    /** OneTrust grup eşlemesi. Varsayılan: analytics C0002, functional C0003, personalizedAds C0004. */
    groups?: PrivacyGroupMap;
    /** Kendi onay sisteminiz: başlangıçta çağrılır, sonucu uygulanır (değişince `player.setPrivacy()`). */
    getConsent?: () => PrivacyConsent | Promise<PrivacyConsent>;
    /**
     * Onay yanıtı gelene kadar varsayılan: 'deny' (varsayılan — kişiselleştirme, analitik ve kayıt kapalı; reklam
     * kişiselleştirilmeden gösterilebilir) ya da 'grant'.
     */
    default?: 'deny' | 'grant';
    /** Reklam isteği ilk onay yanıtını en fazla bu kadar bekler (ms). Varsayılan 2000. */
    waitMs?: number;
}

export interface StableVolumeOptions {
    /** İzleyici seçmemişse açık başlasın. Varsayılan false. */
    default?: boolean;
}

export interface SnapshotOptions {
    /** İndirmeden önce dosya adı sorulsun. Varsayılan true. */
    askName?: boolean;
    /** Dosya biçimi. 'png' kayıpsız (varsayılan), 'jpeg' daha küçük. */
    format?: 'png' | 'jpeg';
    /** JPEG kalitesi (0–1). Varsayılan 0.95. */
    quality?: number;
    /** Önerilen dosya adı; verilmezse video adı + zaman (ör. `fragman-01m42s`). */
    fileName?: string;
}

export interface TouchLockOptions {
    /** Kilidi açmak için basılı tutma süresi (ms). Varsayılan 800. */
    holdMs?: number;
}

export interface AmbientOptions {
    /** Işığın yoğunluğu (0–1). Varsayılan 0.7. */
    opacity?: number;
    /** Işığın player dışına taşması (genişliğe oran, 0–0.5; her yönde aynı piksel). Varsayılan 0.12. */
    spread?: number;
    /** Renklerin güncellenme aralığı (ms, en az 100). Varsayılan 2000. */
    updateMs?: number;
    /** Bulanıklık düzeyi (1–20; büyüdükçe daha yumuşak, daha az ayrıntı). Varsayılan 5. */
    blur?: number;
    /** Renk doygunluğu (0–3; 1 = videodaki gibi). Varsayılan 1.4. */
    saturation?: number;
    /** Parlaklık (0–2; 1 = videodaki gibi). Varsayılan 1. */
    brightness?: number;
    /** Ayarlar menüsünde izleyicinin aç-kapa satırı (tercih hatırlanır). Varsayılan true. */
    menu?: boolean;
}

export interface SignLanguageOptions {
    /** İşaret dili videosu (MP4 / WebM; Safari'de HLS de). Ana videoyla eş zamanlı, sessiz oynar. */
    src: string;
    /** Ayarlar menüsündeki ad. Varsayılan dil dosyasındaki metin. */
    label?: string;
    /** Köşe. Varsayılan 'bottom-right' (izleyici sürükleyip başka köşeye bırakabilir). */
    position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
    /** Genişlik (player genişliğine oran, 0.15–0.5). Varsayılan 0.28. */
    size?: number;
    /** Başlangıçta açık (izleyicinin kayıtlı tercihi yoksa). Varsayılan false. */
    default?: boolean;
    /** İşaret dili videosu ana videoya göre kaç saniye kaydırılsın. Varsayılan 0. */
    offset?: number;
    /** Kontrol çubuğu butonu. Varsayılan true. */
    button?: boolean;
}

export interface MultiviewSource {
    /** Kamera kimliği (olaylarda ve `switchCamera()`'da). */
    id: string;
    /** Görünen ad, ör. "Sahne", "Seyirci". */
    label: string;
    /** Yayın adresi (HLS önerilir; MP4 de olur). */
    src: string;
    type?: string;
    /** Önizleme görseli (küçük ekranlar ve poster önizleme). */
    poster?: string;
    /**
     * Saat etiketi (EXT-X-PROGRAM-DATE-TIME) yoksa senkron için: bu kamera etkinliğin kaçıncı saniyesinde başladı.
     * Kameraların biri etiketsizse hepsine verin.
     */
    offset?: number;
}

export interface MultiviewOptions {
    sources: MultiviewSource[];
    /** Başlangıç kamerası (`id`). Varsayılan ilk kamera. */
    start?: string;
    /** 'focus' (varsayılan): seçili kamera büyük, diğerleri küçük; 'grid': bölünmüş ekran (2–4). */
    layout?: 'focus' | 'grid';
    /** 'focus' görünümünde küçük ekranların yeri. Varsayılan 'bottom'. */
    thumbnails?: 'bottom' | 'right';
    /**
     * Küçük ekranlarda ne görünsün: 'video' canlı (düşük kaliteli) akış, 'poster' görsel. 'auto' (varsayılan):
     * masaüstünde video, mobilde poster — veri ve pil için.
     */
    previews?: 'auto' | 'video' | 'poster';
    /** Poster önizlemelerini kaç saniyede bir yenile (canlı yayın kareleri için). Varsayılan 0 (yenileme yok). */
    posterRefresh?: number;
    /** Mobilde aynı anda en fazla kaç akış (ana dahil). Varsayılan 2. */
    maxMobileStreams?: number;
    /** Kamera değişince ve oynarken kameraları aynı ana hizala. Varsayılan true. */
    sync?: boolean;
    /** Kontrol çubuğunda görünüm (tek / bölünmüş) butonu. Varsayılan true. */
    button?: boolean;
}

export interface DocumentPipOptions {
    /** Pencere genişliği (px). Varsayılan: player genişliği (320–640). */
    width?: number;
    /** Pencere yüksekliği (px). Varsayılan: genişlik × player oranı. */
    height?: number;
}

export interface InteractiveChoice {
    /** Seçenek kimliği — olaylarda ve sonuçta döner. Verilmezse sırası. */
    id?: string;
    text: string;
}

export interface InteractiveItemBase {
    /** Benzersiz kimlik (olaylarda döner, verilmezse sırası). */
    id?: string;
    /** Görüneceği saniye. */
    time: number;
    /** Kaç saniye açık kalsın (videonun zamanıyla). Varsayılan: anket / quiz 15, kart 8. */
    duration?: number;
    /** Açılınca videoyu duraklat (cevaplanınca / kapatınca devam eder). Varsayılan false. */
    pause?: boolean;
    /** Köşe. Varsayılan 'top-right' (anket / quiz için 'center' de olur). */
    position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'center';
    /** Kapat (X) butonu. Varsayılan true. */
    dismissible?: boolean;
    /** Bu öğenin seek bar noktasının rengi (`InteractiveOptions.markerColor`'dan önceliklidir). */
    markerColor?: string;
}

export interface InteractivePoll extends InteractiveItemBase {
    type: 'poll';
    question: string;
    choices: (string | InteractiveChoice)[];
    /** Oy dağılımı (yüzde gösterimi için) — verilmezse yalnızca seçim işaretlenir. Sunucudan da gelebilir: bkz. `onAnswer`. */
    results?: number[];
}

export interface InteractiveQuiz extends InteractiveItemBase {
    type: 'quiz';
    question: string;
    choices: (string | InteractiveChoice)[];
    /** Doğru seçeneğin sırası (0'dan). */
    answer: number;
    /** Cevaptan sonra gösterilecek açıklama. */
    explanation?: string;
}

export interface InteractiveCard extends InteractiveItemBase {
    /** 'product': fiyatlı ürün kartı; 'link': başlık + buton. */
    type: 'product' | 'link';
    title: string;
    url: string;
    image?: string;
    /** Ürün fiyatı, ör. "₺1.299". */
    price?: string;
    /** Eski fiyat (üstü çizili). */
    oldPrice?: string;
    /** Kısa metin (marka, açıklama). */
    subtitle?: string;
    /** Buton metni. Varsayılan: ürün → "Satın al", bağlantı → "Git". */
    cta?: string;
    /** "Sponsorlu" etiketi. */
    sponsored?: boolean;
    /** Yeni sekmede aç. Varsayılan true. */
    newTab?: boolean;
}

export type InteractiveItem = InteractivePoll | InteractiveQuiz | InteractiveCard;

export interface InteractiveOptions {
    items: InteractiveItem[];
    /**
     * Cevap gelince çağrılır (anket oyu, quiz cevabı). Anket için güncel oy dağılımını (`number[]`, yüzde ya da sayı)
     * döndürürseniz sonuçlar onunla gösterilir — ör. sunucunuza POST edip cevabı döndürün.
     */
    onAnswer?: (answer: { item: InteractiveItem; id: string; choice: number; choiceId: string; correct?: boolean }) => void | number[] | Promise<void | number[]>;
    /** Aynı öğe bir izleyiciye bir kez sorulsun (localStorage, `id` ile). Varsayılan true. */
    rememberAnswers?: boolean;
    /** Seek bar'da öğe noktaları. Varsayılan true. */
    markers?: boolean;
    /** Noktaların rengi. Varsayılan altın sarısı (#f5c518). CSS: `--hp-ia-marker-color`. */
    markerColor?: string;
}

export interface TranscriptOptions {
    /** Başlangıçta açık. Varsayılan false. */
    open?: boolean;
    /** Gösterilecek altyazı izi (label ya da srclang). Varsayılan: seçili altyazı, yoksa ilk iz. */
    track?: string;
    /** Arama kutusu. Varsayılan true. */
    search?: boolean;
    /** Oynayan satırı görünür tut. Varsayılan true. */
    autoScroll?: boolean;
    /** Kontrol çubuğunda aç / kapat butonu. Varsayılan true. */
    button?: boolean;
    /** Panelin yeri. Varsayılan 'right'. */
    position?: 'right' | 'left';
}

export interface HeatmapOptions {
    /** Tepe noktasının üzerine gelince "En çok izlenen an" etiketi. `string` → kendi metniniz. Varsayılan true. */
    peakLabel?: boolean | string;
    /** Yoğunluk değerleri — videoya eşit aralıklarla yayılır; ölçek serbest (en yüksek değere göre normalize). */
    data?: number[];
    /** `data` yerine: sayı dizisi döndüren JSON adresi. */
    src?: string;
    /** 'hover' (varsayılan): seek bar üzerine gelince; 'always': kontroller görünürken hep. */
    show?: 'hover' | 'always';
    /** Eğrinin en yüksek noktası (px). Varsayılan 36. */
    height?: number;
}

export type RedirectCardPosition ='bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export interface RedirectScreenOptions {
    enabled?: boolean;
    /** 'screen' modunda video bittikten sonraki geri sayım (sn). Varsayılan 10. */
    time?: number;
    /** Sıradaki videonun başlığı. */
    title?: string;
    /** Sıradaki videonun görseli (16:9 önerilir). */
    image?: string;
    /** Yönlendirilecek adres ('screen' / 'card' modunda zorunlu). */
    url?: string;
    /** Öneri ızgarası: 'endScreen' modunda video bitince, diğer modlarda iptal edilince gösterilir. */
    suggestions?: RedirectScreenSuggestion[];
    /**
     * 'screen' (varsayılan): video bitince tam alan "Sıradaki video" ekranı + `time` sn geri sayım.
     * 'card': video bitmeden `showBefore` sn kala köşede küçük "Sıradaki" kartı; geri sayım videoyla birlikte işler,
     * video bitince yönlendirilir. Karta tıklayınca hemen gidilir, X ile iptal edilir.
     * 'endScreen': yönlendirme yok — video bitince doğrudan `suggestions` ızgarası (bitiş ekranı).
     */
    mode?: 'screen' | 'card' | 'endScreen';
    /** Öneri ızgarasının başlığı. Verilmezse dil dosyasından ("Önerilen videolar"). */
    suggestionsTitle?: string;
    /** Öneri ızgarasında "Tekrar izle" butonu. Varsayılan true. */
    replay?: boolean;
    /** 'card' modunda bitişe kaç sn kala kart görünsün. Varsayılan 10. */
    showBefore?: number;
    /** 'card' modunda kartın köşesi. Varsayılan 'bottom-right'. */
    position?: RedirectCardPosition;
    /** Üst etiket, ör. "Sıradaki" / "Şimdi izle". Verilmezse dil dosyasından. */
    label?: string;
    /** Başlığın altındaki kısa metin (kanal, kategori…). */
    subtitle?: string;
    /** Görselin üstündeki süre rozeti, ör. "12:34". */
    duration?: string;
    /** Yeni sekmede aç. Varsayılan false (aynı sekmede). */
    newTab?: boolean;
}

/** Çoklu dokunuş hareketi türü — ileride `'tripletap'` eklenebilir. */
export type TapGestureType = 'doubletap';
/** Ekranın bölgesi: sol/sağ üçte bir, orta, ya da tamamı. */
export type TapRegion = 'left' | 'center' | 'right' | 'full';
export type TapPointer = 'touch' | 'mouse' | 'pen' | 'any';
export type TapAction = 'seekStep' | 'togglePlay' | 'toggleFullscreen' | 'toggleMute';

export interface TapGesture {
    type: TapGestureType;
    region: TapRegion;
    /** Hangi işaretçiyle — varsayılan `'touch'` (masaüstünde çift tık normal davranışını korur). */
    pointer?: TapPointer;
    action: TapAction;
    /** `seekStep` için saniye; negatif = geri. Verilmezse solda -10, sağda +10. */
    value?: number;
}

export interface ContextMenuOptions {
    /** Menüye "İstatistikler" satırı ekler — player üstünde canlı teknik bilgi paneli açar. Varsayılan false. */
    stats?: boolean;
}

export interface SkipButtonsOptions {
    /** Geri sarma süresi (sn); `false` geri butonunu gizler. Varsayılan 10. */
    back?: number | false;
    /** İleri sarma süresi (sn); `false` ileri butonunu gizler. Varsayılan 10. */
    forward?: number | false;
}

export interface QrResumeOptions {
    /** QR'nin ortasına yerleştirilecek logo görseli (PNG/SVG URL) — verilmezse düz QR kod. */
    logo?: string;
    /** Logo, QR'nin genişliğinin kaçı kadar alan kaplasın (0-0.3 arası mantıklı) — varsayılan 0.22. Çok büyük değerler taranabilirliği bozabilir (H seviyesi hata düzeltme bile ~%30'u aşan kapatmaları tolere edemez). */
    logoScale?: number;
    /** Devam-URL'ine eklenen query parametresinin adı. Varsayılan 'vtime'. */
    paramName?: string;
    /** Bu süreden (sn) ERKEN duraklatmalarda QR gösterilmez (ör. video daha yeni başlamışken). Varsayılan 60. */
    minElapsed?: number;
    /** Videonun bitişine bu süreden (sn) AZ kalmışsa QR gösterilmez. Varsayılan 60. */
    minRemaining?: number;
    /** QR karekodun piksel boyutu (kare). Varsayılan 220. */
    size?: number;
    /** "Bir daha gösterme" tercihi SİTE GENELİNDE (sabit bir localStorage anahtarıyla, bkz. CaptionRenderer/StickyManager'daki aynı desen) kalıcı olsun mu. Varsayılan true. */
    rememberDismiss?: boolean;
}

export interface DubbingTrack {
    /** Tek kaynak. Varsayılan dilde verilmezse player'ın `src` / `sources`'ı kullanılır. */
    src?: string;
    type?: string;
    /**
     * Bu dilin kaynakları — `sources` ile aynı biçimde: HLS + MP4 kaliteleri gibi biçim grupları, kalite menüsü ve
     * `sourcePriority`'ye göre yedeğe düşme bu dil için de çalışır. Verilirse `src` kullanılmaz.
     */
    sources?: HopeSourceOption[];
    label: string;
    srclang?: string;
    default?: boolean;
}

export interface DubbingOptions {
    tracks: DubbingTrack[];
}

export interface LiveWallClockOptions {
    locale?: string;
    timeZone?: string;
    showSeconds?: boolean;
    /** Seekbar hover tooltip'i: 'clock' (duvar saati) | 'behind' (canlıdan -N sn) | 'both'. */
    tooltipMode?: 'clock' | 'behind' | 'both';
}
