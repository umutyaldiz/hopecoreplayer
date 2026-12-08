import { AudioStage, type AudioStageContext } from './AudioStage';
import type { AudioOptions } from '../../types';
import { adoptStyle } from '../../utils/plugin-style';
import css from './audio.css?inline';

/** Ses modu sahnesini kurar (kapak, plak, scratch, sistem medya kontrolleri). */
export function installAudioStage(ctx: AudioStageContext, options: AudioOptions): AudioStage {
    adoptStyle(ctx.layerEl, 'audio', css);
    const stage = new AudioStage(ctx);
    stage.update(options);
    return stage;
}

export { AudioStage };
export type { AudioStageContext };
