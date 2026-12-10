import { PLAN_PENDING_LINE, PLAN_CONFIRMED_LINE } from '../planPending';
import { Icon } from '../ui';

/**
 * Plan state after checkout. Pending until the quota response confirms the
 * plan, then confirmed. Never claims the plan is active before that.
 */
export const PlanPendingNotice = ( { status, onDismiss } ) => {
    if ( status !== 'pending' && status !== 'confirmed' ) return null;
    const pending = status === 'pending';
    return (
        <div
            role="status"
            data-beepti-plan-state={ status }
            style={ {
                display: 'flex', alignItems: 'flex-start', gap: 10,
                margin: '0 0 14px', padding: '11px 14px', borderRadius: 'var(--r-md, 10px)',
                background: pending ? 'var(--warn-soft)' : 'var(--ok-soft)',
                border: `1px solid ${ pending ? 'var(--warn-border)' : 'var(--ok-border)' }`,
                color: pending ? 'var(--warn-ink)' : 'var(--ok-ink)',
                fontSize: 13, lineHeight: 1.45,
            } }
        >
            <Icon name={ pending ? 'info' : 'check' } size={15} style={ { flexShrink: 0, marginTop: 1 } }/>
            <span style={ { flex: 1 } }>{ pending ? PLAN_PENDING_LINE : PLAN_CONFIRMED_LINE }</span>
            { onDismiss && (
                <button type="button" onClick={ onDismiss } aria-label="Dismiss" style={ { background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0, lineHeight: 0 } }>
                    <Icon name="x" size={14}/>
                </button>
            ) }
        </div>
    );
};
