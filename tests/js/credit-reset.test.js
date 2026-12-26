import { creditReset } from '../../src/creditReset';

const now = Date.parse( '2026-12-26T12:00:00Z' );
test.each( [ null, false, {}, 42, '', '2027-01-01', '2027-01-01T00:00:00', '2027-02-29T00:00:00Z',
    '2026-12-26T12:00:00Z', '2026-10-01T00:00:00Z', '2027-01-01T00:00:00Z\r\nURL:test' ] )(
    'no ambiguous or expired reminder for %p', ( reset_date ) => {
        expect( creditReset( { reset_date }, now ) ).toBeNull();
    }
);
test( 'shared wallet date and one private calendar event use UTC', () => {
    const quota = { reset_date: '2026-12-31T22:00:00.000-02:00', email: 'private@example.test', site: 'example.test' };
    const reset = creditReset( quota, now );
    const event = decodeURIComponent( reset.href.split( ',' )[1] );
    expect( reset.label ).toContain( '00:00 UTC' );
    expect( event ).toContain( 'UID:credits-20270101T000000Z@oppti.dev\r\n' );
    expect( event ).toContain( 'DTSTART:20270101T090000Z\r\n' );
    expect( event ).not.toMatch( /example|RRULE|ATTENDEE|ORGANIZER|URL:/ );
    expect( creditReset( { ...quota, connected: false }, now ) ).toBeNull();
    expect( creditReset( { ...quota, is_trial: true }, now ) ).toBeNull();
} );
test( 'a later reset never triggers an early alarm', () => {
    const reset = creditReset( { reset_date: '2027-01-07T18:27:53.123456Z' }, now );
    expect( decodeURIComponent( reset.href ) ).toContain( 'DTSTART:20270107T182754Z' );
} );
