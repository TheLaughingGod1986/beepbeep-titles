/**
 * Plan state after checkout: pending until the quota says the plan changed.
 */
const { checkoutConfirmation, PLAN_PENDING_LINE, PLAN_CONFIRMED_LINE } = require( '../../src/planPending' );
const { createPendingPlan, cleanPlanArgs } = require( '../../src/pendingPlan' );

describe( 'plan pending then confirmed', () => {
	test( 'exact pending copy', () => {
		expect( PLAN_PENDING_LINE ).toBe( "Your plan and credits will update on this site once payment is confirmed. Refresh this page if they haven't changed yet." );
		expect( PLAN_CONFIRMED_LINE ).not.toMatch( /\u2014|\u2013/ );
	} );

	test( 'pending while quota is missing or still on the old plan', () => {
		expect( checkoutConfirmation( { plan: 'starter', fromPlan: 'free' }, null ) ).toBe( 'pending' );
		expect( checkoutConfirmation( { plan: 'starter', fromPlan: 'free' }, { plan: 'free' } ) ).toBe( 'pending' );
	} );

	test( 'confirmed once the bought plan shows up', () => {
		expect( checkoutConfirmation( { plan: 'starter', fromPlan: 'free' }, { plan: 'starter' } ) ).toBe( 'confirmed' );
		expect( checkoutConfirmation( { plan: 'growth' }, { plan: 'pro' } ) ).toBe( 'confirmed' );
		expect( checkoutConfirmation( { plan: 'agency' }, { plan: 'starter' } ) ).toBe( 'pending' );
	} );

	test( 'credit packs confirm when the balance goes up', () => {
		expect( checkoutConfirmation( { plan: 'credits', fromCredits: 10 }, { credits_remaining: 10 } ) ).toBe( 'pending' );
		expect( checkoutConfirmation( { plan: 'credits', fromCredits: 10 }, { credits_remaining: 60 } ) ).toBe( 'confirmed' );
		expect( checkoutConfirmation( { plan: 'credits' }, { credits_remaining: 60 } ) ).toBe( 'pending' );
	} );

	test( 'no stashed plan: confirmed only when the site moved onto a paid plan', () => {
		expect( checkoutConfirmation( null, { plan: 'free' } ) ).toBe( 'pending' );
		expect( checkoutConfirmation( { fromPlan: 'starter' }, { plan: 'starter' } ) ).toBe( 'pending' );
		expect( checkoutConfirmation( { fromPlan: 'free' }, { plan: 'agency' } ) ).toBe( 'confirmed' );
	} );
} );

describe( 'chosen plan is kept through sign-up', () => {
	test( 'remember, take once, then forget', () => {
		const held = createPendingPlan();
		held.remember( { plan: 'starter', priceId: 'p1', surface: 'paywall', junk: 'x' } );
		expect( held.peek() ).toEqual( { plan: 'starter', priceId: 'p1', surface: 'paywall' } );
		expect( held.take() ).toEqual( { plan: 'starter', priceId: 'p1', surface: 'paywall' } );
		expect( held.take() ).toBeNull();
	} );

	test( 'ignores args without a plan', () => {
		expect( cleanPlanArgs( null ) ).toBeNull();
		expect( cleanPlanArgs( {} ) ).toBeNull();
	} );
} );
