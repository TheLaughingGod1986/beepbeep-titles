// Only a zoned backend timestamp can support a dated reminder. Ignore
// ambiguous date-only strings and invalid dates that Date.parse rolls over.
export function creditReset( quota, now = Date.now() ) {
    if ( ! quota || quota.connected === false || quota.success === false || quota.is_trial || quota.plan === 'trial' ) {
        return null;
    }
    const raw = quota.reset_date;
    const match = typeof raw === 'string' && /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.exec( raw );
    const reset = match ? Date.parse( raw ) : NaN;
    if ( ! match || ! ( reset > now ) || new Date( match[1] ).toISOString().slice( 0, 10 ) !== match[1] ) {
        return null;
    }
    const iso = new Date( reset ).toISOString();
    const date = new Date( reset ).toLocaleDateString( undefined, {
        timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric',
    } );

    // One optional display alarm at 09:00 UTC or the reset itself if later.
    // Both plugins use the same UID for the same shared wallet reset instant.
    const stamp = ( time ) => new Date( time ).toISOString().slice( 0, 19 ).replace( /[-:]/g, '' ) + 'Z';
    const start = Math.max( Math.ceil( reset / 1000 ) * 1000, Date.parse( iso.slice( 0, 10 ) + 'T09:00:00Z' ) );
    const event = [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OpptiAI//Credits//EN',
        'BEGIN:VEVENT', 'UID:credits-' + stamp( reset ) + '@oppti.dev',
        'DTSTAMP:' + stamp( now ), 'DTSTART:' + stamp( start ), 'DURATION:PT5M',
        'TRANSP:TRANSPARENT', 'SUMMARY:Check OpptiAI credits',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0S',
        'DESCRIPTION:Check OpptiAI credits', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
    ].join( '\r\n' );
    return {
        timestamp: Math.floor( reset / 1000 ),
        label: date + ' ' + iso.slice( 11, 16 ) + ' UTC',
        href: 'data:text/calendar;charset=utf-8,' + encodeURIComponent( event ),
    };
}
