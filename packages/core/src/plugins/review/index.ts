import { registerLocaleStrings } from '../../i18n';
import { strings } from './strings';
import { Review, type ReviewContext } from './Review';
import type { ReviewOptions } from '../../types';

registerLocaleStrings(strings);

export function installReview(ctx: ReviewContext, options: ReviewOptions): Review {
    return new Review(ctx, options);
}

export { Review };
export type { ReviewContext };
