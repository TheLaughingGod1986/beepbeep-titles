/**
 * Provider-outage UI in the generation drawer: no raw codes, no success
 * copy when nothing succeeded, and mixed batches count only real successes.
 */
import { createRoot } from 'react-dom/client';
import { act } from 'react';

jest.mock( '@wordpress/i18n', () => ( { __: ( s ) => s } ), { virtual: true } );
jest.mock( '../../src/api', () => {
	const actual = jest.requireActual( '../../src/api' );
	return {
		...actual,
		generateSingle: jest.fn(),
		submitJob: jest.fn(),
		pollJob: jest.fn(),
		updatePage: jest.fn(),
	};
} );

const api = require( '../../src/api' );
const { GenerationDrawer } = require( '../../src/modals/GenerationDrawer' );
const { PROVIDER_UNAVAILABLE_TITLE, PROVIDER_UNAVAILABLE_MESSAGE, PROVIDER_UNAVAILABLE_RETRY } = require( '../../src/errors' );

global.IS_REACT_ACT_ENVIRONMENT = true;

const pages = [
	{ id: 1, title: 'Home', url: '/', section: 'Pages' },
	{ id: 2, title: 'About', url: '/about', section: 'Pages' },
	{ id: 3, title: 'Blog', url: '/blog', section: 'Posts' },
];

async function renderDrawer( { pages: drawerPages, onToast = jest.fn() } = {} ) {
	const host = document.createElement( 'div' );
	document.body.appendChild( host );
	const root = createRoot( host );
	const props = { onClose: jest.fn(), onComplete: jest.fn(), onPaywall: jest.fn(), onNeedsAccount: jest.fn(), onToast, onApiError: jest.fn() };
	await act( async () => {
		root.render( <GenerationDrawer open pages={ drawerPages } { ...props }/> );
	} );
	await act( async () => {
		await Promise.resolve();
		await Promise.resolve();
	} );
	return { host, root, props };
}

beforeEach( () => {
	api.generateSingle.mockReset();
	api.submitJob.mockReset();
	api.pollJob.mockReset();
} );

describe( 'provider failure state', () => {
	test( 'a single 503 shows the marketing copy and never the raw code', async () => {
		api.generateSingle.mockRejectedValue(
			new api.ApiError( 'exceeded your current quota', { code: 'UPSTREAM_RATE_LIMITED', status: 503 } )
		);
		const { host, root, props } = await renderDrawer( { pages: [ pages[ 0 ] ] } );
		const text = host.textContent;

		expect( text ).toContain( PROVIDER_UNAVAILABLE_TITLE );
		expect( text ).toContain( PROVIDER_UNAVAILABLE_RETRY );
		expect( text ).not.toContain( PROVIDER_UNAVAILABLE_MESSAGE );
		expect( text ).not.toMatch( /UPSTREAM_RATE_LIMITED/ );
		expect( text ).not.toMatch( /quota/i );
		expect( text ).not.toContain( 'All missing' );
		expect( text ).not.toContain( 'pages processed' );
		expect( text ).not.toContain( 'No pages improved' );
		expect( text ).not.toContain( 'streak extended' );
		expect( text ).not.toContain( 'succeeded' );
		expect( host.querySelector( '.gen-check' ) ).toBeNull();
		expect( props.onToast ).toHaveBeenCalledWith(
			expect.objectContaining( {
				message: PROVIDER_UNAVAILABLE_TITLE,
				sub: PROVIDER_UNAVAILABLE_RETRY,
			} )
		);
		expect( JSON.stringify( props.onToast.mock.calls ) ).not.toMatch( /UPSTREAM_RATE_LIMITED/ );

		act( () => root.unmount() );
		host.remove();
	} );

	test( 'when every item in a batch fails, there is one calm message and no success ticks', async () => {
		api.submitJob.mockResolvedValue( { jobId: 'job-1' } );
		api.pollJob.mockResolvedValue( {
			status: 'failed',
			items: pages.map( ( page ) => ( {
				wp_post_id: page.id,
				status: 'failed',
				errorCode: 'UPSTREAM_RATE_LIMITED',
			} ) ),
		} );
		const { host, root } = await renderDrawer( { pages } );
		const text = host.textContent;

		expect( text ).toContain( PROVIDER_UNAVAILABLE_TITLE );
		expect( text ).toContain( PROVIDER_UNAVAILABLE_RETRY );
		expect( text ).not.toContain( PROVIDER_UNAVAILABLE_MESSAGE );
		expect( text ).not.toMatch( /UPSTREAM_RATE_LIMITED/ );
		expect( text ).not.toContain( '3 pages processed' );
		expect( text ).not.toContain( 'Pass complete' );
		expect( text ).not.toContain( '0 succeeded' );
		expect( text ).not.toContain( 'streak extended' );
		expect( host.querySelector( '.gen-check' ) ).toBeNull();

		act( () => root.unmount() );
		host.remove();
	} );

	test( 'a mixed batch counts only real successes and hides the raw code on failures', async () => {
		api.submitJob.mockResolvedValue( { jobId: 'job-2' } );
		api.pollJob.mockResolvedValue( {
			status: 'failed',
			items: [
				{ wp_post_id: 1, status: 'completed', title: 'Home | Site', meta: 'Welcome.' },
				{ wp_post_id: 2, status: 'failed', errorCode: 'UPSTREAM_RATE_LIMITED' },
				{ wp_post_id: 3, status: 'failed', errorCode: 'UPSTREAM_RATE_LIMITED' },
			],
		} );
		const { host, root } = await renderDrawer( { pages } );
		const text = host.textContent;

		expect( text ).toContain( '1 of 3 pages improved' );
		expect( text ).toContain( '1 succeeded' );
		expect( text ).not.toMatch( /UPSTREAM_RATE_LIMITED/ );
		expect( text ).toContain( PROVIDER_UNAVAILABLE_MESSAGE );
		expect( host.querySelectorAll( '.gen-check' ) ).toHaveLength( 1 );

		act( () => root.unmount() );
		host.remove();
	} );

	test( 'a signed-in 401 license error keeps the 1.0.32 heading, row and toast', async () => {
		api.generateSingle.mockRejectedValue(
			new api.ApiError( 'A valid license is required for title generation.', { code: 'INVALID_LICENSE', status: 401 } )
		);
		const { host, root, props } = await renderDrawer( { pages: [ pages[ 0 ] ] } );
		const text = host.textContent;

		expect( text ).toContain( 'Generation failed' );
		expect( text ).toContain( 'No pages improved' );
		expect( text ).toContain( 'A valid license is required for title generation.' );
		expect( text ).toContain( '0 succeeded' );
		expect( text ).toContain( '1 needs retry' );
		expect( text ).not.toContain( PROVIDER_UNAVAILABLE_TITLE );
		expect( text ).not.toContain( PROVIDER_UNAVAILABLE_MESSAGE );
		expect( props.onToast ).toHaveBeenCalledWith(
			expect.objectContaining( {
				message: 'License key needed',
				sub: 'Add your OpptiAI license in Settings.',
			} )
		);
		expect( props.onPaywall ).not.toHaveBeenCalled();

		act( () => root.unmount() );
		host.remove();
	} );

	test( 'an all-failed bulk of license errors keeps the 1.0.32 heading', async () => {
		api.submitJob.mockResolvedValue( { jobId: 'job-401' } );
		api.pollJob.mockResolvedValue( {
			status: 'failed',
			items: pages.map( ( page ) => ( {
				wp_post_id: page.id,
				status: 'failed',
				errorCode: 'INVALID_LICENSE',
				error: 'A valid license is required for title generation.',
			} ) ),
		} );
		const { host, root, props } = await renderDrawer( { pages } );
		const text = host.textContent;

		expect( text ).toContain( 'Generation failed' );
		expect( text ).toContain( 'No pages improved' );
		expect( text ).toContain( 'A valid license is required for title generation.' );
		expect( text ).toContain( '0 succeeded' );
		expect( text ).toContain( '3 need retry' );
		expect( text ).not.toContain( PROVIDER_UNAVAILABLE_TITLE );
		expect( text ).not.toContain( PROVIDER_UNAVAILABLE_MESSAGE );
		expect( props.onPaywall ).not.toHaveBeenCalled();

		act( () => root.unmount() );
		host.remove();
	} );

	test( 'mixed failure reasons do not use the provider heading', async () => {
		api.submitJob.mockResolvedValue( { jobId: 'job-mix' } );
		api.pollJob.mockResolvedValue( {
			status: 'failed',
			items: [
				{ wp_post_id: 1, status: 'failed', errorCode: 'INVALID_LICENSE', error: 'A valid license is required for title generation.' },
				{ wp_post_id: 2, status: 'failed', errorCode: 'UPSTREAM_RATE_LIMITED' },
				{ wp_post_id: 3, status: 'failed', errorCode: 'UPSTREAM_RATE_LIMITED' },
			],
		} );
		const { host, root } = await renderDrawer( { pages } );
		const text = host.textContent;

		expect( text ).toContain( 'Generation failed' );
		expect( text ).toContain( 'No pages improved' );
		expect( text ).toContain( 'A valid license is required for title generation.' );
		expect( text ).toContain( PROVIDER_UNAVAILABLE_MESSAGE );
		expect( text ).toContain( '0 succeeded' );

		act( () => root.unmount() );
		host.remove();
	} );
} );
