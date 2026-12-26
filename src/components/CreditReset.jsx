import { __, sprintf } from '@wordpress/i18n';
import { creditReset } from '../creditReset';

export function CreditReset( { quota, fallback = '', onUpgrade } ) {
    const reset = creditReset( quota );
    if ( ! reset && ! fallback && ! onUpgrade ) return null;
    return (
        <p style={{ margin: '0 0 16px', color: 'var(--text-2)', fontSize: 13, lineHeight: 1.6 }}>
            {reset ? sprintf(
                /* translators: %s: next monthly credit reset date and time in UTC. */
                __( 'Monthly credits reset on %s.', 'opptiai-titles' ), reset.label
            ) : fallback}
            {reset && <> <a href={reset.href} download="opptiai-credits.ics">
                {__( 'Download calendar reminder (.ics)', 'opptiai-titles' )}
            </a></>}
            {onUpgrade && <> <button type="button" className="button-link" onClick={onUpgrade}>
                {__( 'See plans', 'opptiai-titles' )}
            </button></>}
        </p>
    );
}

export function ReminderForm( { quota } ) {
    const controls = window.beeptiAdminData?.creditReminder;
    if ( ! controls ) return null;
    const reset = creditReset( quota );
    const pending = Number( controls.pending ) > 0;
    if ( ! pending && ! reset ) return null;
    return (
        <form action={controls.url} method="post" style={{ marginBottom: 16 }}>
            <input type="hidden" name="action" value={controls.action}/>
            <input type="hidden" name="_wpnonce" value={controls.nonce}/>
            <input type="hidden" name="reset" value={reset?.timestamp || 0}/>
            <button type="submit" name="choice" value={pending ? 'cancel' : 'schedule'} className="button">
                {pending
                    ? __( 'Cancel email reminder', 'opptiai-titles' )
                    : __( 'Email me once at the next reset', 'opptiai-titles' )}
            </button>
            <p className="description">
                {pending
                    ? __( 'One reminder is scheduled for your WordPress profile email.', 'opptiai-titles' )
                    : __( 'This site will send one reminder to your WordPress profile email using WP-Cron. Delivery may be delayed on quiet sites.', 'opptiai-titles' )}
            </p>
        </form>
    );
}
