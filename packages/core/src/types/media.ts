// Kaynak, altyazı, tema ve akış (HLS / DASH / DRM / analitik / CMCD) seçenekleri.
import type { MediaPlayerSettingClass } from 'dashjs';
import type { HlsConfig } from 'hls.js';

/** Hazır tema preset'leri — bkz. theme/tailwind.css ve docs/THEMING.md. */
export type HopeThemePreset =
    | 'glass-light'
    | 'glass-dark'
    | 'neo-dark'
    | 'mono';

/** Kaynak biçimi: `hls` (.m3u8), `dash` (.mpd), `mp4` ya da dosya uzantısı (`webm`, `mov`, `mp3`…) — bkz. `sourcePriority`. */
export type HopeSourceFormat = 'hls' | 'dash' | 'mp4' | 'webm' | 'youtube' | (string & {});

export interface HopeSourceOption {
    src: string;
    type?: string;
    /** Kalite menüsünde gösterilecek etiket, ör. "1080p", "Oto". */
    label: string;
    /** Varsayılan seçili kalite. Birden fazlası true ise ilki kullanılır. */
    selected?: boolean;
    /** Görüntü yüksekliği (px). Verilmezse etiketten okunur ("1080p" → 1080) — kalite kilidi (rewardedUnlock) bunu kullanır. */
    height?: number;
}

export interface HopeSubtitleOption {
    src: string;
    label: string;
    srclang: string;
    default?: boolean;
}

/** [upTo, delayMs] ya da { upTo, delay }. */
export type RetryDelayEntry = [number, number] | { upTo: number; delay: number };

/** `options.hls` — HLS (.m3u8) oynatma ayarları. */
export interface HopeHlsOptions {
    /**
     * `'auto'` (varsayılan): MSE / ManagedMediaSource varsa her yerde hls.js — Safari ve iOS 17.1+ dahil (kalite / ses
     * menüsü, AirPlay yedek kaynakla çalışır). Tarayıcının kendi HLS oynatıcısı yalnızca MSE yoksa (eski iOS) ya da
     * Safari'de DRM (FairPlay) verildiyse.
     * `'hls.js'`: MSE varsa her zaman hls.js (DRM'li Safari'de de).
     * `'native'`: tarayıcı destekliyorsa her zaman kendi HLS oynatıcısı.
     */
    engine?: 'auto' | 'hls.js' | 'native';
    /**
     * Hangi hls.js paketi indirilsin (yalnızca hls.js ile oynarken). `'full'` (varsayılan): tümü.
     * `'light'`: hls.js'in hafif paketi (~%40 küçük) — kalite menüsü, ABR, canlı / DVR, SCTE-35 ve
     * EXT-X-PROGRAM-DATE-TIME çalışır; yayının kendi altyazıları (WebVTT / IMSC1 / CEA-608), alternatif ses izleri
     * (EXT-X-MEDIA AUDIO), DRM (EME), CMCD ve interstitials yoktur. `options.subtitles` ile verilen altyazılar etkilenmez.
     */
    build?: 'full' | 'light';
    /** hls.js ayarları — olduğu gibi `new Hls(config)`'e geçer (buffer, ABR, düşük gecikme, ağ...). Yalnızca hls.js ile oynarken etkili. */
    config?: Partial<HlsConfig>;
    /** Manifest/segment isteklerinde cookie ve kimlik bilgisi gönder (CORS `credentials: include`). */
    withCredentials?: boolean;
}

/** DASH (.mpd) oynatma ayarları — dash.js yalnızca DASH kaynağı gelince indirilir. */
export interface HopeDashOptions {
    /** dash.js ayarları — olduğu gibi `player.updateSettings()`'e geçer (buffer, ABR, düşük gecikme...). */
    settings?: MediaPlayerSettingClass;
    /** Manifest / segment isteklerinde cookie ve kimlik bilgisi gönder. */
    withCredentials?: boolean;
}

/** Bir DRM sisteminin lisans sunucusu. */
export interface HopeDrmLicense {
    licenseUrl: string;
    /** Lisans isteğine eklenecek başlıklar (ör. yetki token'ı). */
    headers?: Record<string, string>;
    /** Lisans isteğinde cookie gönder. */
    withCredentials?: boolean;
}

export interface HopeFairPlayOptions extends HopeDrmLicense {
    /** FairPlay sertifikası (ikili `.cer`) adresi. */
    certificateUrl: string;
    /** SPC'den istek gövdesi üretir (sunucu base64 / JSON istiyorsa). Varsayılan: ham ikili SPC. */
    prepareLicenseRequest?(spc: Uint8Array, initData: Uint8Array): BodyInit | Promise<BodyInit>;
    /** Sunucu yanıtından CKC'yi çıkarır. Varsayılan: yanıtın kendisi. */
    parseLicenseResponse?(response: ArrayBuffer): BufferSource | Promise<BufferSource>;
}

/**
 * Şifreli içerik (EME). Yalnızca verilen sistemler denenir; tarayıcı desteklediği ilkini kullanır:
 * Chrome / Firefox / Android → Widevine, Edge → Widevine / PlayReady, Safari → FairPlay. ClearKey test içindir.
 */
export interface HopeDrmOptions {
    widevine?: HopeDrmLicense & { /** Ör. `'SW_SECURE_CRYPTO'`, `'HW_SECURE_ALL'`. */ robustness?: string };
    playready?: HopeDrmLicense;
    fairplay?: HopeFairPlayOptions;
    clearkey?: HopeDrmLicense;
}

export type HopeAnalyticsEventType =
    | 'session_start'
    | 'start'
    | 'pause'
    | 'resume'
    | 'seek'
    | 'rebuffer'
    | 'quality'
    | 'progress'
    | 'ended'
    | 'error'
    | 'ad_start'
    | 'ad_end'
    | 'volume'
    | 'fullscreen'
    | 'pip'
    | 'heartbeat'
    | 'session_end';

/** Oturumun deneyim (QoE) ölçümleri — `player.qoe` ve her gönderimde. */
export interface HopeQoeMetrics {
    /** Oynatma isteğinden ilk kareye (ms, reklam hariç); başlamadıysa null. */
    startupMs: number | null;
    /** İzlenen içerik süresi (sn) — sarılan kısımlar sayılmaz. */
    watchedSeconds: number;
    rebufferCount: number;
    rebufferMs: number;
    /** Takılma süresi / (izleme + takılma). */
    rebufferRatio: number;
    seekCount: number;
    qualitySwitches: number;
    /** İzleme süresine göre ağırlıklı ortalama video bit hızı (bps); bilinmiyorsa null. */
    avgBitrate: number | null;
    /** O anki video yüksekliği ve bit hızı. */
    height: number | null;
    bitrate: number | null;
    /** Ulaşılan en ileri konum (%, canlıda 0). */
    maxProgress: number;
    errors: number;
    adCount: number;
    adMs: number;
    droppedFrames: number;
}

export interface HopeAnalyticsEvent {
    type: HopeAnalyticsEventType;
    /** Oturum başından beri (ms). */
    at: number;
    /** Video konumu (sn). */
    position: number;
    data?: Record<string, string | number | boolean | null>;
}

/** Uç noktaya gönderilen paket. */
export interface HopeAnalyticsPayload {
    v: 1;
    sessionId: string;
    videoId: string;
    src: string | null;
    /** `interval` | `end` | `pagehide` | `source` | `destroy`. */
    reason: string;
    sentAt: number;
    events: HopeAnalyticsEvent[];
    metrics: HopeQoeMetrics;
    custom?: Record<string, string | number | boolean>;
    engine: string;
    live: boolean;
    duration: number | null;
}

export interface HopeAnalyticsOptions {
    /** Paketlerin POST edileceği adres (JSON). Verilmezse yalnızca olaylar / `onEvent` / GA4. */
    endpoint?: string;
    /** Toplu gönderim aralığı (ms). Varsayılan 15000. */
    intervalMs?: number;
    /** Video kimliği. Varsayılan `options.id`, yoksa kaynak adresi. */
    videoId?: string;
    /** Her pakete eklenen alanlar (ör. kullanıcı segmenti, sayfa türü). */
    custom?: Record<string, string | number | boolean>;
    /** Verilirse `sendBeacon` yerine `fetch` (keepalive) kullanılır. */
    headers?: Record<string, string>;
    /**
     * GA4 video olayları (`video_start`, `video_progress`, `video_complete`). `true`: `gtag` varsa onunla, yoksa
     * `dataLayer.push({ event, … })` (Google Tag Manager). `'gtag'` / `'dataLayer'` yolu zorlar.
     */
    ga4?: boolean | 'gtag' | 'dataLayer';
    /** Her olayda. */
    onEvent?(event: HopeAnalyticsEvent, metrics: HopeQoeMetrics): void;
    /** Gönderim öncesi paketi değiştirir; `false` dönerse gönderilmez. */
    beforeSend?(payload: HopeAnalyticsPayload): HopeAnalyticsPayload | false;
}

/** CMCD (CTA-5004): segment isteklerine oturum / buffer / bit hızı bilgisi — CDN loglarında QoE. */
export interface HopeCmcdOptions {
    /** İçerik kimliği (`cid`). Varsayılan `options.id`. */
    contentId?: string;
    /** `'query'` (varsayılan, `?CMCD=…`) ya da `'header'` (CMCD-* başlıkları; CDN'de CORS izni gerekir). */
    mode?: 'query' | 'header';
}

/** Kalite sınırları — veri tasarrufu ve gereksiz yüksek çözünürlüğü önlemek için. */
export interface QualityLimitOptions {
    /** Bu yükseklikten büyük kaliteler kullanılmaz ve menüde görünmez (ör. `1080`). HLS, DASH ve MP4 kaliteleri. */
    max?: number;
    /** Tarayıcıda "Veri tasarrufu" açıksa ya da bağlantı yavaşsa (2G / 3G) otomatik kalite bu yükseklikte durur; menüden yine yükseği seçilebilir. `true` = 480. */
    dataSaver?: boolean | number;
    /** Player'ın ekrandaki boyutundan (× piksel yoğunluğu) büyük kalite indirilmez. HLS ve DASH (ABR). */
    fitPlayer?: boolean;
}
