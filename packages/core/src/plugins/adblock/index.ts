import { registerLocaleStrings } from '../../i18n';
import { strings } from './strings';
import { AdblockDetector, type AdblockContext } from './AdblockDetector';
import type { AdblockDetectorOptions } from '../../types';

registerLocaleStrings(strings);

export function installAdblockDetector(ctx: AdblockContext, options: boolean | AdblockDetectorOptions): AdblockDetector {
    return new AdblockDetector(ctx, options === true ? {} : options || {});
}

export { AdblockDetector } from './AdblockDetector';
export type { AdblockContext };
