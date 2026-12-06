import { adoptStyle } from '../../utils/plugin-style';
import css from './outstream.css?inline';
import { OutstreamController, type OutstreamContext } from './OutstreamController';
import type { OutstreamOptions } from '../../types';

/** Yalnızca `options.outstream` verilince yüklenir. */
export function installOutstream(ctx: OutstreamContext, options: OutstreamOptions): OutstreamController {
    adoptStyle(ctx.videoEl, 'outstream', css);
    return new OutstreamController(ctx, options);
}

export { OutstreamController };
export type { OutstreamContext };
