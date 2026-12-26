/**
 * Limit-hit copy for the upgrade modal when the monthly or daily allowance is
 * used up. Counts come from the local scan (pages still needing a better
 * title), never hard-coded. No wait time is promised.
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { creditsPerPage, hasDailyCap } from './quota';

/** True for the two triggers that mean "the allowance is used up". */
export function isLimitHitTrigger( trigger ) {
    return trigger === 'monthly-limit' || trigger === 'daily-limit';
}

export function limitHitHeadline( trigger ) {
    return trigger === 'daily-limit'
        ? __( "You've reached today's limit", 'opptiai-titles' )
        : __( "You've used this month's generations", 'opptiai-titles' );
}

/** Body line with the page count, or '' when the count is unknown or zero. Monthly and daily share it. */
export function limitHitBody( pagesNeeding ) {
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
        : __( 'Your credits renew monthly. You can still scan and edit manually.', 'opptiai-titles' );
}

export const SEE_PLANS_LABEL = __( 'See plans', 'opptiai-titles' );


/** Trigger for a voluntary upgrade click (header pill, Settings, Library). Never a limit trigger. */
export const UPGRADE_TRIGGER = 'upgrade';

function finiteOrNull( value ) {
    if ( value === null || value === undefined || value === '' ) {
        return null;
    }
    const n = Number( value );
    return Number.isFinite( n ) ? n : null;
}

/**
 * Credits left for the allowance a limit trigger talks about, or null when
 * unknown. Daily limit: today's remaining when the wallet has a daily cap.
 * Monthly limit: the shared monthly wallet.
 */
export function allowanceRemaining( entitlement, trigger ) {
    // Signed out, the plugin's placeholder quota has daily_remaining 0, which
    // is not a real daily limit. Only a connected wallet's daily cap counts.
    if ( trigger === 'daily-limit' && entitlement?.connected !== false && hasDailyCap( entitlement ) ) {
        const daily = finiteOrNull( entitlement?.daily_remaining );
        if ( daily !== null ) {
            return daily;
        }
    }
    if ( ! entitlement ) {
        return null;
    }
    const monthly = finiteOrNull( entitlement.credits_remaining );
    if ( monthly !== null ) {
        return monthly;
    }
    const limit = finiteOrNull( entitlement.monthly_limit );
    const used = finiteOrNull( entitlement.monthly_used );
    if ( limit !== null && used !== null ) {
        return Math.max( 0, limit - used );
    }
    return null;
}

/**
 * True when the allowance is known to cover at least one page. A limit
 * trigger with credits left must not show used-up copy.
 */
export function allowanceHasCreditsLeft( entitlement, trigger ) {
    const left = allowanceRemaining( entitlement, trigger );
    if ( left === null ) {
        return false;
    }
    return left >= creditsPerPage( entitlement );
}
