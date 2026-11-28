import { registerLocaleStrings } from '../../i18n';
import type { HopeLocaleStrings, ReconnectStringKey } from '../../i18n/types';
import type { ReconnectOptions } from '../../types';
import { Reconnect, type ReconnectContext } from './Reconnect';

const strings: { tr: Pick<HopeLocaleStrings, ReconnectStringKey>; en: Pick<HopeLocaleStrings, ReconnectStringKey> } = {
    tr: {
        reconnectTitle: 'Bağlantı koptu',
        reconnectLiveTitle: 'Canlı yayın kesildi',
        reconnectOffline: 'İnternet bağlantısı yok',
        reconnectOfflineText: 'Bağlantı gelince video kaldığı yerden devam edecek.',
        reconnectOfflineLive: 'Bağlantı gelince canlı yayına dönülecek.',
        reconnectTrying: 'Yeniden bağlanılıyor…',
        reconnectTryingLive: 'Canlı yayına bağlanılıyor…',
        reconnectWait: (s) => `${s} sn içinde tekrar denenecek`,
        reconnectWaitLive: (s) => `${s} sn içinde canlı yayına dönülecek`,
        reconnectNow: 'Şimdi dene',
        reconnectRestored: 'Bağlantı geri geldi',
        reconnectRestoredLive: 'Canlı yayına dönüldü',
    },
    en: {
        reconnectTitle: 'Connection lost',
        reconnectLiveTitle: 'The live stream was interrupted',
        reconnectOffline: 'No internet connection',
        reconnectOfflineText: 'The video will continue when you are back online.',
        reconnectOfflineLive: 'The live stream will come back when you are online.',
        reconnectTrying: 'Reconnecting…',
        reconnectTryingLive: 'Getting back to the live stream…',
        reconnectWait: (s) => `Trying again in ${s} s`,
        reconnectWaitLive: (s) => `Back to the live stream in ${s} s`,
        reconnectNow: 'Try now',
        reconnectRestored: 'Connection restored',
        reconnectRestoredLive: 'Back to the live stream',
    },
};

registerLocaleStrings(strings);

export function installReconnect(ctx: ReconnectContext, options: ReconnectOptions): Reconnect {
    return new Reconnect(ctx, options);
}

export { Reconnect };
export type { ReconnectContext };
