// `hp:*` olaylarının detay tipleri ve API dönüş tipleri.
import type { AdTrigger, AdTriggersConfig, Scte35Signal, SponsorshipConfig, SsaiAdInfo, SsaiTrackingDetail } from './ads';
import type { AccessibilityState, AdblockBrowser, AgeGroup, CourseProgress, PrivacyConsent, ShareNetwork, SignLanguageOptions, SkipSegmentType, StickyCorner, WatchPartyMessage } from './features';
import type { HopeAnalyticsEvent, HopeQoeMetrics, HopeSourceFormat } from './media';

export type HopePlayerEventMap = {
    'hp:ready': CustomEvent<void>;
    'hp:play': CustomEvent<void>;
    'hp:pause': CustomEvent<void>;
    'hp:ended': CustomEvent<void>;
    /** Hata ekranı açıldı (oynatılamayan kaynak, kopan yayın…). `code`: MediaError kodu (2 ağ, 3 çözümleme, 4 desteklenmiyor). */
    'hp:error': CustomEvent<{ message: string; code?: number }>;
    'hp:analytics': CustomEvent<{ event: HopeAnalyticsEvent; metrics: HopeQoeMetrics }>;
    /**
     * Kalite değişti: menüden seçildi (MP4 `sources`, HLS / DASH seviyesi) ya da ABR geçti (`auto: true`).
     * HLS / DASH'te ilk seviye de bildirilir. `label`: menüdeki etiket ya da "720p".
     */
    'hp:qualitychange': CustomEvent<{ label: string; auto: boolean; height: number | null; bitrate: number | null }>;
    /**
     * Kaynak grubu değişti: `from` grubu ölümcül hata verdi (ya da tarayıcı oynatamıyor) ve `to` grubuna geçildi.
     * `code`: MediaError kodu (2 ağ, 3 çözümleme, 4 desteklenmiyor); `skipped`: denenmeden atlandı (desteklenmiyor).
     */
    'hp:sourcefallback': CustomEvent<{ from: HopeSourceFormat; to: HopeSourceFormat; code?: number; skipped?: boolean }>;
    /** Dublaj dili değişti (`options.dubbing`). */
    'hp:dubbing': CustomEvent<{ index: number; label?: string; srclang?: string }>;
    'hp:ratechange': CustomEvent<{ rate: number }>;
    /** `linear: false` → overlay (non-linear) reklam: içerik durmaz, reklam içeriğin üstünde gösterilir. */
    'hp:adstart': CustomEvent<{ type: 'preroll' | 'midroll' | 'postroll' | 'outstream'; linear?: boolean; /** Eklenti reklamıysa eklenti adı. */ plugin?: string; /** Yayından gelen reklam (`ssai`). */ ssai?: SsaiAdInfo }>;
    'hp:adend': CustomEvent<{ type: 'preroll' | 'midroll' | 'postroll' | 'outstream'; linear?: boolean; /** Eklenti reklamıysa eklenti adı. */ plugin?: string; /** Yayından gelen reklam (`ssai`). */ ssai?: SsaiAdInfo }>;
    /**
     * Reklam gösterilemedi. `code`: IMA hata kodu (ör. 1009 boş VAST, 301 zaman aşımı), `vastCode`: VAST hata numarası,
     * `errorType`: 'adLoadError' | 'adPlayError', `breakType`: hangi ara. Zaman aşımında `message` = 'preroll-timeout'.
     */
    'hp:aderror': CustomEvent<{
        message: string;
        code?: number;
        vastCode?: number;
        errorType?: string;
        breakType?: 'preroll' | 'midroll' | 'postroll';
    }>;
    'hp:itemchange': CustomEvent<{ index: number; source: 'playlist' | 'story' }>;
    'hp:sticky': CustomEvent<{ sticky: boolean; corner?: StickyCorner }>;
    /**
     * TV yayın durumu değişti. `state`: available (cihaz var), unavailable, connecting, connected, disconnected.
     * `via`: chromecast | airplay | remote. `device`: cihaz adı (Cast).
     */
    'hp:cast': CustomEvent<{ state: 'available' | 'unavailable' | 'connecting' | 'connected' | 'disconnected'; via: 'chromecast' | 'airplay' | 'remote'; device?: string }>;
    /** Reklam tetikleyici kuralları yüklendi (null = kapalı). */
    'hp:adtriggers': CustomEvent<{ config: AdTriggersConfig | null }>;
    /** Tetikleyici reklamı doldu ve gösterildi. */
    /** `custParams`: isteğe giden tüm key-value'lar (sayfa + kural + hp_*). */
    'hp:adtriggershow': CustomEvent<{ rule?: string; trigger: AdTrigger['type']; adUnitPath: string; fullscreen: boolean; custParams: Record<string, string | string[]> }>;
    /** Reklam boş döndü, hata verdi ya da zaman aşımına uğradı. */
    'hp:adtriggerempty': CustomEvent<{ rule?: string; trigger: AdTrigger['type']; adUnitPath: string }>;
    /**
     * Reklam kapandı — `reason`: user (X ya da `closeAdTrigger()`), timeout (duration), mode (tam ekran durumu değişti),
     * ad (video reklamı başladı), content (içerik değişti), replaced ('none' reklamı yeni tetiklemeyle değişti).
     */
    'hp:adtriggerclose': CustomEvent<{ rule?: string; reason: 'user' | 'timeout' | 'mode' | 'ad' | 'content' | 'replaced' }>;
    /**
     * Yönlendirme ekranı / kartı. `shown`: göründü (`mode`), `cancel`: kullanıcı iptal etti, `redirect`: yönlendirilecek
     * (`reason`: auto | click | suggestion — öneri kartı, `index` ile). `redirect` olayı iptal edilebilir — `preventDefault()`
     * ile sayfa değişmez, yönlendirmeyi kendiniz yaparsınız (ör. SPA router, playlist). `replay`: "Tekrar izle".
     */
    'hp:redirect': CustomEvent<{
        state: 'shown' | 'cancel' | 'redirect' | 'replay';
        url: string;
        mode: 'screen' | 'card' | 'endScreen';
        reason?: 'auto' | 'click' | 'suggestion';
        index?: number;
    }>;
    /** Paylaşım: `open`, `copy`, `native` (cihazın paylaşım menüsü) ya da bir ağ — iptal edilebilir (`preventDefault()`). */
    'hp:share': CustomEvent<{ action: 'open' | 'copy' | 'native' | ShareNetwork; url: string; time: number | null }>;
    /** İnceleme paneli: `open`, `close`, `sent` (`id`, `count`), `error` (`message`, `status`). */
    'hp:review': CustomEvent<{ state: 'open' | 'close' | 'sent' | 'error'; time: number; id?: string; count?: number; message?: string; status?: number }>;
    /** Bağlantı: `lost` (`reason`), `retry` (`attempt`, `delay`), `offline`, `restored` (`downtime` ms), `failed`. */
    'hp:reconnect': CustomEvent<{ state: 'lost' | 'retry' | 'offline' | 'restored' | 'failed'; attempt: number; reason?: 'error' | 'offline' | 'stall'; delay?: number; downtime?: number }>;
    /** Sesli betimleme açıldı / kapandı (`source`: yayının izi ya da ayrı dosya). */
    'hp:audiodescription': CustomEvent<{ enabled: boolean; source: 'stream' | 'file' | null }>;
    /** Çoklu kamera: kamera değişti (`switch`, `from`) ya da görünüm değişti (`layout`). */
    'hp:multiview': CustomEvent<{ state: 'switch' | 'layout'; id: string; from?: string; layout: 'focus' | 'grid' }>;
    /** Picture-in-Picture'a girildi / çıkıldı — `mode`: 'document' (Document PiP) ya da 'native'. */
    'hp:pip': CustomEvent<{ state: 'enter' | 'exit'; mode: 'document' | 'native' }>;
    /**
     * Etkileşimli öğe: `shown`, `answer` (`choice`, quiz'de `correct`), `click` (kart, `url` — iptal edilebilir:
     * `preventDefault()` → sayfa açılmaz), `dismiss` (X ya da süre doldu: `reason`).
     */
    'hp:interactive': CustomEvent<{
        state: 'shown' | 'answer' | 'click' | 'dismiss';
        id: string;
        type: 'poll' | 'quiz' | 'product' | 'link';
        choice?: number;
        choiceId?: string;
        correct?: boolean;
        url?: string;
        reason?: 'user' | 'timeout' | 'seek';
    }>;
    /** Transkript paneli açıldı / kapandı ya da bir satıra tıklanıp o ana gidildi (`seek`, `time`). */
    'hp:transcript': CustomEvent<{ state: 'open' | 'close' | 'seek'; time?: number }>;
    /**
     * Outstream alanı: `fill` (reklam geldi), `nofill` (gelmedi / onay yok; `reason`), `start`, `pause` / `resume`
     * (görünürlük), `complete` (bitti) ya da `close` (kullanıcı kapattı). Son ikisinde alan kapanır.
     */
    'hp:outstream': CustomEvent<{ state: 'fill' | 'nofill' | 'start' | 'pause' | 'resume' | 'complete' | 'close' | 'refill'; reason?: string }>;
    'hp:pausead': CustomEvent<{ state: 'shown' | 'hidden' | 'empty'; size?: [number, number]; reason?: 'closed' | 'resumed' }>;
    /**
     * `skipSegments` butonu: `shown` (bölüm başladı, buton göründü) ve `skip` (`reason`: click | auto). `skip` iptal
     * edilebilir — `preventDefault()` ile atlanmaz (ör. jenerikte sıradaki bölüme kendiniz geçin).
     */
    /** `history`: kayıtlı konumdan devam edildi (`resumed`) ya da izleyici "Baştan başla"ya bastı (`restart`). */
    'hp:history': CustomEvent<{ state: 'resumed' | 'restart'; time: number; id: string | null }>;
    /** İzleyici bir erişilebilirlik ayarını değiştirdi (`changed`: hangi alan) — tüm güncel durumla. */
    'hp:accessibility': CustomEvent<AccessibilityState & { changed: keyof AccessibilityState }>;
    'hp:skip': CustomEvent<{ state: 'shown' | 'skip'; type: SkipSegmentType; start: number; end: number; reason?: 'click' | 'auto' }>;
    /**
     * Ödeme duvarı: `shown` (önizleme bitti), `click` (`action`: subscribe | login — iptal edilebilir: `preventDefault()`
     * → adres açılmaz, kendi giriş pencerenizi açın), `unlock` (`unlockPaywall()` ya da `unlocked: true`).
     */
    /**
     * Yaş doğrulama: `shown` (ekran açıldı), `passed`, `denied`. `source`: `input` (izleyici girdi), `remembered`
     * (önceki sonuç), `check` (`checkAge`). Doğum tarihi olayda yoktur; `age` / `ageGroup` yalnızca `input`'ta gelir.
     */
    'hp:agegate': CustomEvent<{ state: 'shown' | 'passed' | 'denied'; source?: 'input' | 'remembered' | 'check'; minAge: number; age?: number; ageGroup?: AgeGroup }>;
    /**
     * Reklam engelleyici: `clear` (yok), `detected` (ekran açıldı), `resolved` (kapatıldı, yenilemeden geçti),
     * `reload` (izleyici "Sayfayı yenile"ye bastı), `dismissed` ("Yine de devam et"), `skipped` (`skip` ya da önceki geçiş).
     */
    'hp:adblock': CustomEvent<{ state: 'clear' | 'detected' | 'resolved' | 'reload' | 'dismissed' | 'skipped'; method?: 'element' | 'network'; browser: AdblockBrowser }>;
    'hp:paywall': CustomEvent<{ state: 'shown' | 'click' | 'unlock'; action?: 'subscribe' | 'login'; time: number }>;
    /** Klip: `open` (seçici açıldı), `copy` / `share` (iptal edilebilir), `play` (sayfa ?clip= ile açıldı), `exit`. */
    'hp:clip': CustomEvent<{ state: 'open' | 'copy' | 'share' | 'play' | 'exit'; start: number; end: number; url: string; network?: ShareNetwork | 'native' }>;
    /** Birlikte izle: `send` (kanalınıza gönderin), `receive` (uzaktan mesaj uygulandı), `drift` (hizalandı, `diff` sn). */
    'hp:watchparty': CustomEvent<{ state: 'send' | 'receive' | 'drift'; message: WatchPartyMessage; diff?: number }>;
    /** Tepki ya da yorum: `local` = bu izleyici gönderdi (sunucunuza iletin); yerel yorum iptal edilebilir. */
    'hp:reaction': CustomEvent<{ type: 'reaction' | 'comment'; emoji?: string; text?: string; author?: string; time: number; local: boolean }>;
    /**
     * Eğitim modu: `progress` (`milestone` yüzdesi geçildi), `complete`, `blocked` (izlenmemiş yere sarma engellendi,
     * `time` hedef), `note` (not eklendi / silindi). Her olayda güncel ilerleme.
     */
    'hp:course': CustomEvent<{ state: 'progress' | 'complete' | 'blocked' | 'note'; milestone?: number; time?: number; progress: CourseProgress }>;
    /** Podcast: uyku zamanlayıcısı kuruldu / bitti, sessizlik atlama açıldı / kapandı (`saved`: kazanılan sn). */
    'hp:podcast': CustomEvent<{ state: 'sleep' | 'sleepend' | 'silence'; minutes?: number | 'end'; enabled?: boolean; saved?: number }>;
    /** Gizlilik onayı değişti (`source`: onetrust | cookiebot | tcf | getConsent | api | options | default). */
    'hp:privacy': CustomEvent<{ consent: Required<PrivacyConsent>; source: string }>;
    /** İşaret dili videosu açıldı / kapandı ya da başka köşeye taşındı. */
    'hp:signlanguage': CustomEvent<{ state: 'on' | 'off' | 'move'; position?: SignLanguageOptions['position'] }>;
    /** Oynarken en sık 250 ms'de bir (reklamda gelmez). `buffered`: konumu kapsayan buffer'ın sonu (sn). */
    'hp:timeupdate': CustomEvent<{ currentTime: number; duration: number; buffered: number }>;
    /** Ses ya da sessiz durumu değişti (izleyici, klavye ya da API). */
    'hp:volumechange': CustomEvent<{ volume: number; muted: boolean }>;
    /** Sarma başladı (`from` → `to`); kaynak / kalite değişiminde konumun geri yüklenmesi sayılmaz. */
    'hp:seeking': CustomEvent<{ from: number; to: number }>;
    /** Sarma bitti, yeni konumda oynatmaya hazır. */
    'hp:seeked': CustomEvent<{ from: number; to: number }>;
    /** Takılma: veri bekleniyor (`true`) ya da oynatma sürdü (`false`). */
    'hp:buffering': CustomEvent<{ buffering: boolean }>;
    /** Kaynağın süresi ve çözünürlüğü belli oldu (her kaynak yüklemesinde). `live`: canlı yayın. */
    'hp:loadedmetadata': CustomEvent<{ duration: number; width: number; height: number; live: boolean }>;
    /** Yeni bir içerik kaynağı yüklenmeye başladı (ilk yükleme, kalite, yedek biçim, dublaj, playlist…). */
    'hp:sourcechange': CustomEvent<{ src: string; format: 'hls' | 'dash' | 'native' }>;
    /** Altyazı açıldı / kapandı ya da dili değişti (`label: null` = kapalı). */
    'hp:subtitlechange': CustomEvent<{ label: string | null; srclang?: string }>;
    /** Tam ekrana girildi / çıkıldı. `mode`: native (Fullscreen API), browser (`fullscreenMode: 'browser'`), ios (iPhone video tam ekranı). */
    'hp:fullscreen': CustomEvent<{ state: 'enter' | 'exit'; mode: 'native' | 'browser' | 'ios' }>;
    /** Kontrol çubuğu göründü / gizlendi. */
    'hp:controls': CustomEvent<{ visible: boolean }>;
    /** O anki bölüm (`segments`) değişti; `index: -1` = bölüm dışı. */
    'hp:chapterchange': CustomEvent<{ index: number; title?: string; start?: number; end?: number }>;
    /** Canlı yayında canlı uca gelindi ya da geride kalındı (`behind`: saniye). */
    'hp:live': CustomEvent<{ atLiveEdge: boolean; behind: number }>;
    /** Reklama tıklandı (IMA ya da `ssai` "Daha fazla bilgi"). */
    'hp:adclick': CustomEvent<{ type: 'preroll' | 'midroll' | 'postroll'; ssai?: SsaiAdInfo }>;
    /** Reklam atlandı (IMA ya da `ssai`). */
    'hp:adskip': CustomEvent<{ type: 'preroll' | 'midroll' | 'postroll'; ssai?: SsaiAdInfo }>;
    /** Reklamın çeyreği geçildi (25 / 50 / 75). */
    'hp:adprogress': CustomEvent<{ type: 'preroll' | 'midroll' | 'postroll'; quartile: 25 | 50 | 75; ssai?: SsaiAdInfo }>;
    /** `ssai`: bir takip olayı gerçekleşti (piksel gönderilmese de). Kendi ölçümünüze iletmek için. */
    'hp:adtracking': CustomEvent<SsaiTrackingDetail>;
    /** İzleyici ortam ışığını menüden açtı / kapattı. */
    'hp:ambient': CustomEvent<{ on: boolean }>;
    /** Sabit ses açıldı / kapandı. */
    'hp:stablevolume': CustomEvent<{ on: boolean }>;
    /** Anlık kare indirildi. */
    'hp:snapshot': CustomEvent<{ name: string; width: number; height: number; time: number }>;
    /** Dokunma kilidi açıldı / kapandı. */
    'hp:touchlock': CustomEvent<{ locked: boolean }>;
    /** Kilitli kalite seçildi, "reklam izleyerek aç" penceresi açıldı. */
    'hp:rewardedprompt': CustomEvent<{ quality: string }>;
    /** Ödül verildi, kalite açıldı (`noAd`: reklam gelmedi, reklamsız açıldı). */
    'hp:rewardedgranted': CustomEvent<{ quality: string; noAd: boolean }>;
    /** Ödüllü reklam doldurulamadı (`granted`: yine de açıldı mı). */
    'hp:rewardednofill': CustomEvent<{ granted: boolean }>;
    /** Ödül alınmadan kapandı: vazgeçildi (`declined`) ya da reklam yarıda bırakıldı (`cancelled`). */
    'hp:rewardedclosed': CustomEvent<{ granted: false; cancelled?: boolean; declined?: boolean }>;
    /** Sponsor kampanyası yüklendi / yenilendi (`null`: yok). */
    'hp:sponsorship': CustomEvent<{ config: SponsorshipConfig | null }>;
    /** Sponsor logosu görüntülendi. */
    'hp:sponsorimpression': CustomEvent<{ id: string; sponsor: string }>;
    /** Sponsor logosuna tıklandı. */
    'hp:sponsorclick': CustomEvent<{ id: string; sponsor: string }>;
    /** "Bu yayın … sunar" girişi gösterildi (`count`: kaçıncı kez). */
    'hp:sponsorintro': CustomEvent<{ id: string; sponsor: string; count: number }>;
    /** Yayından bir SCTE-35 sinyali okundu (`scte35`) — reklam arasıyla ilgisiz olanlar dahil (`action: 'info'`). */
    'hp:scte35': CustomEvent<Scte35Signal>;
    /** Reklam arası başladı. `remaining`: kalan süre (aranın ortasında katılınca kısalır); bilinmiyorsa null. */
    'hp:adbreakstart': CustomEvent<{ id: string | null; duration: number | null; remaining: number | null; signal: Scte35Signal }>;
    /** Reklam arası bitti: bitiş sinyali (`signal`), süre doldu (`duration`), iptal (`cancel`) ya da kaynak değişti (`source`). */
    'hp:adbreakend': CustomEvent<{ id: string | null; reason: 'signal' | 'duration' | 'cancel' | 'source' }>;
};

/** `getQualities()` satırı. */
export interface HopeQualityInfo {
    label: string;
    active: boolean;
    locked: boolean;
    /** "Otomatik" (ABR) satırı. */
    auto: boolean;
}

/** `getSubtitles()` satırı. */
export interface HopeSubtitleInfo {
    label: string;
    srclang?: string;
    active: boolean;
}
