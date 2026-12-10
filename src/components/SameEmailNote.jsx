import { __ } from '@wordpress/i18n';

export const SAME_EMAIL_LINE = __( 'Use the same email as your OpptiAI account so your plan connects.', 'opptiai-titles' );

/** One muted line placed beside an upgrade button or in the paywall. */
export const SameEmailNote = ( { style } ) => (
    <p data-beepti-same-email="" style={ { fontSize: 12, color: 'var(--text-3)', lineHeight: 1.45, margin: '6px 0 0', ...style } }>
        { SAME_EMAIL_LINE }
    </p>
);
