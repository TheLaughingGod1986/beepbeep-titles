/**
 * 429 in the generation drawer row: plugin copy only (title + body), never
 * the backend's wait-time text.
 */
import { createRoot } from 'react-dom/client';
import { act } from 'react';

jest.mock( '../../src/api', () => {
	const actual = jest.requireActual( '../../src/api' );
	return { ...actual, generateSingle: jest.fn(), submitJob: jest.fn(), pollJob: jest.fn(), updatePage: jest.fn() };
} );

const api = require( '../../src/api' );
const { GenerationDrawer } = require( '../../src/modals/GenerationDrawer' );

global.IS_REACT_ACT_ENVIRONMENT = true;

test( 'a 429 row shows "Too many requests" and the plugin body, not the backend text', async () => {
	api.generateSingle.mockRejectedValue(
		new api.ApiError( 'Please wait a few minutes before trying again.', { code: 'RATE_LIMIT_EXCEEDED', status: 429 } )
	);
	const host = document.createElement( 'div' );
	document.body.appendChild( host );
	const root = createRoot( host );
	await act( async () => {
		root.render( <GenerationDrawer open pages={ [ { id: 1, title: 'Home', url: '/', section: 'Pages' } ] } onClose={ jest.fn() } onComplete={ jest.fn() } onPaywall={ jest.fn() } onNeedsAccount={ jest.fn() } onToast={ jest.fn() } onApiError={ jest.fn() }/> );
	} );
	await act( async () => {
		await Promise.resolve();
		await Promise.resolve();
	} );
	const text = host.textContent;
	expect( text ).toContain( 'Too many requests' );
	expect( text ).toContain( 'Too many requests right now. Please try again later.' );
	expect( text ).not.toMatch( /few minutes/ );
	act( () => root.unmount() );
} );
