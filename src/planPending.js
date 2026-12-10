/**
 * Plan state after Stripe checkout: pending, then confirmed.
 *
 * Stripe sends the user back before our backend has always processed the
 * payment, so the plugin must not claim the plan is active until the quota
 * response says so. Pure helpers; App.jsx owns the state and the polling.
 */
import { __ } from '@wordpress/i18n';

export const PLAN_PENDING_LINE = __(
    "Your plan and credits will update on this site once payment is confirmed. Refresh this page if they haven't changed yet.",
    'opptiai-titles'
);

export const PLAN_CONFIRMED_LINE = __( 'Your plan is now active on this site.', 'opptiai-titles' );

const normalisePlan = ( plan ) => {
    const p = String( plan || '' ).trim().toLowerCase();
    return p === 'growth' ? 'pro' : p;
};

const PAID = [ 'starter', 'pro', 'agency' ];

/**
 * @param {{plan?:string, fromPlan?:string, fromCredits?:number|null}|null} intent
 *        What was stashed when checkout started (the plan bought, and the plan and
 *        credits the site had before).
 * @param {{plan?:string, credits_remaining?:number}|null} quota Fresh quota, or null when the refresh failed.
 * @returns {'pending'|'confirmed'}
 */
export function checkoutConfirmation( intent, quota ) {
    if ( ! quota ) return 'pending';
    const bought = normalisePlan( intent?.plan );

    if ( bought === 'credits' ) {
        const before = Number( intent?.fromCredits );
        const now    = Number( quota.credits_remaining );
        return Number.isFinite( before ) && Number.isFinite( now ) && now > before ? 'confirmed' : 'pending';
    }
    const nowPlan = normalisePlan( quota.plan );
    if ( PAID.includes( bought ) ) {
        return nowPlan === bought ? 'confirmed' : 'pending';
    }
    // No plan stashed: confirmed only if the site moved onto a paid plan.
    return PAID.includes( nowPlan ) && nowPlan !== normalisePlan( intent?.fromPlan ) ? 'confirmed' : 'pending';
}

/** Seconds are not shown to the user; this only paces the quiet re-checks. */
export const PENDING_RECHECK_DELAYS_MS = [ 4000, 8000, 15000, 30000 ];
