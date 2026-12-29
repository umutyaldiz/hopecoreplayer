import type { AdblockBrowser } from '../types/features';

/** Player chrome'unun kullandığı tüm sabit metinler. */
export interface HopeLocaleStrings {
    play: string;
    pause: string;
    mute: string;
    unmute: string;
    volume: string;
    seekBar: string;
    /** BCP 47 dil kodu — süre / sayı biçimleme (Intl) ve dir için. */
    lang: string;
    /** Player kapsayıcısının erişilebilir adı. */
    videoPlayer: string;
    audioPlayer: string;
    /** Seek bar'ın sesli okunuşu: "1 dakika 5 saniye / 10 dakika". */
    seekValueText: (current: string, duration: string) => string;
    /** Ekran okuyucu duyuruları. */
    srPlaying: string;
    srPaused: string;
    srMuted: string;
    srUnmuted: string;
    srVolume: (percent: number) => string;
    srSpeed: (rate: string) => string;
    srCaptionsOn: (label: string) => string;
    srCaptionsOff: string;
    srFullscreenOn: string;
    srFullscreenOff: string;
    srPipOn: string;
    srPipOff: string;
    srQuality: (label: string) => string;
    srSeeked: (time: string) => string;
    settings: string;
    pip: string;
    /** Kompakt düzende gizlenen kontrolleri açan buton. */
    moreControls: string;
    skipBack: (seconds: number) => string;
    skipForward: (seconds: number) => string;
    /** Sarma bildirimindeki saniye kısaltması ("+15 sn"). */
    secondsShort: string;
    /** Ayarlar menüsünde yayının alternatif ses izleri (HLS). */
    audioTrack: string;
    statsTitle: string;
    statsClose: string;
    statsEngine: string;
    statsResolution: string;
    statsQuality: string;
    statsCodecs: string;
    statsBandwidth: string;
    statsBuffer: string;
    statsDropped: string;
    statsLatency: string;
    statsSpeedVolume: string;
    statsSource: string;
    statsVersion: string;
    /** Sağ tık menüsü + hata ayıklama penceresi (options.debug). */
    debugTitle: string;
    debugClose: string;
    debugCopy: string;
    debugCopied: string;
    debugClear: string;
    debugEmpty: string;
    debugFatal: string;
    debugSourceMedia: string;
    debugSourceStream: string;
    debugSourceAds: string;
    debugSourceSubtitles: string;
    debugSourcePlayer: string;
    /** Reklam sırasında toolbar'daki gösterge ("Reklam 2/3 · 0:12"). */
    adLabel: string;
    adReturnFullscreen: string;
    adReturnPip: string;
    /** ads.notices: reklam durum bildirimleri. */
    adNoticeLoading: string;
    adNoticeEmpty: (preroll: boolean) => string;
    adNoticeCountdown: (seconds: number) => string;
    /** ssai: yayına gömülü / interstitial reklamın düğmeleri. */
    ssaiLearnMore: string;
    ssaiSkip: string;
    ssaiSkipIn: (seconds: number) => string;
    audioVinyl: string;
    captionSettings: string;
    rewardedButton: string;
    rewardedTitle: string;
    rewardedBody: string;
    rewardedWatch: string;
    rewardedDecline: string;
    rewardedLoading: string;
    rewardedNoFill: string;
    rewardedOk: string;
    rewardedUnlocked: string;
    rewardedUnlockedNoAd: string;
    rewardedForVideo: string;
    rewardedForSession: string;
    rewardedForMinutes: string;
    sponsorPresents: string;
    fullscreenEnter: string;
    fullscreenExit: string;
    playbackSpeed: string;
    normal: string;
    quality: string;
    captions: string;
    captionsOff: string;
    /** CC butonu (altyazı kapalıyken / açıkken). */
    captionsTurnOn: string;
    captionsTurnOff: string;
    captionSize: string;
    captionSizeSmall: string;
    captionSizeNormal: string;
    captionSizeLarge: string;
    captionResetPosition: string;
    captionBgColor: string;
    captionTextColor: string;
    /** Sürüklenebilir altyazı balonunun aria-label'ı — YouTube tarzı, tutup yukarı/aşağı taşıma. */
    captionDragHandle: string;
    autoQuality: string;
    loop: string;
    close: string;
    retry: string;
    errorAborted: string;
    errorNetwork: string;
    errorDecode: string;
    errorSrcNotSupported: string;
    /** Lisans alınamadı / şifreli içerik bu cihazda oynatılamıyor (kod 5). */
    errorDrm: string;
    errorGeneric: string;
    /** Hata ekranındaki kod satırının öneki (ör. "Hata kodu 4"). */
    errorCode: string;
    countdownRemaining: string;
    geoDefaultWarning: string;
    geoUnknownCountry: string;
    redirectCancel: string;
    redirectPlayNow: string;
    redirectCountdown: (seconds: number) => string;
    redirectNowPlaying: string;
    /** Kart / ekran üst etiketi. */
    redirectUpNext: string;
    redirectCancelCard: string;
    /** Öneri ızgarası başlığı, "Tekrar izle" ve kapatma. */
    redirectSuggestions: string;
    redirectReplay: string;
    redirectCloseSuggestions: string;
    /** Transkript paneli. */
    transcript: string;
    transcriptSearch: string;
    transcriptClose: string;
    transcriptTrack: string;
    transcriptEmpty: string;
    transcriptNoResults: string;
    transcriptWaiting: string;
    /** Paylaşım. */
    share: string;
    shareCopy: string;
    shareCopied: string;
    shareStartAt: (time: string) => string;
    shareMore: string;
    shareClose: string;
    shareLink: string;
    shareEmail: string;
    /** Isı haritası tepe noktası. */
    heatmapPeak: string;
    /** Yaş doğrulama. */
    ageGateTitle: (age: number) => string;
    ageGateText: string;
    ageGateDay: string;
    ageGateMonth: string;
    ageGateYear: string;
    /** Alanların yer tutucusu, `/` ile: "GG/AA/YYYY". */
    ageGateFormat: string;
    ageGateSubmit: string;
    ageGateInvalid: string;
    ageGateDeniedTitle: string;
    ageGateDenied: (age: number) => string;
    ageGateRetry: string;
    ageGatePassed: string;
    /** Reklam engelleyici ekranı. */
    adblockTitle: string;
    adblockText: string;
    /** Tarayıcıya göre "nasıl kapatılır" adımları. */
    adblockSteps: (browser: AdblockBrowser) => string[];
    adblockReload: string;
    adblockRecheck: string;
    adblockChecking: string;
    adblockStill: string;
    adblockContinue: string;
    adblockThanks: string;
    /** Ödeme duvarı. */
    paywallTitle: string;
    paywallText: string;
    paywallSubscribe: string;
    paywallLogin: string;
    paywallPreview: (time: string) => string;
    /** Klip. */
    clip: string;
    clipTitle: string;
    clipStart: string;
    clipEnd: string;
    clipLength: (time: string) => string;
    clipPreview: string;
    clipCopy: string;
    clipCopied: string;
    clipClose: string;
    clipMore: string;
    clipBadge: (time: string) => string;
    clipWatchAll: string;
    /** Birlikte izle bildirimleri. */
    partyPlayed: (name: string) => string;
    partyPaused: (name: string) => string;
    partySeeked: (name: string, time: string) => string;
    partySomeone: string;
    /** Tepkiler ve yorumlar. */
    reactions: string;
    reactionsComment: string;
    reactionsSend: string;
    reactionsShowComments: string;
    reactionsOn: string;
    reactionsOff: string;
    /** Eğitim modu. */
    courseNotes: string;
    courseAddNote: string;
    courseNotePlaceholder: string;
    courseNoNotes: string;
    courseDeleteNote: string;
    courseBlocked: string;
    courseCompleted: string;
    courseProgress: (percent: number) => string;
    /** Podcast araçları. */
    sleepTimer: string;
    sleepOff: string;
    sleepMinutes: (minutes: number) => string;
    sleepEndOfEpisode: string;
    sleepStopped: string;
    skipSilence: string;
    skipSilenceOn: string;
    skipSilenceOff: string;
    skipSilenceUnavailable: string;
    /** İşaret dili. */
    signLanguage: string;
    signLanguageOn: string;
    signLanguageOff: string;
    /** Ortam ışığı (ayarlar menüsü). */
    ambient: string;
    /** Hız paneli −/+ butonları. */
    speedDown: string;
    speedUp: string;
    /** Sabit ses (ayarlar menüsü). */
    stableVolume: string;
    /** Anlık görüntü. */
    snapshot: string;
    snapshotName: string;
    snapshotSave: string;
    snapshotCancel: string;
    snapshotFailed: string;
    /** İnceleme modu. */
    review: string;
    reviewTitle: string;
    reviewMoment: (time: string) => string;
    reviewPlaceholder: string;
    reviewCategory: string;
    reviewCatGeneral: string;
    reviewCatIssue: string;
    reviewCatIdea: string;
    reviewCatQuestion: string;
    reviewRating: string;
    reviewStars: (n: number) => string;
    reviewPin: string;
    reviewPinHint: string;
    reviewPinRemove: string;
    reviewPinShot: string;
    reviewMomentPick: string;
    reviewFrameBack: string;
    reviewFrameNext: string;
    reviewSecBack: string;
    reviewSecNext: string;
    reviewSnapshot: string;
    reviewAnonymous: string;
    reviewAs: (name: string) => string;
    reviewAnon: string;
    reviewDetails: string;
    reviewInfoVideo: string;
    reviewInfoPlayback: string;
    reviewInfoDevice: string;
    reviewInfoPage: string;
    reviewInfoFrame: string;
    reviewInfoPin: string;
    reviewSecure: (host: string, encrypted: boolean) => string;
    reviewSend: string;
    reviewSending: string;
    reviewSent: string;
    reviewSentText: string;
    reviewFailed: string;
    reviewRetry: string;
    reviewTooShort: (n: number) => string;
    reviewCount: (n: number) => string;
    reviewHistory: string;
    reviewEmpty: string;
    reviewNew: string;
    reviewBack: string;
    reviewClose: string;
    reviewShortcut: string;
    /** Bağlantı koptu ekranı. */
    reconnectTitle: string;
    reconnectLiveTitle: string;
    reconnectOffline: string;
    reconnectOfflineText: string;
    reconnectOfflineLive: string;
    reconnectTrying: string;
    reconnectTryingLive: string;
    reconnectWait: (seconds: number) => string;
    reconnectWaitLive: (seconds: number) => string;
    reconnectNow: string;
    reconnectRestored: string;
    reconnectRestoredLive: string;
    /** Dokunma kilidi. */
    touchLock: string;
    touchLocked: string;
    touchUnlock: string;
    /** Sesli betimleme (ayarlar menüsü). */
    audioDescription: string;
    audioDescriptionOn: string;
    audioDescriptionOff: string;
    /** Ses izi menüsünde betimleme izine eklenen not. */
    audioDescriptionTag: string;
    /** Çoklu kamera. */
    multiviewLayout: string;
    multiviewCameras: string;
    multiviewWatching: string;
    multiviewSwitch: (label: string) => string;
    multiviewNotStarted: string;
    /** Document PiP yer tutucusu. */
    pipPlaying: string;
    pipBack: string;
    /** Etkileşimli içerik. */
    interactivePoll: string;
    interactiveQuiz: string;
    interactiveCorrect: string;
    interactiveWrong: string;
    interactiveBuy: string;
    interactiveGo: string;
    interactiveSponsored: string;
    interactiveClose: string;
    interactiveVotes: (percent: number) => string;
    /** `skipSegments` buton metinleri (türe göre). */
    skipIntro: string;
    skipRecap: string;
    skipCredits: string;
    skipSegment: string;
    /** `accessibility` alt menüsü. */
    a11yMenu: string;
    a11yZoom: string;
    a11yFilter: string;
    a11yFilterNone: string;
    a11yFilterGrayscale: string;
    a11yFilterDaylight: string;
    a11yFilterNight: string;
    a11yFilterContrast: string;
    a11yFilterProtanopia: string;
    a11yFilterDeuteranopia: string;
    a11yFilterTritanopia: string;
    a11yMono: string;
    a11yBoost: string;
    a11yLargeControls: string;
    a11yShortcuts: string;
    a11yOn: string;
    a11yOff: string;
    /** Kaynak başka alan adından ve CORS izni yok — Web Audio satırları kullanılamaz. */
    a11yUnavailable: string;
    a11yZoomReset: string;
    a11yClose: string;
    /** Kısayol panelindeki açıklamalar. */
    a11yKeyPlay: string;
    a11yKeySeek: (seconds: number) => string;
    a11yKeyVolume: string;
    a11yKeyMute: string;
    a11yKeyCaptions: string;
    a11yKeyFullscreen: string;
    a11yKeyFrame: string;
    a11yKeyPip: string;
    a11yKeyStartEnd: string;
    a11yKeyJump: string;
    a11yKeySpeed: string;
    a11yKeyZoom: string;
    a11yKeyPan: string;
    a11yKeyShortcuts: string;
    /** `history` bildirimi. */
    historyResumed: (time: string) => string;
    historyRestart: string;
    qrResumeTitle: string;
    qrResumeDontShowAgain: string;
    qrResumeContinue: string;
    /** Ayarlar menüsündeki aç/kapa satırı — "Bir daha gösterme" ile kapatılmış kullanıcının özelliği sonradan tekrar açabilmesi için. */
    qrResumeMenuLabel: string;
    qrResumeOn: string;
    qrResumeOff: string;
    pauseAdLabel: string;
    pauseAdClose: string;
    adTriggerLabel: string;
    castButton: string;
    airplayButton: string;
    /** `{device}` → cihaz adı. */
    castPlayingOn: string;
    castDeviceFallback: string;
    castAdOnTv: string;
    airplayPlaying: string;
    pauseAdResume: string;
    markerLearnMore: string;
    markerContinue: string;
    playlistTitle: string;
    playlistPrev: string;
    playlistNext: string;
    videoFallbackTitle: (index: number) => string;
    storyPrev: string;
    storyNext: string;
    storyAllVideos: string;
    dubbingTitle: string;
    liveClock: string;
    /** Canlı yayında süre etiketinin yerine gösterilen rozet metni. */
    live: string;
    /** Canlı rozetine tıklayınca canlı uca dönüş — rozetin aria-label'ı/tooltip'i. */
    goToLive: string;
}

/** Hazır gelen diller — herhangi bir string de geçerli (bkz. HopePlayerOptions.locale). */
export type HopeLocale = 'tr' | 'en' | (string & {});

/** Eklentilerin kendi dosyalarında (her eklentinin strings.ts dosyası) duran metinler — eklenti yüklenince sözlüğe eklenir. */
export type PluginStringKey =
    | 'share'
    | 'shareCopy'
    | 'shareCopied'
    | 'shareStartAt'
    | 'shareMore'
    | 'shareClose'
    | 'shareLink'
    | 'shareEmail'
    | 'audioDescription'
    | 'audioDescriptionOn'
    | 'audioDescriptionOff'
    | 'heatmapPeak'
    | 'multiviewLayout'
    | 'multiviewCameras'
    | 'multiviewWatching'
    | 'multiviewSwitch'
    | 'multiviewNotStarted'
    | 'pipPlaying'
    | 'pipBack'
    | 'transcript'
    | 'transcriptSearch'
    | 'transcriptClose'
    | 'transcriptTrack'
    | 'transcriptEmpty'
    | 'transcriptNoResults'
    | 'transcriptWaiting'
    | 'redirectSuggestions'
    | 'redirectReplay'
    | 'redirectCloseSuggestions'
    | 'interactivePoll'
    | 'interactiveQuiz'
    | 'interactiveCorrect'
    | 'interactiveWrong'
    | 'interactiveBuy'
    | 'interactiveGo'
    | 'interactiveSponsored'
    | 'interactiveClose'
    | 'interactiveVotes'
    | AgeGateStringKey
    | AdblockStringKey
    | AdNoticeStringKey
    | SsaiStringKey
    | PaywallStringKey
    | ClipStringKey
    | PartyStringKey
    | ReactionsStringKey
    | CourseStringKey
    | PodcastStringKey
    | SignLanguageStringKey
    | 'ambient'
    | 'speedDown'
    | 'speedUp'
    | 'stableVolume'
    | 'snapshot'
    | 'snapshotName'
    | 'snapshotSave'
    | 'snapshotCancel'
    | 'snapshotFailed'
    | 'touchLock'
    | 'touchLocked'
    | 'touchUnlock'
    | ReviewStringKey
    | ReconnectStringKey;

export type AdblockStringKey = Extract<keyof HopeLocaleStrings, `adblock${string}`>;
export type ReviewStringKey = Extract<keyof HopeLocaleStrings, `review${string}`>;
export type ReconnectStringKey = Extract<keyof HopeLocaleStrings, `reconnect${string}`>;

export type AgeGateStringKey =
    | 'ageGateTitle'
    | 'ageGateText'
    | 'ageGateDay'
    | 'ageGateMonth'
    | 'ageGateYear'
    | 'ageGateFormat'
    | 'ageGateSubmit'
    | 'ageGateInvalid'
    | 'ageGateDeniedTitle'
    | 'ageGateDenied'
    | 'ageGateRetry'
    | 'ageGatePassed';
export type AdNoticeStringKey = 'adNoticeLoading' | 'adNoticeEmpty' | 'adNoticeCountdown';
export type SsaiStringKey = 'ssaiLearnMore' | 'ssaiSkip' | 'ssaiSkipIn';
export type PaywallStringKey = 'paywallTitle' | 'paywallText' | 'paywallSubscribe' | 'paywallLogin' | 'paywallPreview';
export type ClipStringKey =
    | 'clip'
    | 'clipTitle'
    | 'clipStart'
    | 'clipEnd'
    | 'clipLength'
    | 'clipPreview'
    | 'clipCopy'
    | 'clipCopied'
    | 'clipClose'
    | 'clipMore'
    | 'clipBadge'
    | 'clipWatchAll';
export type PartyStringKey = 'partyPlayed' | 'partyPaused' | 'partySeeked' | 'partySomeone';
export type ReactionsStringKey = 'reactions' | 'reactionsComment' | 'reactionsSend' | 'reactionsShowComments' | 'reactionsOn' | 'reactionsOff';
export type CourseStringKey =
    | 'courseNotes'
    | 'courseAddNote'
    | 'courseNotePlaceholder'
    | 'courseNoNotes'
    | 'courseDeleteNote'
    | 'courseBlocked'
    | 'courseCompleted'
    | 'courseProgress';
export type PodcastStringKey =
    | 'sleepTimer'
    | 'sleepOff'
    | 'sleepMinutes'
    | 'sleepEndOfEpisode'
    | 'sleepStopped'
    | 'skipSilence'
    | 'skipSilenceOn'
    | 'skipSilenceOff'
    | 'skipSilenceUnavailable';
export type SignLanguageStringKey = 'signLanguage' | 'signLanguageOn' | 'signLanguageOff';

/** Ana pakete giren yerleşik sözlük (tr / en). */
export type CoreLocaleStrings = Omit<HopeLocaleStrings, PluginStringKey>;
