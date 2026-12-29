// Bu eklentinin metinleri — ana pakete girmez, eklenti yüklenince sözlüğe eklenir.
import type { AdblockStringKey, HopeLocaleStrings } from '../../i18n/types';

type Strings = Pick<HopeLocaleStrings, AdblockStringKey>;

export const strings: { tr: Strings; en: Strings } = {
    tr: {
        adblockTitle: 'Reklam engelleyici algılandı',
        adblockText: 'Bu içeriği reklamlar sayesinde ücretsiz sunuyoruz. İzlemek için reklam engelleyiciyi bu sitede kapatıp sayfayı yenileyin.',
        adblockSteps: (b) => {
            if (b === 'brave') return ['Adres çubuğundaki aslan simgesine (Brave Kalkanları) tıklayın.', 'Kalkanları bu site için kapatın.', 'Sayfa yenilenmezse "Sayfayı yenile"ye basın.'];
            if (b === 'opera') return ['Adres çubuğundaki kalkan simgesine tıklayın.', 'Reklam engellemeyi bu site için kapatın (eklenti de kullanıyorsanız onu da durdurun).', '"Sayfayı yenile"ye basın.'];
            if (b === 'ios') return ['Adres çubuğundaki sayfa menüsüne (Aa) dokunun.', '"İçerik Engelleyicilerini Kapat"ı seçin.', 'Sayfa yenilenmezse "Sayfayı yenile"ye dokunun.'];
            if (b === 'safari') return ['Safari menüsünden "Bu Web Sitesi için Ayarlar"ı açın.', '"İçerik engelleyicileri etkinleştir" kutusunu kaldırın.', '"Sayfayı yenile"ye basın.'];
            const ext = ['Araç çubuğundaki reklam engelleyici simgesine tıklayın (uBlock Origin, AdBlock, AdGuard…).', '"Bu sitede duraklat" ya da "Bu siteye izin ver"i seçin.', '"Sayfayı yenile"ye basın.'];
            if (b === 'firefox') ext[1] += ' Sıkı izleme koruması açıksa adres çubuğundaki kalkandan bu site için kapatın.';
            return ext;
        },
        adblockReload: 'Sayfayı yenile',
        adblockRecheck: 'Kapattım, tekrar dene',
        adblockChecking: 'Kontrol ediliyor…',
        adblockStill: 'Engelleyici hâlâ açık görünüyor. Kapattıysanız sayfayı yenileyin.',
        adblockContinue: 'Yine de devam et',
        adblockThanks: 'Teşekkürler, iyi seyirler!',
    },
    en: {
        adblockTitle: 'Ad blocker detected',
        adblockText: 'Ads keep this content free. To watch, turn off your ad blocker for this site and reload the page.',
        adblockSteps: (b) => {
            if (b === 'brave') return ['Click the lion icon (Brave Shields) in the address bar.', 'Turn Shields off for this site.', 'If the page does not reload, press "Reload page".'];
            if (b === 'opera') return ['Click the shield icon in the address bar.', 'Turn off ad blocking for this site (pause any ad-blocking extension too).', 'Press "Reload page".'];
            if (b === 'ios') return ['Tap the page menu (Aa) in the address bar.', 'Choose "Turn Off Content Blockers".', 'If the page does not reload, tap "Reload page".'];
            if (b === 'safari') return ['Open "Settings for This Website" from the Safari menu.', 'Uncheck "Enable content blockers".', 'Press "Reload page".'];
            const ext = ['Click the ad blocker icon in your toolbar (uBlock Origin, AdBlock, AdGuard…).', 'Choose "Pause on this site" or "Allow this site".', 'Press "Reload page".'];
            if (b === 'firefox') ext[1] += ' If strict tracking protection is on, turn it off for this site from the shield in the address bar.';
            return ext;
        },
        adblockReload: 'Reload page',
        adblockRecheck: "I've turned it off, check again",
        adblockChecking: 'Checking…',
        adblockStill: 'The blocker still seems to be on. If you turned it off, reload the page.',
        adblockContinue: 'Continue anyway',
        adblockThanks: 'Thanks, enjoy the show!',
    },
};
