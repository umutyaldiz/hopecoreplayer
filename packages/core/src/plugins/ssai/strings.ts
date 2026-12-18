// Bu eklentinin metinleri — ana pakete girmez, eklenti yüklenince sözlüğe eklenir.
import type { HopeLocaleStrings, SsaiStringKey } from '../../i18n/types';

type Strings = Pick<HopeLocaleStrings, SsaiStringKey>;

export const strings: { tr: Strings; en: Strings } = {
    tr: {
        ssaiLearnMore: 'Daha fazla bilgi',
        ssaiSkip: 'Reklamı geç',
        ssaiSkipIn: (s) => `${s} sn sonra geçebilirsiniz`,
    },
    en: {
        ssaiLearnMore: 'Learn more',
        ssaiSkip: 'Skip ad',
        ssaiSkipIn: (s) => `Skip in ${s}`,
    },
};
