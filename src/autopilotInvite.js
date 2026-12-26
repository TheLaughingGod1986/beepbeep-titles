/**
 * One Autopilot line after the first title is applied. Shown once per browser
 * and only while Autopilot is off. Local flag only, nothing is sent anywhere.
 */
import { __ } from '@wordpress/i18n';

export const AUTOPILOT_INVITE_KEY = 'beepti_autopilot_invite_seen';

export const AUTOPILOT_INVITE_LINE = __(
    'Want this on every new post? Autopilot is included in Starter, Growth and Agency.',
    'opptiai-titles'
);
export const AUTOPILOT_INVITE_ACTION = __( 'See Autopilot', 'opptiai-titles' );

/** @param {{getItem:Function}|null} [store] defaults to window.localStorage */
export function autopilotInviteSeen( store = defaultStore() ) {
    try { return !! store && store.getItem( AUTOPILOT_INVITE_KEY ) === '1'; } catch ( e ) { return true; }
}

export function markAutopilotInviteSeen( store = defaultStore() ) {
    try { if ( store ) store.setItem( AUTOPILOT_INVITE_KEY, '1' ); } catch ( e ) { /* ignore */ }
}

/**
 * Show the line when a title was just applied, Autopilot is off, and the
 * line has not been shown before.
 */
export function shouldInviteAutopilot( { successfulCount, autopilotOn, seen } ) {
    return Number( successfulCount ) > 0 && ! autopilotOn && ! seen;
}

function defaultStore() {
    try { return typeof window !== 'undefined' ? window.localStorage : null; } catch ( e ) { return null; }
}
