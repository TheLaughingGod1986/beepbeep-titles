/**
 * Exercise the real first-run wizard, including the scope and failure paths.
 * All health checks are mocked; no credits, post edits, or backend calls occur.
 */
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { Onboarding } from '../../src/modals/Onboarding';

jest.mock( '@wordpress/i18n', () => ( { __: ( s ) => s } ), { virtual: true } );

global.IS_REACT_ACT_ENVIRONMENT = true;

const health = { health: { average_score: 73, issues_found: 4, items_scanned: 3 } };
let host, root, props;

async function click(label) {
    const button = Array.from( host.querySelectorAll( 'button' ) ).find( b => b.textContent.trim() === label );
    expect( button ).toBeDefined();
    await act( async () => { button.click(); } );
}
function button(label) {
    return Array.from( host.querySelectorAll( 'button' ) ).find( b => b.textContent.trim() === label );
}
function checkbox(label) {
    const row = Array.from( host.querySelectorAll( 'label' ) ).find( l => l.textContent.trim() === label );
    return row.querySelector( 'input' );
}
async function toggle(label) {
    await act( async () => { checkbox( label ).click(); } );
}
async function goToScan() {
    await click( "Let's go" );
    await click( 'Continue' );
}

beforeEach( async () => {
    host = document.createElement( 'div' );
    document.body.appendChild( host );
    root = createRoot( host );
    props = {
        open: true,
        onClose: jest.fn(),
        onComplete: jest.fn().mockResolvedValue( undefined ),
        onSaveScanScope: jest.fn().mockResolvedValue( undefined ),
        onScan: jest.fn().mockResolvedValue( health ),
        availablePostTypes: [{ slug: 'post', label: 'Posts' }, { slug: 'page', label: 'Pages' }, { slug: 'product', label: 'Products' }],
    };
    await act( async () => { root.render( <Onboarding {...props}/> ); } );
} );

afterEach( () => {
    act( () => root.unmount() );
    host.remove();
} );

test( 'all selected by default, unchecking one retains the other types', async () => {
    await click( "Let's go" );
    expect( checkbox( 'Posts' ).checked ).toBe( true );
    expect( checkbox( 'Pages' ).checked ).toBe( true );
    expect( checkbox( 'Products' ).checked ).toBe( true );
    await toggle( 'Products' );
    expect( checkbox( 'Products' ).checked ).toBe( false );
    expect( checkbox( 'Pages' ).checked ).toBe( true );
    expect( checkbox( 'Posts' ).checked ).toBe( true );
    await click( 'Continue' );
    await click( 'Run My Free Health Check' );
    expect( props.onSaveScanScope ).toHaveBeenCalledWith( ['post', 'page'] );
    expect( props.onScan ).toHaveBeenCalledTimes( 1 );
    expect( host.textContent ).toContain( 'Your site score is 73' );
    expect( host.textContent ).toContain( '4 optimisation opportunities across 3 pages' );
    await click( 'View Recommendations' );
    expect( props.onComplete ).toHaveBeenCalledTimes( 1 );
} );

test( 'empty explicit selection cannot accidentally scan everything', async () => {
    await click( "Let's go" );
    await toggle( 'Posts' );
    await toggle( 'Pages' );
    await toggle( 'Products' );
    expect( button( 'Continue' ).disabled ).toBe( true );
    expect( host.textContent ).toContain( 'Select at least one content type' );
    expect( props.onScan ).not.toHaveBeenCalled();
    await toggle( 'Pages' );
    expect( button( 'Continue' ).disabled ).toBe( false );
    await click( 'Continue' );
    await click( 'Run My Free Health Check' );
    expect( props.onSaveScanScope ).toHaveBeenCalledWith( ['page'] );
} );

test( 'whole-site selection persists the existing all-types representation', async () => {
    await goToScan();
    await click( 'Run My Free Health Check' );
    expect( props.onSaveScanScope ).toHaveBeenCalledWith( [] );
} );

test( 'scope persistence failure stops the scan rather than silently scanning all content', async () => {
    props.onSaveScanScope.mockRejectedValueOnce( new Error( 'offline' ) );
    await goToScan();
    await click( 'Run My Free Health Check' );
    expect( host.querySelector( '[role="alert"]' ).textContent ).toContain( 'could not save your scan choices' );
    expect( props.onScan ).not.toHaveBeenCalled();
    expect( host.textContent ).not.toContain( 'Your site score' );
    await click( 'Try health check again' );
    expect( props.onScan ).toHaveBeenCalledTimes( 1 );
    expect( host.textContent ).toContain( 'Your site score is 73' );
} );

test( 'failed and malformed scans do not open a fake healthy result; retry can recover', async () => {
    props.onScan.mockRejectedValueOnce( new Error( 'offline' ) ).mockResolvedValueOnce( { health: {} } );
    await goToScan();
    await click( 'Run My Free Health Check' );
    expect( host.querySelector( '[role="alert"]' ).textContent ).toContain( 'could not complete the health check' );
    expect( host.textContent ).not.toContain( 'Your site score' );
    await click( 'Try health check again' );
    expect( host.textContent ).not.toContain( 'Your site score' );
    await click( 'Try health check again' );
    expect( host.textContent ).toContain( 'Your site score is 73' );
} );

test( 'zero scanned pages has an honest empty state with a scope recovery action', async () => {
    props.onScan.mockResolvedValueOnce( { health: { average_score: 0, issues_found: 0, items_scanned: 0 } } );
    await goToScan();
    await click( 'Run My Free Health Check' );
    expect( host.textContent ).toContain( 'No published content found' );
    expect( host.textContent ).not.toContain( 'Your site score' );
    expect( host.textContent ).not.toContain( 'Nothing needs attention' );
    await click( 'Change scan scope' );
    expect( host.textContent ).toContain( 'Choose what to scan' );
} );

test( 'settings completion failure shows retry or an explicit exit', async () => {
    props.onComplete.mockRejectedValueOnce( new Error( 'offline' ) );
    await goToScan();
    await click( 'Run My Free Health Check' );
    await click( 'View Recommendations' );
    expect( host.querySelector( '[role="alert"]' ).textContent ).toContain( 'could not save your setup' );
    expect( props.onClose ).not.toHaveBeenCalled();
    await click( 'Continue without saving' );
    expect( props.onClose ).toHaveBeenCalledTimes( 1 );
} );

test( 'welcome screen can be deferred without marking onboarding complete', async () => {
    await click( 'Set up later' );
    expect( props.onClose ).toHaveBeenCalledTimes( 1 );
    expect( props.onComplete ).not.toHaveBeenCalled();
    expect( props.onScan ).not.toHaveBeenCalled();
} );
