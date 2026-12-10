/**
 * Unit tests for the error-code → UI mapping helpers (src/errors.js).
 */

jest.mock( '@wordpress/i18n', () => ( { __: ( s ) => s } ), { virtual: true } );

const {
	paywallTrigger,
	isPaywall,
	errorToast,
	isProviderFailure,
	userFacingGenerationMessage,
	userFacingGenerationRowMessage,
	PROVIDER_UNAVAILABLE_TITLE,
	PROVIDER_UNAVAILABLE_MESSAGE,
	PROVIDER_UNAVAILABLE_RETRY,
} = require( '../../src/errors' );

describe( 'paywallTrigger', () => {
	test( 'DAILY_QUOTA_EXCEEDED maps to the daily-limit paywall', () => {
		expect( paywallTrigger( { code: 'DAILY_QUOTA_EXCEEDED' } ) ).toBe( 'daily-limit' );
	} );

	test( 'QUOTA_EXCEEDED maps to the monthly-limit paywall', () => {
		expect( paywallTrigger( { code: 'QUOTA_EXCEEDED' } ) ).toBe( 'monthly-limit' );
	} );

	test( 'other codes and null are not paywalls', () => {
		expect( paywallTrigger( { code: 'INVALID_LICENSE' } ) ).toBeNull();
		expect( paywallTrigger( { code: 'SOMETHING_ELSE' } ) ).toBeNull();
		expect( paywallTrigger( { code: 'UPSTREAM_RATE_LIMITED' } ) ).toBeNull();
		expect( paywallTrigger( null ) ).toBeNull();
		expect( paywallTrigger( undefined ) ).toBeNull();
	} );
} );

describe( 'isPaywall', () => {
	test( 'true for quota errors', () => {
		expect( isPaywall( { code: 'DAILY_QUOTA_EXCEEDED' } ) ).toBe( true );
		expect( isPaywall( { code: 'QUOTA_EXCEEDED' } ) ).toBe( true );
	} );

	test( 'false for everything else', () => {
		expect( isPaywall( { code: 'RATE_LIMIT_EXCEEDED' } ) ).toBe( false );
		expect( isPaywall( { code: 'UPSTREAM_RATE_LIMITED', status: 503 } ) ).toBe( false );
		expect( isPaywall( null ) ).toBe( false );
	} );
} );

describe( 'isProviderFailure', () => {
	test( 'matches 5xx, UPSTREAM_* and provider_rate_limited', () => {
		expect( isProviderFailure( { code: 'UPSTREAM_RATE_LIMITED', status: 503 } ) ).toBe( true );
		expect( isProviderFailure( { code: 'provider_rate_limited' } ) ).toBe( true );
		expect( isProviderFailure( { errorCode: 'UPSTREAM_GENERATION_ERROR' } ) ).toBe( true );
		expect( isProviderFailure( { code: 'SERVICE_UNAVAILABLE', status: 503 } ) ).toBe( true );
		expect( isProviderFailure( { code: 'API_ERROR', status: 500 } ) ).toBe( true );
		expect( isProviderFailure( { status: 502 } ) ).toBe( true );
	} );

	test( 'does not match the site\'s own plan or user rate limits', () => {
		expect( isProviderFailure( { code: 'QUOTA_EXCEEDED', status: 402 } ) ).toBe( false );
		expect( isProviderFailure( { code: 'DAILY_QUOTA_EXCEEDED' } ) ).toBe( false );
		expect( isProviderFailure( { code: 'RATE_LIMIT_EXCEEDED', status: 429 } ) ).toBe( false );
		expect( isProviderFailure( { code: 'INVALID_LICENSE', status: 401 } ) ).toBe( false );
		expect( isProviderFailure( { code: 'OFFLINE' } ) ).toBe( false );
		expect( isProviderFailure( null ) ).toBe( false );
	} );
} );

describe( 'errorToast', () => {
	test( 'INVALID_LICENSE asks for a license key', () => {
		const toast = errorToast( { code: 'INVALID_LICENSE' } );
		expect( toast.message ).toBe( 'License key needed' );
		expect( toast.tone ).toBe( 'warn' );
	} );

	test( 'RATE_LIMIT_EXCEEDED asks to slow down', () => {
		const toast = errorToast( { code: 'RATE_LIMIT_EXCEEDED' } );
		expect( toast.message ).toBe( 'Too many requests' );
		expect( toast.icon ).toBe( 'info' );
	} );

	test( 'OFFLINE reports the offline state', () => {
		const toast = errorToast( { code: 'OFFLINE' } );
		expect( toast.message ).toBe( 'You appear to be offline' );
	} );

	test( 'unknown codes fall back to a generic toast', () => {
		const toast = errorToast( { code: 'WHO_KNOWS' } );
		expect( toast.message ).toBe( "Couldn't reach the generator" );
		expect( errorToast( null ).message ).toBe( "Couldn't reach the generator" );
	} );

	test( 'provider and 5xx errors use the marketing copy and hide the raw code', () => {
		const toast = errorToast( { code: 'UPSTREAM_RATE_LIMITED', status: 503, message: 'exceeded your current quota' } );
		expect( toast.message ).toBe( PROVIDER_UNAVAILABLE_TITLE );
		expect( toast.sub ).toBe( PROVIDER_UNAVAILABLE_RETRY );
		expect( toast.sub ).toBe( 'Please try again later.' );
		expect( toast.sub ).not.toBe( PROVIDER_UNAVAILABLE_MESSAGE );
		expect( JSON.stringify( toast ) ).not.toMatch( /UPSTREAM_RATE_LIMITED/ );
		expect( JSON.stringify( toast ) ).not.toMatch( /quota/i );
		expect( errorToast( { code: 'provider_rate_limited', status: 503 } ).sub ).toBe( PROVIDER_UNAVAILABLE_RETRY );
		expect( errorToast( { code: 'SERVICE_UNAVAILABLE', status: 503 } ).message ).toBe( PROVIDER_UNAVAILABLE_TITLE );
	} );
} );

describe( 'userFacingGenerationMessage', () => {
	test( 'maps provider failures to the marketing sentence', () => {
		expect( userFacingGenerationMessage( { errorCode: 'UPSTREAM_RATE_LIMITED' } ) ).toBe( PROVIDER_UNAVAILABLE_MESSAGE );
		expect( userFacingGenerationMessage( { code: 'UPSTREAM_RATE_LIMITED' } ) ).not.toMatch( /UPSTREAM_/ );
	} );

	test( 'keeps a human write-failure message and never returns a bare code', () => {
		expect( userFacingGenerationMessage( { error: 'Generation did not complete for this page.', errorCode: 'JOB_FAILED' } ) )
			.toBe( 'Generation did not complete for this page.' );
		expect( userFacingGenerationMessage( { errorCode: 'WRITE_FAILED', error: 'WRITE_FAILED' } ) )
			.toBe( "Couldn't generate. Please try again later." );
	} );
} );

describe( 'userFacingGenerationRowMessage', () => {
	test( 'uses only the retry clause when the provider title is already visible', () => {
		expect( userFacingGenerationRowMessage( { errorCode: 'UPSTREAM_RATE_LIMITED' }, { titleVisible: true } ) )
			.toBe( PROVIDER_UNAVAILABLE_RETRY );
		expect( userFacingGenerationRowMessage( { errorCode: 'UPSTREAM_RATE_LIMITED' }, { titleVisible: true } ) )
			.not.toBe( PROVIDER_UNAVAILABLE_MESSAGE );
	} );

	test( 'keeps the full sentence when the title is not already shown', () => {
		expect( userFacingGenerationRowMessage( { errorCode: 'UPSTREAM_RATE_LIMITED' } ) )
			.toBe( PROVIDER_UNAVAILABLE_MESSAGE );
		expect( userFacingGenerationRowMessage( { errorCode: 'UPSTREAM_RATE_LIMITED' }, { titleVisible: false } ) )
			.toBe( PROVIDER_UNAVAILABLE_MESSAGE );
	} );

	test( 'does not rewrite a license error when the title is visible', () => {
		expect( userFacingGenerationRowMessage(
			{ code: 'INVALID_LICENSE', error: 'A valid license is required for title generation.', status: 401 },
			{ titleVisible: true }
		) ).toBe( 'A valid license is required for title generation.' );
	} );
} );

describe( '429 drawer row copy', () => {
	const { isRateLimitError, RATE_LIMIT_TITLE } = require( '../../src/errors' );

	test( 'a 429 uses the plugin copy, never the backend wait-time text', () => {
		const err = { errorCode: 'RATE_LIMIT_EXCEEDED', error: 'Please wait a few minutes before trying again.' };
		expect( isRateLimitError( err ) ).toBe( true );
		expect( RATE_LIMIT_TITLE ).toBe( 'Too many requests' );
		expect( userFacingGenerationRowMessage( err ) ).toBe( 'Too many requests right now. Please try again later.' );
		expect( userFacingGenerationMessage( { code: 'RATE_LIMIT_EXCEEDED', status: 429, message: 'Please wait a few minutes.' } ) ).not.toMatch( /minute/ );
	} );

	test( 'provider 503 UPSTREAM_RATE_LIMITED is not the 429 copy', () => {
		expect( isRateLimitError( { errorCode: 'UPSTREAM_RATE_LIMITED', status: 503 } ) ).toBe( false );
		expect( isRateLimitError( { status: 'failed' } ) ).toBe( false );
	} );
} );
