/**
 * Limit-hit copy, rate-limit copy and the Autopilot invite: exact strings and the copy rules.
 */
const lh = require( '../../src/limitHit' );
const inv = require( '../../src/autopilotInvite' );
const { RATE_LIMIT_MESSAGE } = require( '../../src/errors' );

const EM_DASH = String.fromCharCode( 0x2014 );

describe( 'limit-hit copy', () => {
	test( 'headlines', () => {
		expect( lh.limitHitHeadline( 'monthly-limit' ) ).toBe( "You've used this month's generations" );
		expect( lh.limitHitHeadline( 'daily-limit' ) ).toBe( "You've reached today's limit" );
	} );

	test( 'body uses the page count with plural handling', () => {
		expect( lh.limitHitBody( 12 ) ).toBe( '12 pages on this site still need better titles. A paid plan covers the rest.' );
		expect( lh.limitHitBody( 1 ) ).toBe( '1 page on this site still needs a better title. A paid plan covers the rest.' );
		expect( lh.limitHitBody( 0 ) ).toBe( '' );
		expect( lh.limitHitBody( undefined ) ).toBe( '' );
		expect( lh.limitHitBody( 12, 'daily-limit' ) ).toBe( '12 pages on this site still need better titles. A paid plan covers the rest.' );
		expect( lh.limitHitBody( 12, 'monthly-limit' ) ).toBe( '12 pages on this site still need better titles. A paid plan covers the rest.' );
	} );

	test( 'reset line is monthly only, button says See plans', () => {
		expect( lh.limitHitReset( 'monthly-limit' ) ).toBe( 'Your credits renew monthly. You can still scan and edit manually.' );
		expect( lh.limitHitReset( 'daily-limit' ) ).toBe( '' );
		expect( lh.SEE_PLANS_LABEL ).toBe( 'See plans' );
		expect( lh.isLimitHitTrigger( 'monthly-limit' ) && lh.isLimitHitTrigger( 'daily-limit' ) ).toBe( true );
		expect( lh.isLimitHitTrigger( 'settings' ) ).toBe( false );
	} );

	test( '429 copy makes no wait-time claim', () => {
		expect( RATE_LIMIT_MESSAGE ).toBe( 'Too many requests right now. Please try again later.' );
		expect( RATE_LIMIT_MESSAGE ).not.toMatch( /minute|second|hour/i );
	} );

	test( 'new strings follow the copy rules', () => {
		const all = [
			lh.limitHitHeadline( 'monthly-limit' ), lh.limitHitHeadline( 'daily-limit' ),
			lh.limitHitBody( 5 ), lh.limitHitBody( 1 ), lh.limitHitReset( 'monthly-limit' ), lh.SEE_PLANS_LABEL,
			inv.AUTOPILOT_INVITE_LINE, inv.AUTOPILOT_INVITE_ACTION, RATE_LIMIT_MESSAGE,
		];
		for ( const s of all ) {
			expect( s.includes( EM_DASH ) ).toBe( false );
			expect( s ).not.toMatch( /\bfree\b\W{0,3}\d|\d\W{0,3}free\b/i );
			expect( s ).not.toMatch( /\b(minutes?|seconds?|instantly|in no time)\b/i );
		}
	} );
} );

describe( 'Autopilot invite after the first applied title', () => {
	const mem = () => { const d = {}; return { getItem: ( k ) => d[ k ] ?? null, setItem: ( k, v ) => { d[ k ] = v; } }; };

	test( 'shows once, only when Autopilot is off', () => {
		const store = mem();
		expect( inv.shouldInviteAutopilot( { successfulCount: 1, autopilotOn: false, seen: inv.autopilotInviteSeen( store ) } ) ).toBe( true );
		inv.markAutopilotInviteSeen( store );
		expect( inv.shouldInviteAutopilot( { successfulCount: 1, autopilotOn: false, seen: inv.autopilotInviteSeen( store ) } ) ).toBe( false );
		expect( inv.shouldInviteAutopilot( { successfulCount: 0, autopilotOn: false, seen: false } ) ).toBe( false );
		expect( inv.shouldInviteAutopilot( { successfulCount: 3, autopilotOn: true, seen: false } ) ).toBe( false );
	} );
} );

test( 'Marketing sign-off copy for 1.0.33', () => {
	const fs = require( 'fs' );
	expect( inv.AUTOPILOT_INVITE_LINE ).toBe( 'Want this on every new post? Autopilot is included in Starter, Growth and Agency.' );
	expect( inv.AUTOPILOT_INVITE_ACTION ).toBe( 'See Autopilot' );
	expect( fs.readFileSync( 'src/screens/Autopilot.jsx', 'utf8' ) ).toContain( 'this is the cappuccino and latte art guide for home baristas,' );
	expect( fs.readFileSync( 'src/screens/Autopilot.jsx', 'utf8' ) ).toContain( 'Built for commercial and product pages.' );
	expect( fs.readFileSync( 'readme.txt', 'utf8' ) ).toContain( "* Fixed: show one clear message when titles can't be generated, instead of a success message." );
} );
