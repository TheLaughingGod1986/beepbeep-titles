/**
 * Maps backend error codes (carried on ApiError) to UI reactions — shared by
 * the App and the generation drawer so both react consistently.
 */

import { __ } from '@wordpress/i18n';

/** Toast title for a provider / 5xx outage. */
export const PROVIDER_UNAVAILABLE_TITLE = __( "Couldn't generate right now", 'opptiai-titles' );

/** Marketing copy for a provider / 5xx outage when the line is shown alone. */
export const PROVIDER_UNAVAILABLE_MESSAGE = __( "Couldn't generate right now. Please try again later.", 'opptiai-titles' );

/** Body when the title is already visible, so the line does not repeat. */
export const PROVIDER_UNAVAILABLE_RETRY = __( 'Please try again later.', 'opptiai-titles' );

/**
 * True when the failure is the AI provider or an upstream 5xx, not the
 * site's own plan (402 / QUOTA_EXCEEDED stays a paywall).
 *
 * Accepts an ApiError or a job item ({ code, errorCode, status }).
 *
 * @param {{code?:string, errorCode?:string, status?:number}|null|undefined} err
 * @returns {boolean}
 */
export function isProviderFailure( err ) {
    if ( ! err ) {
        return false;
    }
    const status = Number( err.status || 0 );
    if ( status >= 500 && status <= 599 ) {
        return true;
    }
    const raw = err.code || err.errorCode || '';
    const code = String( raw ).toUpperCase().replace( /-/g, '_' );
    if ( code.indexOf( 'UPSTREAM_' ) === 0 ) {
        return true;
    }
    return [
        'PROVIDER_RATE_LIMITED',
        'SERVICE_UNAVAILABLE',
        'SERVER_ERROR',
        'INTERNAL_ERROR',
    ].includes( code );
}

/** True for the site's own HTTP 429 (RATE_LIMIT_EXCEEDED), not a provider 503. */
export function isRateLimitError( err ) {
    if ( ! err ) {
        return false;
    }
    const code = String( err.code || err.errorCode || '' ).toUpperCase().replace( /-/g, '_' );
    if ( code === 'RATE_LIMIT_EXCEEDED' ) {
        return true;
    }
    // A poll item's `status` is 'failed', so only a numeric HTTP status counts.
    return Number( err.httpStatus ?? 0 ) === 429 || ( typeof err.status === 'number' && err.status === 429 );
}

/**
 * Drawer / notice sentence for a failed generation. Never returns a raw
 * error code. Provider and 5xx failures use the marketing copy.
 *
 * @param {{code?:string, errorCode?:string, status?:number, error?:string, message?:string}|null|undefined} err
 * @returns {string}
 */
export function userFacingGenerationMessage( err ) {
    if ( isProviderFailure( err ) ) {
        return PROVIDER_UNAVAILABLE_MESSAGE;
    }
    if ( isRateLimitError( err ) ) {
        // Plugin copy only: the backend 429 text promises a wait time.
        return RATE_LIMIT_MESSAGE;
    }
    const text = String( err?.error || err?.message || '' ).trim();
    if ( ! text || looksLikeErrorCode( text ) ) {
        return __( "Couldn't generate. Please try again later.", 'opptiai-titles' );
    }
    return text;
}

/**
 * Drawer-row sentence. When the headline already shows
 * PROVIDER_UNAVAILABLE_TITLE, return only the retry clause so the
 * title is not repeated. Standalone uses (mixed-batch rows, Autopilot,
 * REST) still go through userFacingGenerationMessage.
 *
 * @param {{code?:string, errorCode?:string, status?:number, error?:string, message?:string}|null|undefined} err
 * @param {{ titleVisible?: boolean }} [opts]
 * @returns {string}
 */
export function userFacingGenerationRowMessage( err, { titleVisible } = {} ) {
    if ( titleVisible && isProviderFailure( err ) ) {
        return PROVIDER_UNAVAILABLE_RETRY;
    }
    return userFacingGenerationMessage( err );
}

/** True when a string is a bare machine code rather than a sentence. */
export function looksLikeErrorCode( text ) {
    return /^[A-Z][A-Z0-9_]{2,}$/.test( String( text ).trim() );
}

/** Rate limit (HTTP 429) for generation and checkout. States no wait time. */
export const RATE_LIMIT_TITLE = __( 'Too many requests', 'opptiai-titles' );
export const RATE_LIMIT_MESSAGE = __( 'Too many requests right now. Please try again later.', 'opptiai-titles' );

export function rateLimitToast() {
    return {
        message: RATE_LIMIT_TITLE,
        sub: RATE_LIMIT_MESSAGE,
        icon: 'info',
        tone: 'warn',
    };
}

function providerUnavailableToast() {
    return {
        message: PROVIDER_UNAVAILABLE_TITLE,
        sub: PROVIDER_UNAVAILABLE_RETRY,
        icon: 'alert',
        tone: 'warn',
    };
}

/** Returns the Paywall trigger for a quota error, or null if not a paywall. */
export function paywallTrigger( err ) {
    switch ( err?.code ) {
        case 'DAILY_QUOTA_EXCEEDED': return 'daily-limit';
        case 'QUOTA_EXCEEDED':       return 'monthly-limit';
        default:                     return null;
    }
}

/**
 * Guest first result refused (no guest allowance, or it is used up): the
 * next step is Create account / Sign in, not a paywall or an error toast.
 */
export function needsAccount( err ) {
    return err?.code === 'GUEST_SIGNUP_REQUIRED' || isGuestTrialExhausted( err );
}

/** This site's guest allowance is used up (backend 402 TRIAL_EXHAUSTED). */
export function isGuestTrialExhausted( err ) {
    return err?.code === 'GUEST_TRIAL_EXHAUSTED';
}

/** Toast shown when a guest first result needs an account. */
export function guestNeedsAccountToast( err ) {
    if ( isGuestTrialExhausted( err ) ) {
        return {
            message: __( "You've used this site's tries", 'opptiai-titles' ),
            sub: __( 'Create an account to carry on, or sign in if you already have one.', 'opptiai-titles' ),
            icon: 'info',
            tone: 'warn',
        };
    }
    return {
        message: __( 'Create an account to optimise this page', 'opptiai-titles' ),
        sub: __( 'Or sign in if you already have one. We will bring you back to this page.', 'opptiai-titles' ),
        icon: 'info',
        tone: 'warn',
    };
}

export function isPaywall( err ) {
    return paywallTrigger( err ) !== null;
}

/**
 * Map a backend/transport error code to a coarse category, so the long tail of
 * codes collapses into a handful of buckets for the local Billing diagnostics
 * card. Unknown/absent codes fall through to 'unknown' — never suppressed.
 */
const CHECKOUT_ERROR_CATEGORIES = {
    INVALID_LICENSE:             'user_configuration',
    QUOTA_EXCEEDED:              'quota',
    DAILY_QUOTA_EXCEEDED:        'quota',
    PLAN_UNAVAILABLE:            'plan_availability',
    SITE_LIMIT_EXCEEDED:         'plan_availability',
    ACTIVE_SUBSCRIPTION_EXISTS:  'plan_availability',
    CHECKOUT_RATE_LIMIT_EXCEEDED:'system',
    NETWORK_ERROR:               'network',
    OFFLINE:                     'network',
    FETCH_FAILED:                'network',
    STRIPE_ERROR:                'stripe',
    INTERNAL_ERROR:              'system',
    RATE_LIMIT_EXCEEDED:         'system',
    API_ERROR:                   'system',
    UNKNOWN_ERROR:               'unknown',
};

/**
 * Structured classification for a failed checkout, recorded in the local
 * billing telemetry. Accepts an ApiError (thrown) or a non-error response body
 * (a 200 with no usable url). Returns a code, a category, and a short sanitized
 * message — never the raw object, never PII-laden detail.
 *
 * @param {{code?:string, message?:string, error?:string}|string} [reason]
 * @returns {{ error_code:string, error_category:string, error_message:string }}
 */
export function classifyCheckoutError( reason ) {
    const error_code = ( reason && ( reason.code || reason.error_code ) ) || 'UNKNOWN_ERROR';
    const error_category = CHECKOUT_ERROR_CATEGORIES[ error_code ] || 'unknown';
    const raw = typeof reason === 'string'
        ? reason
        : ( reason?.message || reason?.error || '' );
    const error_message = String( raw ).replace( /\s+/g, ' ' ).trim().slice( 0, 300 );
    return { error_code, error_category, error_message };
}

/**
 * Toast payload for a failed Stripe checkout / billing-portal launch.
 *
 * Unlike the generic errorToast, this surfaces the backend's actual message
 * (e.g. a Stripe "No such price" / wrong-mode error) so a misconfigured plan
 * is diagnosable instead of hiding behind a generic "try again". Falls back to
 * a friendly line when the backend gave no message.
 *
 * @param {{code?:string, message?:string}} [err] ApiError, or a non-error
 *        response body ({ message } with no url).
 */
export function checkoutErrorToast( err ) {
    if ( err?.code === 'OFFLINE' ) {
        return { message: 'You appear to be offline', sub: 'Reconnect and try again.', icon: 'alert', tone: 'warn' };
    }
    if ( err?.code === 'RATE_LIMIT_EXCEEDED' || err?.code === 'CHECKOUT_RATE_LIMIT_EXCEEDED' ) {
        return rateLimitToast();
    }
    if ( err?.code === 'SITE_LIMIT_EXCEEDED' || err?.code === 'ACTIVE_SUBSCRIPTION_EXISTS' ) {
        return {
            message: 'Couldn\'t start Growth checkout',
            sub: 'This account already has an active subscription record. Open Billing to manage it, or try Starter.',
            icon: 'alert',
            tone: 'warn',
        };
    }
    const detail = typeof err?.message === 'string' ? err.message.trim() : '';
    // Prefer a real Stripe/backend detail; skip the opaque catch-all the API
    // used to return before it started forwarding Stripe's own message.
    const useful = detail && detail !== 'Failed to create checkout session'
        ? detail
        : '';
    return {
        message: 'Couldn\'t start checkout',
        sub: useful || 'We couldn\'t reach Stripe. Please try again in a moment.',
        icon: 'alert',
        tone: 'warn',
    };
}

/** Toast payload for a non-paywall error. */
export function errorToast( err ) {
    switch ( err?.code ) {
        case 'INVALID_LICENSE':
            return { message: 'License key needed', sub: 'Add your OpptiAI license in Settings.', icon: 'alert', tone: 'warn' };
        case 'RATE_LIMIT_EXCEEDED':
            return rateLimitToast();
        case 'GUEST_DUPLICATE_REQUEST':
            return {
                message: __( "That didn't go through", 'opptiai-titles' ),
                sub: __( 'Please try again.', 'opptiai-titles' ),
                icon: 'alert',
                tone: 'warn',
            };
        case 'OFFLINE':
            return { message: 'You appear to be offline', sub: 'Reconnect and try again.', icon: 'alert', tone: 'warn' };
        case 'rest_post_invalid_id':
            return {
                message: 'Page not found',
                sub: err?.message || 'It may have been deleted. Run Quick Scan to refresh, then try again.',
                icon: 'alert',
                tone: 'warn',
            };
        case 'rest_forbidden':
            return {
                message: 'Permission denied',
                sub: 'You don\'t have permission to edit that page, or it no longer exists. Try Quick Scan and retry.',
                icon: 'alert',
                tone: 'warn',
            };
        default:
            if ( isProviderFailure( err ) ) {
                return providerUnavailableToast();
            }
            return { message: 'Couldn\'t reach the generator', sub: 'Please try again in a moment.', icon: 'alert', tone: 'warn' };
    }
}
