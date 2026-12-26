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
