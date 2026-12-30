// Reklam seçenekleri: IMA / VAST, Prebid, canlı reklam ve SCTE-35, ödüllü kilit, sponsorluk, tetikleyiciler, pause reklamı, DAI.
import type { RetryDelayEntry } from './media';

/** ads.notices ayrıntıları. */
export interface AdNoticesOptions {
    /** Reklam beklenirken "Reklam yükleniyor…". Varsayılan true. */
    loading?: boolean;
    /** Reklam gelmedi / hata: "Reklam yok" (yalnızca kullanıcı beklediyse). Varsayılan true. */
    empty?: boolean;
    /** Reklam dolu geldiğinde, başlamadan önceki geri sayım (sn); 0 kapatır. Varsayılan 3. VMAP'in kendi zamanladığı aralarda yoktur. */
    countdown?: number;
    /** Geri sayım bitince reklama geçiş animasyonu. Varsayılan 'fade'. */
    transition?: 'fade' | 'blur' | 'wipe' | 'none';
    /** Bildirimin yeri. Varsayılan 'bottom-right'. */
    position?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
}

export interface AdsRetryOptions {
    enabled?: boolean;
    maxRetry?: number;
    retryDelay?: number;
    retryDelayPattern?: RetryDelayEntry[];
    /** Aynı fallback tag'i kaç kez dene, sonra zincirdeki bir sonrakine geç. */
    maxAttemptsPerTag?: number;
    /** 0–1, hesaplanan delay'e ± rastgelelik ekler (thundering herd önleme). */
    jitter?: number;
    /** 'preroll' (vars.) yalnızca preroll'u retry eder, 'all' hepsini. */
    retryScope?: 'preroll' | 'all';
}

export interface PrebidBidderConfig {
    bidder: string;
    params: Record<string, unknown>;
}

/** Tek bir break (preroll ya da midroll) için Prebid auction ayarları — VideoPrebid constructor'ına birebir aktarılır. */
export interface PrebidBreakOptions {
    enabled?: boolean;
    adUnitCode?: string;
    gamAdUnit?: string | null;
    gpid?: string | null;
    sizes?: Array<[number, number]>;
    bidders?: PrebidBidderConfig[];
    timeout?: number;
    playbackMethod?: number;
    skip?: 0 | 1;
    skipafter?: number;
    maxduration?: number;
    minduration?: number;
    api?: number[];
    protocols?: number[];
    mimes?: string[];
    /** true ise kazanan bid ham CPM yerine cpm * lossFactors[bidder] (yoksa 1) ile seçilir — yalnızca gamAdUnit boşken (direkt VAST modu) etkilidir. */
    applyLossFactor?: boolean;
    lossFactors?: Record<string, number>;
    /**
     * GAM isteğine eklenecek ek `cust_params` (key-value) — auction kazanılsa da kazanılmasa da (ya da Prebid yüklenemese,
     * retry'da) GAM reklam birimine gider. JSON: `{ "kategori": "spor", "etiket": ["mac", "ozet"], "sezon": 2026 }` ya da
     * metin: `"kategori=spor&etiket=mac,ozet"`. Aynı anahtar tag'de varsa bu kazanır; `hb_*` anahtarları (Prebid
     * hedeflemesi) ezilemez. `midroll.custParams` genel değerlerle birleşir.
     */
    custParams?: CustParams;
}

/** Ad Manager key-value'ları (`cust_params`): JSON nesnesi (değer metin, sayı, boolean ya da dizi) veya `"k=v&k2=a,b"` metni. */
export type CustParams = Record<string, string | number | boolean | Array<string | number>> | string;

export interface PrebidOptions extends PrebidBreakOptions {
    /** pbjs.setConfig({consentManagement}) içine birebir aktarılır — auction'dan önce, en fazla bir kez. */
    consentManagement?: {
        gdpr?: Record<string, unknown>;
        usp?: Record<string, unknown>;
        gpp?: Record<string, unknown>;
    } | null;
    /** Ayrıca verilmezse midroll hiçbir zaman auction'a girmez, doğrudan adTagMidroll fallback kullanılır. */
    midroll?: PrebidBreakOptions;
}

export type OmidAccessMode = 'full' | 'domain' | 'limited';
export type OmidVendor =
    | 'COMSCORE' | 'DOUBLEVERIFY' | 'GOOGLE' | 'INTEGRAL_AD_SCIENCE' | 'MEETRICS' | 'MOAT'
    | 'NIELSEN' | 'PIXELATE' | 'OTHER';

export interface AdsOptions {
    /** Tek VAST URL ya da sıralı fallback zinciri. */
    adTagPreroll?: string | string[];
    adTagMidroll?: string | string[];
    adTagPostroll?: string | string[];
    /**
     * VMAP: adTagPreroll ile birlikte verilirse preroll ayrı istenir, ardından VMAP değiştirilmeden (midroll/postroll için) istenir.
     * GAM Ad Rule'da bu VMAP'in preroll pod'u 0 olmalı. Tek başına verilirse doğrudan preroll gibi istenir.
     */
    adTagVmap?: string;
    /** Saniye — ilk midrollden önce bekleme + midroll'ler arası aralık; izlenen süreyle sayılır (duraklatma / sarma sayılmaz). */
    midrollIntervalSeconds?: number;
    /**
     * İlk preroll/VMAP isteğinin zamanı. 'visible' (varsayılan): player ekrana yaklaşınca (bir ekran boyu kala) —
     * sayfanın altındaki player için boşa istek atılmaz, kullanıcı oraya ulaştığında reklam çoğunlukla hazırdır.
     * 'load': hemen. 'play': oynatma isteğinde (bekleme istek süresi kadar uzar). Hazırda bekleyen preroll 5 dakikadan
     * eskiyse oynatılırken yeniden istenir.
     */
    requestWhen?: 'visible' | 'load' | 'play';
    /** Eski ad: `true` = `requestWhen: 'play'`. */
    requestOnPlay?: boolean;
    /**
     * Preroll beklenirken içeriğin en fazla bekletileceği süre (ms). İçerik preroll sonuçlanmadan (reklam başladı /
     * gelmedi / hata) oynamaz; bu süre dolarsa reklamsız başlar ve geç gelen preroll gösterilmez. Varsayılan 8000.
     */
    prerollTimeoutMs?: number;
    /** Reklam durum bildirimleri — varsayılan kapalı. true: "Reklam yükleniyor…", "Reklam yok", 3 sn geri sayım + geçiş. */
    notices?: boolean | AdNoticesOptions;
    retry?: AdsRetryOptions;
    /**
     * Opt-in — varsayılan kapalı. true olduğunda sayfadaki CMP (varsa)
     * window.__uspapi (USP/CCPA opt-out) ve window.__tcfapi (TCF2, Google
     * vendor 755 / purpose 1) üzerinden sorgulanır; yetersiz onay/opt-out
     * durumunda google.ima.settings.setPrivacySettings({nonPersonalizedAds:true})
     * zorlanır. IMA SDK zaten TC/GPP string'ini otomatik okuyup ekliyor —
     * bu yalnızca EK bir "Limited Ads" zorlaması.
     */
    consentAware?: boolean;
    /** VideoPrebid header bidding entegrasyonu — preroll + (opsiyonel) midroll. */
    prebid?: PrebidOptions;
    /**
     * Canlı yayında SCTE-35 tetiklemeli reklam: yayındaki reklam arası sinyali (HLS ve DASH, bkz. `scte35` seçeneği)
     * gelince `adTagLive` istenir; reklam bitince (izleyici canlıdaysa) canlı uca dönülür. Reklam gelmezse yayının kendi
     * ara içeriği oynar.
     */
    live?: LiveAdsOptions;
    /**
     * iPhone'un yerleşik (native) tam ekranında ve Picture-in-Picture'da reklam görünmez (yalnızca içerik videosu görünür).
     * 'exit' (varsayılan): lineer reklam arası başlarken bu yüzeyden çıkılır, reklam sayfada (görünür, tıklanabilir) oynar;
     * bitince bir dokunuşla geri dönmek için "Tam ekrana dön" butonu gösterilir.
     * 'defer': `midrollIntervalSeconds` midroll'ları kullanıcı yüzeyden çıkana kadar ertelenir. VMAP / SCTE-35 araları
     * zamanını IMA / yayın belirlediği için ertelenemez — bunlarda 'exit' davranışı uygulanır.
     */
    iosFullscreen?: 'exit' | 'defer';
    /**
     * Open Measurement (OM SDK) — reklamın içindeki ölçüm kodlarına (IAS, DoubleVerify, Moat, Google...) verilen erişim.
     * 'full' (varsayılan): ölçüm kodu sayfaya doğrudan erişir, görünürlüğü en doğru ölçer — premium alıcılar bunu ister.
     * 'domain': sayfayla aynı origin'de ama ayrı bir iframe'de. 'limited': izole iframe, yalnızca IMA'nın verdiği sinyaller.
     * Firma bazında: `{ default: 'limited', GOOGLE: 'full', DOUBLEVERIFY: 'full' }` (anahtarlar
     * `google.ima.OmidVerificationVendor` adları; `default` geri kalanlar için).
     */
    omidAccessMode?: OmidAccessMode | ({ default?: OmidAccessMode } & Partial<Record<OmidVendor, OmidAccessMode>>);
    /** Takip edilecek maksimum VAST wrapper (redirect) sayısı — setNumRedirects. Varsayılan 15 (SDK varsayılanı 4). */
    numRedirects?: number;
    /** VAST/wrapper zincirinin çözülmesi için üst sınır (ms) — AdsRequest.vastLoadTimeout. Varsayılan 10000. */
    vastLoadTimeoutMs?: number;
    /** Reklam creative'inin yüklenmesi için üst sınır (ms) — AdsRenderingSettings.loadVideoTimeout. Varsayılan 10000. */
    loadVideoTimeoutMs?: number;
}

export interface LiveAdsOptions {
    /** SCTE-35 sinyallerini okur (üst düzey `scte35: true` ile aynı) ve arada `adTagLive`'ı ister. */
    scte35?: boolean;
    /**
     * Reklam arasında istenecek VAST / VMAP etiketi. Makrolar: `[break_duration]` (sn, tam sayı),
     * `[break_duration_ms]`, `[break_id]`, `[break_num]` (bu oturumdaki kaçıncı ara).
     * GAM reklam bloğu için ör. `…&pmxd=[break_duration_ms]&pmad=4`.
     */
    adTagLive?: string;
    /** IMA bu sürede reklamla cevap vermezse (ms) aradan vazgeçilir, yayının kendi ara içeriği sürer. Varsayılan 10000. */
    breakTimeoutMs?: number;
    /** Kalan süresi bundan kısa araya (sn) reklam istenmez (ör. aranın sonunda katılan izleyici). Varsayılan 5. */
    minBreakSec?: number;
    /** İki reklamlı ara arasında en az bu kadar (sn). Varsayılan 0. */
    minIntervalSec?: number;
    /** İzleme başladıktan sonraki ilk N saniyede gelen aralara reklam istenmez. Varsayılan 0. */
    skipFirstSec?: number;
    /** Ara bitiş sinyali (IN) gelince oynayan reklam kesilip yayına dönülür. Varsayılan true. */
    cutOnBreakEnd?: boolean;
    /** Reklam bitince, ara başladığında canlı uçta olan izleyici canlı uca döner; geride olan geride kalır. Varsayılan true. */
    returnToLive?: boolean;
}

/** SCTE-35 segmentation_descriptor (tip, süre, UPID). */
export interface Scte35SegmentationDescriptor {
    eventId: number;
    cancel: boolean;
    /** segmentation_type_id (ör. 0x34 Provider Placement Opportunity Start); iptalde null. */
    typeId: number | null;
    /** Tipin adı (SCTE 35 Tablo 22). */
    type: string | null;
    /** segmentation_duration (sn). */
    duration: number | null;
    upidType: number;
    /** UPID: metin tabanlıysa metin, değilse hex. */
    upid: string;
    segmentNum: number;
    segmentsExpected: number;
    subSegmentNum?: number;
    subSegmentsExpected?: number;
    restrictions?: { webDeliveryAllowed: boolean; noRegionalBlackout: boolean; archiveAllowed: boolean; deviceRestrictions: number };
}

/** Çözülmüş SCTE-35 splice_info_section. */
export interface Scte35SpliceInfo {
    protocolVersion: number;
    sapType: number;
    encrypted: boolean;
    /** pts_adjustment (sn). */
    ptsAdjustment: number;
    tier: number;
    commandType: number;
    command: 'splice_null' | 'splice_schedule' | 'splice_insert' | 'time_signal' | 'bandwidth_reservation' | 'private_command' | 'unknown';
    spliceInsert?: {
        eventId: number;
        cancel: boolean;
        outOfNetwork: boolean;
        programSplice: boolean;
        immediate: boolean;
        /** pts_time + pts_adjustment (sn); hemen ise null. */
        spliceTime: number | null;
        breakDuration: { autoReturn: boolean; seconds: number } | null;
        uniqueProgramId: number;
        availNum: number;
        availsExpected: number;
    };
    timeSignal?: { spliceTime: number | null };
    privateIdentifier?: number;
    /** avail_descriptor provider_avail_id. */
    availId?: number;
    descriptors: Scte35SegmentationDescriptor[];
    /** CRC-32 doğru mu (XML'den gelen sinyallerde true). */
    crcValid: boolean;
}

/** Yayından okunan bir SCTE-35 sinyali (`hp:scte35` olayının detayı). */
export interface Scte35Signal {
    /** start: reklam arası başlıyor · end: bitti · cancel: iptal · info: arayla ilgisiz (ör. program başlangıcı, splice_null). */
    action: 'start' | 'end' | 'cancel' | 'info';
    /** splice_event_id / segmentation_event_id / DATERANGE ID. */
    id: string | null;
    /** Ara süresi (sn); bilinmiyorsa null. */
    duration: number | null;
    /** Aranın başından bu yana geçen süre (sn) — aranın ortasında katılınca (CUE-OUT-CONT, DATERANGE, DASH). */
    elapsed: number;
    source: 'hls' | 'dash';
    format: 'cue-out' | 'cue-out-cont' | 'cue-in' | 'oatcls' | 'ext-x-scte35' | 'splicepoint' | 'daterange' | 'event-stream' | 'emsg' | 'metadata-cue';
    /** Sinyalin etkili olduğu medya zamanı (sn). */
    time: number;
    command?: Scte35SpliceInfo['command'];
    segmentationTypeId?: number;
    segmentationType?: string;
    upid?: string;
    /** splice_info_section (hex), varsa. */
    raw?: string;
    spliceInfo?: Scte35SpliceInfo;
}

/** Ses modu: kapaklı, yalnızca ses oynatan player. */
/** Ödüllü reklamın sonucu: ödül verildi, kullanıcı kapattı ya da gösterilecek reklam yok. */
export type RewardedResult = 'granted' | 'closed' | 'nofill';

/** Ödüllü reklam kaynağı. */
export type RewardedProvider =
    /**
     * Google Publisher Tag (GPT) web rewarded — Ad Manager'da ödüllü reklam birimi gerekir. Yalnızca mobil uyumlu
     * sayfalarda (`<meta name="viewport" content="width=device-width, initial-scale=1">`) istenir.
     */
    | { type: 'gpt'; adUnitPath: string; /** Reklam hazır olmazsa vazgeçme süresi (ms). Varsayılan 8000. */ timeoutMs?: number }
    /** Kendi reklam sisteminiz: reklamı gösterip sonucu döndürün. */
    | {
          type: 'custom';
          /** `signal`: kullanıcı reklam hazırlanırken "Vazgeç" derse iptal edilir — reklamınızı durdurabilirsiniz. */
          show: (ctx: { signal: AbortSignal }) => Promise<RewardedResult | boolean>;
      };

/**
 * Ödüllü reklamla kalite kilidi: video düşük kalitede başlar; kullanıcı açıkça kabul edip bir reklam izlerse yüksek
 * kaliteler açılır. Google politikası: reklam yalnızca kullanıcının onayından sonra gösterilir, ödül önceden açıkça
 * yazılır, kullanıcı reklamı kapatabilir ve vazgeçmek videoyu izlemeyi engellemez.
 */
export interface RewardedUnlockOptions {
    provider: RewardedProvider;
    /** Bu yüksekliğe (px) kadar kaliteler serbest; üstü kilitli. Varsayılan 480. */
    maxFreeHeight?: number;
    /**
     * Kilit ne kadar açık kalır: 'video' (kaynak değişene kadar), 'session' (sekme kapanana kadar, varsayılan) ya da
     * dakika (ör. 30 — tarayıcıda saklanır).
     */
    unlockFor?: 'video' | 'session' | number;
    /** Video üzerinde "Yüksek kaliteyi aç" butonu. Varsayılan true. Kapalıysa kilit yalnızca ayarlar menüsünden açılır. */
    button?: boolean;
    /**
     * Reklam gelmezse (boş yanıt, hata, engelleyici, zaman aşımı) kilidi yine de aç — "şu an reklam yoktu" bildirimiyle.
     * Varsayılan true: reklam sistemindeki bir sorun kullanıcıyı düşük kaliteye mahkûm etmesin. `false`: "reklam yok"
     * bilgisi gösterilir, kilit kapalı kalır. Kullanıcı kendisi vazgeçerse kilit hiçbir durumda açılmaz.
     */
    grantOnNoFill?: boolean;
    /** Tarayıcı deposundaki anahtar (birden fazla site / kanal için ayırmak isterseniz). Varsayılan 'hope-rewarded-unlock'. */
    storageKey?: string;
}

/** Sponsorluk API'sinin döndürdüğü yapı. */
export interface SponsorshipConfig {
    /** false ya da yoksa katman kapalı. */
    active: boolean;
    /** Kampanya kimliği — giriş animasyonunun bir kampanya için bir kez gösterilmesi gibi durumlarda kullanılır. */
    id?: string;
    sponsor: {
        name: string;
        /** Logo görseli (PNG / SVG / WebP). */
        logo?: string;
        /** Logoya tıklanınca açılacak adres (yeni sekmede). */
        url?: string;
    };
    /** Player renkleri — CSS renk değerleri. */
    theme?: { accent?: string; onAccent?: string; surface?: string; onSurface?: string };
    /** Köşedeki logo. */
    logo?: {
        position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
        /** Genişlik (px). Varsayılan 96. */
        width?: number;
        /** 0–1. Varsayılan 0.9. */
        opacity?: number;
        /** Logonun yanındaki küçük yazı, ör. "Sunar". */
        label?: string;
    };
    /** Oynatma başlarken bir kez gösterilen "X sunar" kartı. */
    intro?: {
        text?: string;
        durationMs?: number;
        /**
         * Girişi her N dakikada bir tekrar göster (1–240). Gerçek izleme süresi sayılır: duraklatılmışken, sekme arka
         * plandayken ve reklam sırasında sayaç işlemez. Verilmezse yalnızca oynatma başında bir kez.
         */
        repeatMinutes?: number;
        /** Kampanya başına en fazla kaç kez gösterilsin (ilk gösterim dahil). Verilmezse sınır yok. */
        maxShows?: number;
    };
    /** Geçerlilik aralığı (ISO 8601). Dışındaysa katman uygulanmaz. */
    validFrom?: string;
    validUntil?: string;
    /** Takip pikselleri: gösterimde ve tıklamada GET ile çağrılır. */
    tracking?: {
        /** Kampanya başına bir kez (ilk oynatmada). */
        impression?: string[];
        click?: string[];
        /** Giriş kartı her gösterildiğinde (tekrarlar dahil). */
        intro?: string[];
    };
}

/**
 * Sponsorluk katmanı: player açılışta (ve istenirse periyodik) sizin API'nize istek atar; dönen ayarlarla renkler,
 * köşe logosu ve "X sunar" girişi uygulanır. API'yi kendi sisteminizde siz sağlarsınız (bkz. SponsorshipConfig).
 */
export interface SponsorshipOptions {
    /** JSON döndüren adres (GET). */
    endpoint: string;
    /** Adrese eklenecek sorgu parametreleri (ör. kanal, kategori). */
    params?: Record<string, string>;
    /** fetch ayarları (ör. credentials, headers). */
    fetchInit?: RequestInit;
    /** Canlı yayında kampanya değişimi için yenileme aralığı (sn). Verilmezse bir kez istenir. */
    refreshSeconds?: number;
    /** İstek zaman aşımı (ms). Varsayılan 5000. */
    timeoutMs?: number;
}

/**
 * Reklam tetikleyicisi: ne zaman bir Ad Manager (DFP) out-of-page reklamının isteneceği. `delay` (sn): olaydan bu kadar
 * sonra — o ana kadar koşul bozulursa (ör. tam ekrandan çıkıldı, oynatma devam etti) iptal.
 */
export type AdTrigger =
    /** İçerikte belirli saniyeler (VOD); canlıda gerçek izleme süresi. Doğal ilerlemede tetiklenir — ileri sarınca atlanır. */
    | { type: 'time'; at: number[] }
    /** Her N sn gerçek izlemede (duraklatma, arka plan sekme ve reklam sayılmaz). İlki `startAfter` sn sonra (varsayılan `every`). */
    | { type: 'interval'; every: number; startAfter?: number }
    /** İçeriğin yüzdesi (1–99), yalnızca VOD. */
    | { type: 'percent'; at: number[] }
    /** Tam ekrana her girişte. */
    | { type: 'fullscreen'; delay?: number }
    /** Tam ekrandan her çıkışta. */
    | { type: 'fullscreenExit'; delay?: number }
    /** İçerik ilk kez oynamaya başlayınca. */
    | { type: 'start'; delay?: number }
    /** Kullanıcı duraklatınca (hâlâ duraklatılmışsa). */
    | { type: 'pause'; delay?: number }
    /** Duraklatmadan sonra devam edince. */
    | { type: 'resume'; delay?: number }
    /** İçerik bitince. */
    | { type: 'ended'; delay?: number };

/** Ad Manager key-value'ları: JSON nesnesi (değer metin, sayı, boolean ya da dizi) veya `"k=v&k2=a,b"` metni. */
export type AdTriggerCustParams = CustParams;

export type AdTriggerLayout = 'none' | 'full' | 'center' | 'top' | 'bottom' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/** Tek bir reklam kuralı: hangi reklam birimi, hangi olaylarda, nasıl gösterilsin. */
export interface AdTriggerRule {
    /** Kural kimliği — olaylarda ve `hp_rule` hedeflemesinde. */
    id?: string;
    /** Ad Manager reklam birimi yolu, ör. '/1234567/video_oop'. Out-of-page slot olarak istenir; içeriği Ad Manager'da ne doldurulursa o. */
    adUnitPath: string;
    /** 'any' (varsayılan): her durumda. 'fullscreen': yalnızca tam ekrandayken. 'normal': yalnızca tam ekran değilken. */
    mode?: 'any' | 'normal' | 'fullscreen';
    triggers: AdTrigger[];
    /** Slot hedeflemesi (key-value). Player ayrıca `hp_trigger`, `hp_mode`, `hp_rule` ekler. */
    targeting?: Record<string, string | string[]>;
    /**
     * DFP isteğinin `cust_params` (key-value) değerleri — JSON: `{ "kategori": "spor", "etiket": ["mac", "ozet"], "sezon": 2026 }`
     * ya da metin: `"kategori=spor&etiket=mac,ozet"`. API yanıtında `cust_params` adıyla da yazılabilir. `targeting`'i ezer.
     */
    custParams?: AdTriggerCustParams;
    /**
     * Reklam kutusunun player içindeki yeri. 'none' (varsayılan): player yalnızca out-of-page isteğini atar ve kreatifi
     * player içine yerleştirir — kutu, etiket, kapat butonu, karartma yok; görünüm ve kapanış kreatifin kendi kodunda
     * (kapatmak için `player.closeAdTrigger()`). 'full': tüm video alanı; diğerleri o köşede/kenarda bir kutu.
     */
    layout?: AdTriggerLayout;
    /** Kutu boyutu [genişlik, yükseklik] px ('full' dışı) — sığmazsa oranı korunarak küçülür. Verilmezse reklamın kendi boyutu. */
    size?: [number, number];
    /** Arkayı karart ('none' dışı). Varsayılan false ('full' düzende true). */
    backdrop?: boolean;
    /** Reklam görünürken içeriği duraklat, kapanınca devam et. Varsayılan false. */
    pauseContent?: boolean;
    /** Kapat (X) butonu ('none' dışı). Varsayılan true. */
    closeButton?: boolean;
    /** Kapat butonu kaç sn sonra görünsün. Varsayılan 0. */
    closeDelay?: number;
    /** Kaç sn sonra kendiliğinden kapansın. Verilmezse kullanıcı kapatana / koşul bozulana kadar. */
    duration?: number;
    /** Kutunun üstündeki "Reklam" etiketi ('none' dışı) — metin ya da `false` (gizle). */
    label?: string | false;
    /** Video başına en fazla kaç gösterim (dolu gelenler). */
    maxShows?: number;
    /** Bu kuralın iki gösterimi arasındaki en az süre (sn). */
    minGapSeconds?: number;
    /** Player bu genişlikten (px) darsa istenmez. */
    minPlayerWidth?: number;
    /** Takip pikselleri (GET). */
    tracking?: { impression?: string[]; close?: string[]; empty?: string[] };
}

/** Reklam tetikleyici API'sinin döndürdüğü yapı. */
export interface AdTriggersConfig {
    /** false ya da yoksa modül kapalı. */
    active: boolean;
    id?: string;
    /** Geçerlilik aralığı (ISO 8601). */
    validFrom?: string;
    validUntil?: string;
    /** Herhangi iki reklam arasındaki en az süre (sn), tüm kurallar için. Varsayılan 30. */
    minGapSeconds?: number;
    rules: AdTriggerRule[];
}

/**
 * Reklam tetikleyici: kurallar sizin API'nizden (`endpoint` + `params`) ya da doğrudan `config` ile gelir; belirlenen
 * anlarda (saniye, aralık, yüzde, tam ekrana giriş, duraklatma…) Ad Manager out-of-page reklamı istenip player içinde
 * gösterilir — tam ekranda da.
 */
export interface AdTriggersOptions {
    /** JSON (AdTriggersConfig) döndüren adres (GET). */
    endpoint?: string;
    /** Adrese eklenecek sorgu parametreleri. */
    params?: Record<string, string>;
    fetchInit?: RequestInit;
    /** API yerine doğrudan kurallar (ya da endpoint'e ulaşılamazsa kullanılacak varsayılan). */
    config?: AdTriggersConfig;
    /** Kuralları periyodik yeniden çek (sn, en az 10). */
    refreshSeconds?: number;
    /** API isteği zaman aşımı (ms). Varsayılan 5000. */
    timeoutMs?: number;
    /** GPT yükleme + reklam yanıtı için en fazla bekleme (ms) — aşılırsa boş sayılır. Varsayılan 8000. */
    renderTimeoutMs?: number;
    /** Tüm slotlara eklenecek hedefleme (ör. içerik kimliği, kategori). */
    targeting?: Record<string, string | string[]>;
    /** Tüm isteklere eklenecek `cust_params` (sayfa / içerik bilgisi) — kuralın kendi `custParams`'ı aynı anahtarı ezer. */
    custParams?: AdTriggerCustParams;
}

export interface PauseAdOptions {
    /** GAM reklam birimi yolu, ör. '/6355419/Travel/Europe/France/Paris'. */
    adUnitPath: string;
    /** İstenecek display boyutları — yalnızca alana sığanlar istenir. Varsayılan [[300,250],[336,280],[250,250],[200,200]]. */
    sizes?: Array<[number, number]>;
    /** Slot düzeyinde key-value hedefleme. */
    targeting?: Record<string, string | string[]>;
    /** Duraklatmadan kaç ms sonra istek atılsın (seek/kısa duraklatmalarda boşuna istek atmamak için). Varsayılan 300. */
    delayMs?: number;
    /** Aynı reklam bu süre (sn) içinde tekrar duraklatılırsa yeni istek atmadan yeniden gösterilir. Varsayılan 30. */
    refreshIntervalSec?: number;
    /** Video alanı bu genişlikten (px) darsa reklam istenmez. Varsayılan 640. */
    minPlayerWidth?: number;
    /** Reklam paneli video alanının en fazla bu oranını kaplar. Varsayılan 0.5. */
    maxWidthRatio?: number;
    /** Panel başlığı — verilmezse dil dosyasındaki "Sponsorlu". */
    label?: string;
    /** Panelin altındaki "Videoya devam et" butonu. Varsayılan true. */
    showResumeButton?: boolean;
}

/** Outstream: içerik videosu olmadan, metin içinde yalnızca reklam oynatan alan. */
export interface OutstreamOptions {
    /** VAST tag adresi ya da sıralı yedek zinciri (ilki dolmazsa sonraki). */
    adTag: string | string[];
    /** Reklam bu görünürlük oranında başlar, altına inince duraklar. Varsayılan 0.5. */
    threshold?: number;
    /** Kapatma düğmesi kaç saniye sonra görünsün; false → hiç. Varsayılan 5. */
    closeAfter?: number | false;
    /** Alan baştan açık dursun (düzen kayması olmaz); reklam gelmezse kapanır. Varsayılan false. */
    reserve?: boolean;
    /** Alan oranı, ör. '2:1' — video içinde ortalanır. Varsayılan 16:9. */
    aspectRatio?: string | number;
    /** Tam genişlik, sabit yükseklik: sayı → px, metin → CSS ('40vh'). Verilirse `aspectRatio`'dan önce gelir. */
    height?: number | string;
    /** Videonun çevresindeki boşluğun rengi (CSS). Varsayılan player yüzey rengi. */
    background?: string;
    /** GAM key-value hedefleme (cust_params). */
    custParams?: CustParams;
    /** VAST yanıtı için bekleme sınırı (ms). Varsayılan 10000. */
    vastLoadTimeoutMs?: number;
    /** Reklam oynarken alan ekrandan çıkınca köşeye yapışır (duraklamak yerine); alan geri gelince yerine döner. */
    sticky?: boolean | { corner?: 'br' | 'bl' | 'tr' | 'tl'; width?: number };
    /** Reklam bitince bir süre sonra yeni reklam istenir. `max` toplam reklam (varsayılan 3), `afterSec` bekleme (varsayılan 30). */
    refill?: boolean | { max?: number; afterSec?: number };
    /** Header bidding: ilk tag'den önce Prebid auction (outstream sinyalleriyle). `enabled: false` kapatır. */
    prebid?: Omit<PrebidOptions, 'midroll'>;
}

export interface DaiOptions {
    /** GAM DAI canlı yayın asset key'i. */
    assetKey: string;
    apiKey?: string;
    /** Yayın biçimi: 'hls' (varsayılan) ya da 'dash' — asset'in GAM'deki biçimiyle aynı olmalı. */
    format?: 'hls' | 'dash';
    /** Stream isteği başarısız olursa yüklenecek normal (reklamsız) yayın adresi (HLS ya da DASH). */
    fallbackStreamUrl?: string;
    adTagParameters?: Record<string, string>;
}

/** SVTA 2053 Ad Creative Signaling takip olayı: `type` (impression, start, firstQuartile, midpoint, thirdQuartile, complete, pause, resume, mute, unmute, skip, clickTracking, error, podStart, podEnd…), `offset` saniye. */
export interface SsaiTrackingEvent {
    type: string;
    urls: string[];
    offset?: number;
}

/** SVTA 2053 slot: pod içindeki tek reklam. `start` pod başına göre saniye. */
export interface SsaiSlot {
    id?: string;
    type?: string;
    start: number;
    duration: number;
    identifiers?: Array<{ scheme: string; value: string }>;
    tracking?: SsaiTrackingEvent[];
    skipOffset?: number;
    clickThrough?: string;
    $remote?: { tracking?: string; slots?: string };
}

/** SVTA 2053 pod: reklam arası. `start` sinyalin bağlı olduğu ana (DATERANGE START-DATE) göre saniye. */
export interface SsaiPod {
    id?: string;
    start?: number;
    duration: number;
    slots: SsaiSlot[];
    tracking?: SsaiTrackingEvent[];
    $remote?: { tracking?: string; slots?: string };
}

/** Oynayan reklamın bilgisi — `hp:adstart`, `hp:adtracking`, `hp:adclick`, `hp:adskip` olaylarında `ssai`. */
export interface SsaiAdInfo {
    /** 'stitched': segmentleri yayına gömülü; 'interstitial': HLS Interstitials ile ayrı asset; 'scte35': yalnızca SCTE-35 işareti. */
    source: 'stitched' | 'interstitial' | 'scte35';
    /** Reklam arasının kimliği (DATERANGE ID ya da pod id). */
    breakId: string;
    /** Reklamın kimliği (slot id); bilinmiyorsa breakId + sıra. */
    adId: string;
    /** Pod içindeki sıra (1'den) ve toplam reklam sayısı. */
    position: number;
    total: number;
    /** Reklam süresi (saniye); bilinmiyorsa null. */
    duration: number | null;
    /** Reklam kimlikleri (ör. { scheme: 'urn:smpte:ul:…', value: 'AD-ID' }). */
    identifiers: Array<{ scheme: string; value: string }>;
    clickThrough: string | null;
}

/** `hp:adtracking` olayının ayrıntısı. */
export interface SsaiTrackingDetail {
    /** Olay adı (impression, start, firstQuartile, …, podStart, podEnd). */
    event: string;
    /** Gönderilen (makroları doldurulmuş) adresler; gizlilik onayı yoksa ya da `tracking: false` ise boş. */
    urls: string[];
    /** Olay reklama mı reklam arasına mı ait. */
    level: 'slot' | 'pod';
    ad: SsaiAdInfo;
}

/** `ssai.mapSignal`: standart dışı DATERANGE / asset list alanlarından pod üretmek için. */
export interface SsaiSignalSource {
    /** 'daterange': gömülü reklam arası DATERANGE'ı; 'interstitial': interstitial DATERANGE'ı; 'asset-list': X-ASSET-LIST yanıtı. */
    kind: 'daterange' | 'interstitial' | 'asset-list';
    id: string;
    class: string;
    /** DATERANGE öznitelikleri (X-…), ya da asset list için JSON'un kendisi. */
    attributes: Record<string, unknown>;
    /** Asset list içindeki reklamlar (yalnızca 'asset-list'). */
    assets?: Array<Record<string, unknown>>;
    /** Reklam arasının süresi (saniye), biliniyorsa. */
    duration: number | null;
}

/**
 * Sunucu taraflı reklam (SSAI) ve HLS Interstitials: reklam yayından gelir, player reklam arayüzünü, takip
 * piksellerini (SVTA 2053 Ad Creative Signaling), tıklamayı ve atlamayı yönetir. hls.js ile çalışır (MSE gerekir).
 */
export interface SsaiOptions {
    /** HLS Interstitials (`CLASS="com.apple.hls.interstitial"`) reklam olarak gösterilsin — varsayılan true. */
    interstitials?: boolean;
    /** Takip pikselleri gönderilsin (reklam onayı gerekir) — varsayılan true. `false`: yalnızca `hp:adtracking` olayı. */
    tracking?: boolean;
    /** Yalnızca SCTE-35 ile işaretli (CUE-OUT / CUE-IN) gömülü reklam aralarında da reklam arayüzü — varsayılan false. */
    scte35Breaks?: boolean;
    /** `clickThrough` varsa "Daha fazla bilgi" düğmesi — varsayılan true. */
    clickThrough?: boolean;
    /** `skipOffset` / `X-SKIP-CONTROL-OFFSET` varsa "Reklamı geç" düğmesi — varsayılan true. */
    skip?: boolean;
    /** Reklam sırasında ileri sarma engellensin — varsayılan true. */
    lockSeek?: boolean;
    /** Takip adresini göndermeden önce değiştir (kendi makroların); `false` gönderme. */
    beforeBeacon?: (url: string, detail: Omit<SsaiTrackingDetail, 'urls'>) => string | false | void;
    /** Standart dışı işaretleri pod'a çevir (ör. kendi `X-AD-…` öznitelikleriniz). `undefined` dönerse SVTA okunur, `null` yok sayılır. */
    mapSignal?: (source: SsaiSignalSource) => SsaiPod | null | undefined;
}
