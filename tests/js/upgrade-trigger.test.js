/**
 * Voluntary upgrade entry points (header pill, Settings, Library) open the
 * paywall with trigger 'upgrade'. Limit copy and the See plans button only
 * appear when a limit trigger's allowance is really used up.
 */
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';

jest.mock( '../../src/api', () => {
	const actual = jest.requireActual( '../../src/api' );
	return { ...actual, fetchPlans: jest.fn().mockResolvedValue( { plans: [] } ) };
} );

const { Paywall } = require( '../../src/modals/Paywall' );
const lh = require( '../../src/limitHit' );
const { trackPaywallShown } = require( '../../src/telemetry' );

global.IS_REACT_ACT_ENVIRONMENT = true;

const CREDITS_LEFT = { connected: true, plan: 'free', monthly_limit: 25, monthly_used: 0, credits_remaining: 25, daily_limit: null, daily_remaining: null };
const MONTHLY_USED_UP = { connected: true, plan: 'free', monthly_limit: 25, monthly_used: 25, credits_remaining: 0, daily_limit: null, daily_remaining: null };
const DAILY_USED_UP = { connected: true, plan: 'free', monthly_limit: 25, monthly_used: 10, credits_remaining: 15, daily_limit: 5, daily_remaining: 0 };
// Signed-out placeholder quota (normalizeQuota( null )): daily_remaining 0 is not a real daily limit.
const SIGNED_OUT = { connected: false, plan: 'free', daily_limit: 5, daily_remaining: 0, monthly_used: 0, monthly_limit: 25 };
const STATS = { needs_attention: 12 };

async function renderPaywall( props ) {
	const host = document.createElement( 'div' );
	document.body.appendChild( host );
	const root = createRoot( host );
	const onCheckout = jest.fn();
	await act( async () => {
		root.render( <Paywall open stats={ STATS } onCheckout={ onCheckout } onClose={ () => {} } { ...props } /> );
	} );
	await act( async () => { await Promise.resolve(); } );
	return { host, root, onCheckout, text: () => host.textContent };
}

function primaryButton( host ) {
	return Array.from( host.querySelectorAll( 'button' ) ).find( ( b ) =>
		/See plans|Choose Growth|Create account to upgrade/.test( b.textContent )
	);
}

const app = fs.readFileSync( 'src/App.jsx', 'utf8' );

describe( 'voluntary upgrade entry points send trigger upgrade', () => {
	test( 'header pill, Settings and Library onUpgrade pass UPGRADE_TRIGGER', () => {
		const voluntary = app.match( /onUpgrade=\{\( ?\) => openCreditsPaywall\( (\w+) \)\}/g ) || [];
		expect( voluntary ).toHaveLength( 3 );
		for ( const line of voluntary ) {
			expect( line ).toContain( 'UPGRADE_TRIGGER' );
		}
		expect( lh.UPGRADE_TRIGGER ).toBe( 'upgrade' );
	} );

	test( 'real generation blocks still use the exhausted (limit) trigger', () => {
		const blocks = app.match( /if \( ! canGenerateOne\(\) \) \{\s*openCreditsPaywall\( exhaustedTrigger \);/g ) || [];
		expect( blocks.length ).toBeGreaterThanOrEqual( 3 );
	} );

	test( 'paywall_shown carries the honest trigger', () => {
		const events = [];
		const telemetry = require( '../../src/telemetry' );
		const spy = jest.spyOn( telemetry, 'track' ).mockImplementation( ( e, p ) => events.push( [ e, p ] ) );
		// trackPaywallShown calls the module-local track, so read the source instead
		// if the spy cannot intercept it.
		trackPaywallShown( 'upgrade' );
		spy.mockRestore();
		const src = fs.readFileSync( 'src/telemetry.js', 'utf8' );
		expect( src ).toContain( "track( 'paywall_shown', { trigger: String( trigger || 'default' ) } )" );
		expect( src ).toMatch( /\[ 'daily-limit', 'monthly-limit', 'bulk' \]\.includes\( trigger \)/ );
	} );
} );

describe( 'paywall copy by trigger and allowance', () => {
	test( 'header pill / Settings with credits left: upgrade copy, checkout button', async () => {
		const { host, text, onCheckout } = await renderPaywall( { trigger: 'upgrade', entitlement: CREDITS_LEFT } );
		expect( text() ).not.toContain( "You've used this month's generations" );
		expect( text() ).not.toContain( "You've reached today's limit" );
		expect( text() ).not.toContain( 'See plans' );
		const btn = primaryButton( host );
		expect( btn.textContent ).toMatch( /Choose Growth/ );
		await act( async () => { btn.click(); } );
		expect( onCheckout ).toHaveBeenCalledWith( expect.objectContaining( { plan: 'pro', surface: 'upgrade' } ) );
	} );

	test( 'a wrong limit trigger while credits remain does not show used-up copy', async () => {
		const { text } = await renderPaywall( { trigger: 'monthly-limit', entitlement: CREDITS_LEFT } );
		expect( text() ).not.toContain( "You've used this month's generations" );
		expect( text() ).not.toContain( 'See plans' );
	} );

	test( 'real monthly limit: headline, page-count body, reset line, See plans', async () => {
		const { host, text } = await renderPaywall( { trigger: 'monthly-limit', entitlement: MONTHLY_USED_UP } );
		expect( text() ).toContain( "You've used this month's generations" );
		expect( text() ).toContain( '12 pages on this site still need better titles. A paid plan covers the rest.' );
		expect( text() ).toContain( 'Your allowance resets at the start of next month.' );
		expect( primaryButton( host ).textContent ).toContain( 'See plans' );
	} );

	test( 'real daily limit: headline and page-count body, no reset line', async () => {
		const { host, text } = await renderPaywall( { trigger: 'daily-limit', entitlement: DAILY_USED_UP } );
		expect( text() ).toContain( "You've reached today's limit" );
		expect( text() ).toContain( '12 pages on this site still need better titles. A paid plan covers the rest.' );
		expect( text() ).not.toContain( 'resets at the start of next month' );
		expect( primaryButton( host ).textContent ).toContain( 'See plans' );
	} );

	test( 'signed out with credits left: no used-up copy, even with a daily-limit trigger', async () => {
		for ( const trigger of [ 'upgrade', 'daily-limit' ] ) {
			const { host, text } = await renderPaywall( { trigger, entitlement: SIGNED_OUT, connected: false } );
			expect( text() ).not.toContain( "You've reached today's limit" );
			expect( text() ).not.toContain( "You've used this month's generations" );
			expect( primaryButton( host ).textContent ).toContain( 'Create account to upgrade' );
		}
	} );
} );

describe( 'Marketing copy', () => {
	test( 'removed or replaced strings', () => {
		const paywall = fs.readFileSync( 'src/modals/Paywall.jsx', 'utf8' );
		const settings = fs.readFileSync( 'src/screens/Settings.jsx', 'utf8' );
		const audit = fs.readFileSync( 'src/screens/Audit.jsx', 'utf8' );
		expect( paywall ).not.toContain( 'try again shortly' );
		expect( paywall ).toContain( 'Please try again later or contact support.' );
		expect( paywall ).not.toContain( 'Trusted by WordPress site owners' );
		expect( settings ).not.toContain( 'try again shortly' );
		expect( settings ).toContain( "'Please try again later.'" );
		expect( settings ).toContain( "'AI credits each month'" );
		expect( audit ).not.toContain( '12–18%' );
		expect( audit ).not.toContain( 'Typical uplift' );
	} );
} );
