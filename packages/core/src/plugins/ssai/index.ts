import { registerLocaleStrings } from '../../i18n';
import type { SsaiOptions } from '../../types';
import { type HlsLike, SsaiController, type SsaiContext } from './SsaiController';
import { strings } from './strings';

registerLocaleStrings(strings);

export function installSsai(ctx: SsaiContext, options: SsaiOptions): SsaiController {
    return new SsaiController(ctx, options);
}

export { SsaiController };
export type { HlsLike, SsaiContext };
