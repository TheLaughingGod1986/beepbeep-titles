/**
 * The one pricing-link helper: plugin=titles plus utm params, fixed labels only.
 */
const { pricingParams, pricingSurface, withPricingParams } = require( '../../src/pricing' );

describe( 'pricing params helper', () => {
	test( 'carries plugin and the three utm params', () => {
		expect( pricingParams( 'monthly-limit' ) ).toEqual( {
			plugin: 'titles',
			utm_source: 'wp-plugin',
			utm_medium: 'titles',
			utm_campaign: 'monthly-limit',
		} );
	} );

	test( 'defaults the campaign to upgrade and cleans odd labels', () => {
		expect( pricingParams().utm_campaign ).toBe( 'upgrade' );
		expect( pricingSurface( '' ) ).toBe( 'upgrade' );
		expect( pricingSurface( 'Paywall Modal!' ) ).toBe( 'paywallmodal' );
		expect( pricingSurface( 'a@b.com/https://x' ) ).toBe( 'abcomhttpsx' );
	} );

	test( 'tags oppti.dev links and leaves other hosts alone', () => {
		const out = new URL( withPricingParams( 'https://oppti.dev/pricing', 'settings' ) );
		expect( out.searchParams.get( 'plugin' ) ).toBe( 'titles' );
		expect( out.searchParams.get( 'utm_source' ) ).toBe( 'wp-plugin' );
		expect( out.searchParams.get( 'utm_medium' ) ).toBe( 'titles' );
		expect( out.searchParams.get( 'utm_campaign' ) ).toBe( 'settings' );
		expect( withPricingParams( 'https://example.com/pricing', 'settings' ) ).toBe( 'https://example.com/pricing' );
		expect( withPricingParams( '', 'x' ) ).toBe( '' );
		expect( withPricingParams( 'not a url', 'x' ) ).toBe( 'not a url' );
	} );

	test( 'keeps params already on the link', () => {
		const out = new URL( withPricingParams( 'https://oppti.dev/pricing?utm_campaign=mail&a=1', 'settings' ) );
		expect( out.searchParams.get( 'utm_campaign' ) ).toBe( 'mail' );
		expect( out.searchParams.get( 'a' ) ).toBe( '1' );
		expect( out.searchParams.get( 'plugin' ) ).toBe( 'titles' );
	} );

	test( 'never carries personal data', () => {
		expect( Object.keys( pricingParams( 'x' ) ).sort() ).toEqual( [ 'plugin', 'utm_campaign', 'utm_medium', 'utm_source' ] );
	} );
} );
