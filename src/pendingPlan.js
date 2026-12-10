/**
 * Remembers the plan a signed-out visitor picked, so Create account / Sign in
 * can hand it back and checkout carries on with the same plan instead of
 * dropping them back at the start.
 */

/** Plan args as built by the upgrade modal: { plan, priceId?, surface? }. */
export function cleanPlanArgs( args ) {
    if ( ! args || typeof args !== 'object' || ! args.plan ) return null;
    const out = { plan: String( args.plan ) };
    if ( args.priceId ) out.priceId = String( args.priceId );
    if ( args.surface ) out.surface = String( args.surface );
    return out;
}

export function createPendingPlan() {
    let held = null;
    return {
        remember: ( args ) => { held = cleanPlanArgs( args ); },
        peek: () => held,
        /** Hand the plan over once, and forget it. */
        take: () => { const out = held; held = null; return out; },
        clear: () => { held = null; },
    };
}
