/**
 * Limit-hit copy for the upgrade modal when the monthly or daily allowance is
 * used up. Counts come from the local scan (pages still needing a better
 * title), never hard-coded. No wait time is promised.
 */
import { __, _n, sprintf } from '@wordpress/i18n';

/** True for the two triggers that mean "the allowance is used up". */
export function isLimitHitTrigger( trigger ) {
    return trigger === 'monthly-limit' || trigger === 'daily-limit';
}

export function limitHitHeadline( trigger ) {
    return trigger === 'daily-limit'
        ? __( "You've reached today's limit", 'opptiai-titles' )
        : __( "You've used this month's generations", 'opptiai-titles' );
}

/** Body line with the page count, or '' when the count is unknown or zero. Daily limit: '' (headline only). */
export function limitHitBody( pagesNeeding, trigger ) {
    if ( trigger === 'daily-limit' ) {
        return '';
    }
    const n = Number( pagesNeeding );
    if ( ! Number.isFinite( n ) || n < 1 ) {
        return '';
    }
    return sprintf(
        /* translators: %d: number of pages on this site that still need better titles. */
        _n(
            '%d page on this site still needs a better title. A paid plan covers the rest.',
            '%d pages on this site still need better titles. A paid plan covers the rest.',
            n,
            'opptiai-titles'
        ),
        n
    );
}

/** Reset line. Monthly only: a daily limit has no "next month" reset. */
export function limitHitReset( trigger ) {
    return trigger === 'daily-limit'
        ? ''
        : __( 'Your allowance resets at the start of next month.', 'opptiai-titles' );
}

export const SEE_PLANS_LABEL = __( 'See plans', 'opptiai-titles' );
