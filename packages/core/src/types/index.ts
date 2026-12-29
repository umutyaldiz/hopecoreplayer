import type { HopeLocale, HopeLocaleStrings } from '../i18n/types';
import type { PluginEntry } from '../plugin-api/types';
import type { AdTriggersOptions, AdsOptions, DaiOptions, OutstreamOptions, PauseAdOptions, RewardedUnlockOptions, SponsorshipOptions, SsaiOptions } from './ads';
import type { AccessibilityOptions, AdblockDetectorOptions, AgeGateOptions, AmbientOptions, AudioDescriptionOptions, AudioOptions, CastOptions, ClipOptions, ContextMenuOptions, CountdownScreenOptions, CourseOptions, DocumentPipOptions, DubbingOptions, GeoCheckerOptions, GestureOptions, HeatmapOptions, HistoryOptions, InViewAutoplayOptions, InteractiveOptions, LiveWallClockOptions, LoopSectionOptions, MarkersOptions, MultiviewOptions, PaywallOptions, PlaylistOptions, PodcastOptions, PrivacyOptions, QrResumeOptions, ReactionsOptions, ReconnectOptions, RedirectScreenOptions, ReviewOptions, SegmentItem, ShareOptions, SignLanguageOptions, SkipButtonsOptions, SkipSegment, SnapshotOptions, SpriteThumbnailsOptions, StableVolumeOptions, StickyOptions, StoryOptions, TapGesture, TouchLockOptions, TranscriptOptions, WatchPartyOptions, WatermarkOptions } from './features';
import type { HopeAnalyticsOptions, HopeCmcdOptions, HopeDashOptions, HopeDrmOptions, HopeHlsOptions, HopeSourceFormat, HopeSourceOption, HopeSubtitleOption, HopeThemePreset, QualityLimitOptions } from './media';
export * from './media';
export * from './ads';
export * from './features';
export * from './events';
export type { HopeLocale, HopeLocaleStrings };

export interface HopePlayerOptions {
    id?: string;
    /** Tek kaynak — sources verilmemişse kullanılır. .m3u8 ise otomatik HLS. */
    src?: string;
    /**
     * Birden fazla kalite/kaynak — doluysa kalite menüsü gösterilir. Farklı biçimler (ör. bir HLS + MP4 kaliteleri)
     * biçime göre gruplanır: bir grup çalınır ve menüde yalnızca onun kaliteleri görünür; grup ölümcül hata verirse
     * (yüklenemedi, desteklenmiyor, yayın koptu) konum korunarak sıradaki gruba geçilir. Sıra: `sourcePriority`.
     */
    sources?: HopeSourceOption[];
    /**
     * Biçim grupları hangi sırayla denensin, ör. `['hls', 'mp4']`. Verilmezse listede ilk görünme sırası.
     * Listede olmayan biçimler sona eklenir. Tarayıcının hiç oynatamadığı biçim (ör. Safari'de webm) atlanır.
     */
    sourcePriority?: HopeSourceFormat[];
    poster?: string;
    /**
     * Ses modu: video alanında kapak, plak ve başlık; tam ekran / PiP butonları gizlenir, kontroller hep görünür kalır.
     * `src` bir ses dosyası (mp3, m4a, aac, ogg, wav, flac) ya da yalnızca ses içeren bir HLS olabilir.
     */
    audio?: boolean | AudioOptions;
    autoplay?: boolean;
    muted?: boolean;
    loop?: boolean;
    /**
     * Hazır tema preset'i — `data-theme` attribute'u olarak uygulanır (bkz.
     * `theme/tailwind.css`, docs/THEMING.md). Bilinen preset'ler için
     * otomatik tamamlama sağlanıyor, ama herhangi bir string verilebilir
     * (geliştirici kendi `[data-theme='...']` CSS kuralını yazabilir) —
     * bu yüzden union bir literal tip değil, `HopeThemePreset | (string & {})`.
     */
    theme?: HopeThemePreset | (string & {});
    subtitles?: HopeSubtitleOption[];
    /** Ayarlar menüsündeki oynatma hızları. Varsayılan [0.5, 0.75, 1, 1.25, 1.5, 2]. `[]` "Oynatma hızı" satırını kaldırır. */
    playbackRates?: number[];
    /**
     * Ayarlar ikonunun köşesinde oynayan görüntünün kalite rozeti: "HD" (720p+), "2K" (1440p), "4K" (2160p), "8K".
     * Gerçekten oynayan çözünürlükten okunur ("Otomatik"te de ABR'nin o anki kalitesi). 720p altında rozet yok.
     * Varsayılan true; `false` gizler.
     */
    qualityBadge?: boolean;
    /** CMCD: HLS / DASH segment isteklerine CDN için oturum ve oynatma bilgisi. `analytics` açıksa aynı oturum kimliği. */
    cmcd?: boolean | HopeCmcdOptions;
    /** Kalite sınırları: en yüksek kalite, veri tasarrufu, player boyutuna sığdırma. Varsayılan kapalı. */
    qualityLimit?: QualityLimitOptions;
    /**
     * Canlı yayında ilerleme çubuğu (geri sarılabilir canlıda DVR çubuğu). Varsayılan true; `false` canlıda gizler —
     * "● CANLI" rozeti ve klavyeyle sarma kalır. VOD'u etkilemez.
     */
    liveSeekBar?: boolean;
    /** Kontrol çubuğundaki Picture-in-Picture butonu. Varsayılan true (tarayıcı destekliyorsa); `false` gizler. */
    pipButton?: boolean;
    /** Ses çubuğu: `'horizontal'` (varsayılan, butonun yanında açılır) ya da `'vertical'` (butonun üstünde). Dokunmatikte buton yalnızca sessize alır. */
    volumeSlider?: 'horizontal' | 'vertical';
    /** Altyazı varken kontrol çubuğundaki CC (aç / kapat) butonu, kısayol `C`. Varsayılan true; `false` gizler. */
    captionsButton?: boolean;
    /** Ses seviyesi göstergesi: buton içi alttan seviye kadar dolar, tooltip'te "Sessize al · 70%". Varsayılan true; `false` kapatır. */
    volumePercent?: boolean;
    /**
     * Document Picture-in-Picture (Chrome / Edge 116+): PiP penceresinde player'ın kendi kontrolleri, altyazı, menüler
     * ve reklam katmanı. Desteklemeyen tarayıcıda normal PiP. Varsayılan kapalı.
     */
    documentPip?: boolean | DocumentPipOptions;
    /** Belirli anlarda anket, quiz, ürün kartı ya da bağlantı kartı. */
    interactive?: InteractiveOptions;
    /** Çoklu kamera: aynı etkinliğin birden fazla yayını — kamera seçimi ve bölünmüş ekran (en fazla 4). */
    multiview?: MultiviewOptions;
    /** Paylaşım: bağlantıyı kopyala, "bu andan" bağlantısı (?t=) ve seçilen sosyal ağlar. */
    share?: boolean | ShareOptions;
    /** İnceleme modu: izleyici o an için görüş yazar; videonun o anki bilgileriyle sizin API'nize gönderilir. */
    review?: ReviewOptions;
    /** Bağlantı koptu ekranı ve otomatik yeniden bağlanma. Canlı yayında varsayılan açık; `false` kapatır. */
    reconnect?: boolean | ReconnectOptions;
    /**
     * Sesli betimleme: `true` yayının kendi betimleme ses izini (HLS CHARACTERISTICS="public.accessibility.describes-video")
     * kullanır; `{ src }` ayrı bir anlatım dosyasını videoyla eş zamanlı, orijinal sesin üstüne karıştırır.
     */
    audioDescription?: boolean | AudioDescriptionOptions;
    /** Ödeme duvarı: ilk N saniye ücretsiz, sonra "Abone ol / Giriş yap" ekranı. */
    paywall?: PaywallOptions;
    /** Kişiye özel, yer değiştiren filigran (ör. kullanıcı e-postası) — ekran kaydıyla korsanı caydırır. */
    watermark?: WatermarkOptions;
    /** Klip oluştur ve paylaş: izleyici bir aralık seçer, bağlantı yalnızca o kısmı oynatır (`?clip=80-105`). */
    clips?: boolean | ClipOptions;
    /** Birlikte izle: oynat / durdur / sarma birden fazla player arasında eşitlenir (kanal sizde). */
    watchParty?: WatchPartyOptions;
    /** Uçan emoji tepkileri ve videoya bağlı (zamanlı) yorumlar. */
    reactions?: boolean | ReactionsOptions;
    /** Eğitim modu: izlenmemiş kısma sarma engeli, gerçek izlenme oranı, zamana bağlı notlar. */
    course?: CourseOptions;
    /** Podcast araçları: uyku zamanlayıcısı, sessiz kısımları hızlı geçme, dalga formu. */
    podcast?: boolean | PodcastOptions;
    /** İşaret dili videosu: köşede, ana videoyla eş zamanlı oynar. */
    signLanguage?: SignLanguageOptions;
    /**
     * Ortam ışığı: videonun renkleri player'ın arkasına yumuşak ışık olarak yansır. Varsayılan kapalı.
     * Yalnızca oynarken, sekme ve player görünürken, tam ekran dışında güncellenir; düşük pilde durur. DRM'li videoda çalışmaz.
     */
    ambient?: boolean | AmbientOptions;
    /**
     * Sabit ses: yüksek ve alçak sesleri dengeler (Web Audio kompresör); ayarlar menüsünde aç-kapa, seçim hatırlanır.
     * Başka alan adından CORS izni olmadan gelen kaynakta kullanılamaz.
     */
    stableVolume?: boolean | StableVolumeOptions;
    /** Video ya da reklam oynarken ekran kararmasın (Screen Wake Lock); sessiz döngü videolarında kilit alınmaz. Varsayılan true. */
    wakeLock?: boolean;
    /** Anlık görüntü: o anki kareyi videonun kendi çözünürlüğünde indirir (kontrol çubuğunda buton). DRM'li videoda çalışmaz. */
    snapshot?: boolean | SnapshotOptions;
    /** Dokunma kilidi: ayarlar menüsünden ekran kilitlenir, dokunuşlar yok sayılır; basılı tutunca açılır. Varsayılan kapalı. */
    touchLock?: boolean | TouchLockOptions;
    /**
     * Gizlilik onayı (KVKK / GDPR): reklam kişiselleştirme, analitik ve cihazda saklama onaya göre açılıp kapanır.
     * OneTrust / Cookiebot / TCF bağlayıcıları ya da kendi sisteminiz (`getConsent`, `player.setPrivacy()`). Sayfa
     * genelidir — tüm player'lar aynı onayı kullanır.
     */
    privacy?: PrivacyOptions;
    /**
     * Kontrol çubuğundaki tam ekran butonu. Varsayılan true; `false` gizler. Yalnızca buton: `F` kısayolu ve
     * `tapGestures`'taki `toggleFullscreen` çalışmaya devam eder.
     */
    fullscreenButton?: boolean;
    /**
     * Kontrol çubuğundaki butonların sırası ve grubu. Anahtarlar: sol `play`, `skipBack`, `skipForward`, `volume`, `time`;
     * sağ `captions`, `settings`, `pip`, `fullscreen`; eklentiler `loop`, `liveClock`, `transcript`, `share`, `clip`, `reactions`,
     * `notes`, `signLanguage`, `snapshot`, `multiview`, `cast` ve kendi eklentilerinizin id'si. Listede olmayanlar
     * `'...'` yerine (yoksa grubun sonuna) gelir; bir anahtar öbür gruba da taşınabilir. Varsayılan:
     * `{ left: ['play', 'skipBack', 'skipForward', 'volume', 'time'], right: ['captions', '...', 'settings', 'pip', 'fullscreen'] }`.
     */
    controlsOrder?: { left?: string[]; right?: string[] };
    /**
     * Fullscreen API'si olmayan tarayıcılarda (iPhone Safari) tam ekran. `'auto'` (varsayılan): iOS'un yerleşik
     * video oynatıcısına geçer — bizim kontroller, altyazı stili ve eklentiler görünmez; lineer reklamda tam ekrandan çıkılır.
     * `'browser'`: player tarayıcı penceresini kaplar (CSS) — kontroller, eklentiler ve reklam player içinde kalır,
     * reklam gelince tam ekrandan çıkılmaz. API'si olan tarayıcılarda (masaüstü, Android, iPad) etkisi yok.
     */
    fullscreenMode?: 'auto' | 'browser';
    /** Fare video üzerinden ayrılınca kontrol çubuğunun/merkez play butonunun kaybolmadan önce beklediği süre (ms). Varsayılan 1200. */
    autoHideDelayMs?: number;
    /** Video oynarken fare bu süre (ms) kıpırdamazsa imleç gizlenir; `false` = hiç gizleme. Varsayılan 5000. */
    cursorHideDelayMs?: number | false;
    /**
     * Videoya dokununca/tıklayınca oynat/duraklat. `'auto'` (varsayılan): dar player'da (kompakt düzen, tam ekran
     * dışında) dokunmatikte kapalı — dokunuş kontrolleri gösterir/gizler; büyük player'da ve fareyle açık.
     * `true`: her zaman açık, `false`: hiç (yalnızca oynat butonu).
     */
    tapToPlay?: 'auto' | boolean;
    /**
     * Sayfa açılınca ne kadarının önceden yükleneceği (HTML `preload`). Varsayılan `'metadata'`:
     * yalnızca süre/boyut bilgisi — veri harcamaz, süre ve ilk kare hazır olur.
     */
    preload?: 'none' | 'metadata' | 'auto';
    /** Kontroller gizliyken videonun en altında kenardan kenara 1px ilerleme çizgisi. Varsayılan false. */
    miniProgress?: boolean;
    /**
     * Player'ın en-boy oranı: '16 / 9' (varsayılan), '4 / 3', '21 / 9', '9 / 16', '1 / 1' — '21:9' yazımı ya da sayı
     * (2.35) da olur. Video farklı orandaysa siyah bantlarla sığdırılır. Tam ekran ve story kendi oranını kullanır.
     * CSS'ten de verilebilir: `hope-player { --hp-aspect-ratio: 21 / 9; }`.
     */
    aspectRatio?: string | number;
    /** Ödüllü reklamla yüksek kalite kilidi — bkz. RewardedUnlockOptions. */
    rewardedUnlock?: RewardedUnlockOptions;
    /** Sponsorluk katmanı (renkler, logo, giriş) — ayarları sizin API'nizden alır. */
    sponsorship?: SponsorshipOptions;
    /** Kurallara göre (saniye, tam ekrana giriş, duraklatma…) tetiklenen Ad Manager out-of-page reklamları — bkz. AdTriggersOptions. */
    adTriggers?: AdTriggersOptions;
    /** TV'ye yayın: Google Cast (Chromecast) ve AirPlay — varsayılan kapalı, bkz. CastOptions. */
    cast?: CastOptions;
    /** Süre göstergesinde kalan süreyi (-0:10 / 0:15) gösterme. Varsayılan false (geçen süre). */
    showRemainingTime?: boolean;
    /** Oynat butonunun yanında geri/ileri sarma butonları. `true` = 10 sn geri + 10 sn ileri. Varsayılan kapalı. */
    skipButtons?: boolean | SkipButtonsOptions;
    /**
     * Dar player'da (480 px altı) sade alt satır: ±10 sn butonları gizlenir (dokunmatikte onların yerine videonun sağına /
     * soluna çift dokunarak sarılır, `tapGestures` verilmediyse); buton kutuları yerine alttan koyu geçiş, kenara yakın
     * butonlar. Geniş player etkilenmez. Varsayılan `'always'` (fare ya da dokunmatik); `true` = yalnızca dokunmatik
     * ekranda; `false` = önceki düzen.
     */
    mobileLayout?: boolean | 'always';
    /** ←/→ ve J/L klavye kısayollarıyla kaç saniye sarılır. Varsayılan 5. */
    keyboardSeekStep?: number;
    /**
     * Klavye kısayolları player'a tıklamadan / odaklanmadan da sayfanın her yerinde çalışır (yazı alanları ve odaktaki
     * buton / bağlantı hariç). Birden fazla player'da tuşu en son etkileşilen, yoksa ekranda en çok görünen alır.
     * Varsayılan false (kısayollar yalnızca player odaktayken).
     */
    globalShortcuts?: boolean;
    /**
     * Klavye kısayollarını değiştir: eylem → tuş ya da tuş listesi ("k", "Shift+ArrowRight", "Space"); `false` eylemi,
     * `hotkeys: false` tüm kısayolları kapatır. Verilmeyen eylemler varsayılanda kalır.
     */
    hotkeys?: HotkeysOptions;
    /** Telefonda / tablette yatay bir video tam ekrana girince ekranı yatay kilitler (destekleyen tarayıcılarda). Varsayılan true. */
    orientationLock?: boolean;
    /** `,` / `.` ile kare kare ilerlemede kare hızı (fps). Verilmezse oynarken ölçülür, ölçülemezse 30. */
    frameRate?: number;
    /** HLS oynatma ayarları — motor seçimi, hls.js config'i (buffer/ABR/düşük gecikme), kimlik bilgisi. */
    hls?: HopeHlsOptions;
    /** DASH (.mpd) oynatma ayarları. */
    dash?: HopeDashOptions;
    /** Şifreli içerik (Widevine / PlayReady / FairPlay / ClearKey). HLS, DASH ve MP4'te çalışır. */
    drm?: HopeDrmOptions;
    /** Deneyim (QoE) ölçümleri ve izlenme olayları; `true` = yalnızca `hp:analytics` olayı. */
    analytics?: boolean | HopeAnalyticsOptions;
    /** Sağ tık menüsü (player adı + sürüm). Varsayılan açık; `false` tarayıcının kendi menüsünü geri getirir. */
    contextMenu?: boolean | ContextMenuOptions;
    /** Ekranın sol/sağına çift dokunma hareketleri. `true` = solda 10 sn geri, sağda 10 sn ileri (dokunmatik). Varsayılan kapalı. */
    tapGestures?: boolean | TapGesture[];
    /**
     * UI dili — hazır gelen `'tr'` (varsayılan) / `'en'`, ya da herhangi bir
     * string (yalnızca `labels` ile TAM override veriliyorsa). Kontrol
     * çubuğu/menüler/ekranlar/plugin UI'larının TÜM sabit metinlerini
     * (reklam dahil — IMA SDK'nın kendi ad-UI dili de bunu takip eder,
     * bkz. `AdsPlayerContext.locale`) etkiler; marker/playlist/segment gibi
     * entegratörün kendi İÇERİK verisini DEĞİŞTİRMEZ (bkz. docs/THEMING.md).
     * HTML attribute olarak da verilebilir (`<hope-player locale="en">`).
     */
    locale?: HopeLocale;
    /** `locale`'in üstüne, yalnızca belirtilen anahtarları override eden kısmi bir sözlük — kendi dilini eklemek ya da birkaç metni özelleştirmek için. */
    labels?: Partial<HopeLocaleStrings>;
    /** true ya da bir AdsOptions objesi — plugin yalnızca bu alan varsa dinamik yüklenir. */
    ads?: boolean | AdsOptions;
    /**
     * true: player'ın tüm hataları (medya, yayın, reklam, altyazı) sağ tık menüsündeki "Hata ayıklama" penceresinde
     * ayrıntılarıyla listelenir (giriş yalnızca kayıtlı hata varsa görünür). Kayıt her zaman tutulur —
     * `player.errorLog` ile kodla da okunabilir.
     */
    debug?: boolean;
    /** Basılı tut → ileri sar/hızlandır. */
    gesture?: boolean | GestureOptions;
    /** A/B döngü — "son N saniye" veya manuel iki nokta. */
    loopSection?: boolean | LoopSectionOptions;
    /** Viewport dışına çıkınca otomatik duraklat, girince devam ettir. */
    inViewAutoplay?: boolean | InViewAutoplayOptions;
    /** Viewport dışına çıkınca köşede küçük (sticky) oynatmaya devam et. */
    sticky?: boolean | StickyOptions;
    /** Tek player üzerinde sıralı oynatma listesi + liste UI. */
    playlist?: PlaylistOptions;
    /** Dikey video akışı (Shorts/Story modu). */
    story?: StoryOptions;
    /** Zaman tabanlı seekbar işaretçileri (popup/ping/custom action destekli). */
    markers?: MarkersOptions;
    /** Seekbar üzerinde bölüm/segment bantları. */
    segments?: SegmentItem[];
    /**
     * Bölümler dosyadan: WebVTT bölüm dosyası ya da JSON (podcast `{ chapters: [...] }`, Apple HLS bölüm JSON'u,
     * `[{ start, end, text }]`). Verilmezse HLS yayınındaki `com.apple.hls.chapters` oturum verisi kullanılır;
     * `false` onu da kapatır. `segments` verilmişse o kullanılır.
     */
    chapters?: string | false;
    /** Altyazıdan üretilen, aranabilir ve tıklayınca o ana giden transkript paneli. */
    transcript?: boolean | TranscriptOptions;
    /** Seek bar üzerinde "en çok izlenen" yoğunluk eğrisi — değerler dizisi ya da HeatmapOptions. */
    heatmap?: number[] | HeatmapOptions;
    /** "İntroyu atla" / "Özeti atla" / "Jeneriği atla" butonları — bölüm oynarken görünür, basınca sonuna atlar. */
    skipSegments?: SkipSegment[];
    /**
     * Ayarlar menüsünde "Erişilebilirlik": yakınlaştırma, görüntü filtreleri (siyah-beyaz, gün / gece ışığı, yüksek
     * kontrast, renk körlüğü), mono ses, ses güçlendirme, büyük kontroller, klavye kısayolları listesi. Varsayılan kapalı.
     */
    accessibility?: boolean | AccessibilityOptions;
    /**
     * Zaman ve ses geçmişi: yarıda bırakılan video kaldığı yerden başlar (bildirimle, "Baştan başla" ile geri alınır);
     * ses seviyesi / sessiz durumu hatırlanır. Kayıtlar izleyicinin tarayıcısında. Varsayılan kapalı.
     */
    history?: boolean | HistoryOptions;
    /** Eklentiler: `[eklenti]`, `[[eklenti, seçenekler]]` ya da yükleyici `() => import('./x')`. Bkz. `definePlugin`. */
    plugins?: PluginEntry[];
    /** Seekbar üzerinde hover-scrub sprite sheet önizlemesi. */
    spriteThumbnails?: SpriteThumbnailsOptions;
    /** Oynatıcı yüklenmeden önce hedef tarihe kadar geri sayım ekranı. */
    countdownScreen?: CountdownScreenOptions;
    /** Oynatıcı yüklenmeden önce IP-coğrafya tabanlı erişim kontrolü. */
    geoChecker?: GeoCheckerOptions;
    /** Yaş doğrulama: içerik ve reklam, izleyici doğum tarihini girip `minAge`'i geçene kadar yüklenmez. */
    ageGate?: boolean | AgeGateOptions;
    /** Reklam engelleyici algılanınca içerikten önce "kapatıp yenileyin" ekranı. Kullanılmazsa yüklenmez. */
    adblockDetector?: boolean | AdblockDetectorOptions;
    /** İçerik bitince "N saniye içinde sıradaki video" ekranı. */
    redirectScreen?: RedirectScreenOptions;
    /** Yeterince izlenmiş bir noktada duraklatılınca "telefonundan devam et" QR kodu. */
    qrResume?: QrResumeOptions;
    /** Duraklatınca video sola sıkışır, sağda Google display (GPT) reklamı gösterilir. */
    pauseAd?: PauseAdOptions;
    /** Outstream: içerik olmadan yalnızca reklam; görünür olunca açılır, bitince kapanır (`src` gerekmez). */
    outstream?: OutstreamOptions;
    /** Ayarlar menüsüne "Ses/Dil" alt menüsü ekler — seçim TÜM kaynağı değiştirir (ayrı dublaj dosyaları). */
    dubbing?: DubbingOptions;
    /** Canlı yayında kontrol çubuğunda duvar saati + seekbar hover tooltip'inde "ne zaman izleniyor / canlıdan ne kadar geride". */
    liveWallClock?: boolean | LiveWallClockOptions;
    /** Google IMA DAI (sunucu taraflı reklam ekleme) — canlı stream manifest'i StreamManager üzerinden istenir. */
    dai?: DaiOptions;
    /**
     * Sunucu taraflı reklam (SSAI) ve HLS Interstitials: reklam yayından gelir; player reklam arayüzünü, SVTA 2053 Ad Creative
     * Signaling takip piksellerini, tıklamayı ve atlamayı yönetir. hls.js ile (MSE) çalışır.
     */
    ssai?: boolean | SsaiOptions;
    /**
     * SCTE-35 reklam arası sinyallerini okur — HLS (EXT-X-CUE-OUT / CUE-OUT-CONT / CUE-IN, EXT-OATCLS-SCTE35, EXT-X-SCTE35,
     * EXT-X-SPLICEPOINT-SCTE35, EXT-X-DATERANGE SCTE35-OUT/IN/CMD) ve DASH (EventStream / emsg, urn:scte:scte35:2013:xml,
     * 2014:xml+bin, 2013:bin). `hp:scte35`, `hp:adbreakstart`, `hp:adbreakend` olaylarını yayınlar. Reklam istemek için
     * `ads.live.adTagLive`. Açıkken Safari'de de (MSE varsa) hls.js kullanılır: yerel oynatıcı CUE-OUT etiketlerini vermez.
     */
    scte35?: boolean;
}

/** Klavye kısayolu eylemleri. */
export type HotkeyAction =
    | 'togglePlay'
    | 'seekBack'
    | 'seekForward'
    | 'volumeUp'
    | 'volumeDown'
    | 'toggleMute'
    | 'toggleFullscreen'
    | 'toggleCaptions'
    | 'togglePip'
    | 'frameBack'
    | 'frameForward'
    | 'seekStart'
    | 'seekEnd'
    | 'seekPercent'
    | 'speedDown'
    | 'speedUp';

/** options.hotkeys — bkz. HopePlayerOptions.hotkeys. */
export type HotkeysOptions = false | Partial<Record<HotkeyAction, string | string[] | false>>;
