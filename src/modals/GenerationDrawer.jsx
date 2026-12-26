import { useState, useEffect, useRef } from 'react';
import { Icon, Button, Progress, PageAvatar } from '../components';
import { generateSingle, submitJob, updatePage } from '../api';
import { pollUntilComplete } from '../jobs';
import { isPaywall, needsAccount, errorToast, isProviderFailure, userFacingGenerationRowMessage, isRateLimitError, RATE_LIMIT_TITLE, RATE_LIMIT_MESSAGE, PROVIDER_UNAVAILABLE_TITLE, PROVIDER_UNAVAILABLE_RETRY } from '../errors';
import { contentSubtitle } from '../contentType';
import { __ } from '@wordpress/i18n';
import { internalLinkingNextAudit } from '../quota';
import { AUTOPILOT_INVITE_LINE, AUTOPILOT_INVITE_ACTION, autopilotInviteSeen, markAutopilotInviteSeen, shouldInviteAutopilot } from '../autopilotInvite';

/* ── Generation drawer ─────────────────────────────────────────────── */
const ASSISTANT_PHRASES = [
    'Reading page content…',
    'Identifying core topic…',
    'Pulling keywords from H1 & body…',
    'Drafting title tag…',
    'Writing meta description…',
    'Trimming to character budget…',
];

const useRotatingPhrase = ( phrases, intervalMs = 1100, active = true ) => {
    const [i, setI] = useState( 0 );
    useEffect( () => {
        if ( !active ) return;
        const reduced = window.matchMedia && window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
        if ( reduced ) return;
        const t = setInterval( () => setI( x => ( x + 1 ) % phrases.length ), intervalMs );
        return () => clearInterval( t );
    }, [phrases, intervalMs, active] );
    return phrases[i];
};

/**
 * Build a drawer result row from a poll item, enriching display fields from
 * the originally-submitted page when the backend item omits them.
 */
const itemToResult = ( item, pageById ) => {
    const postId = item.wp_post_id ?? ( /^\d+$/.test( String( item.id ) ) ? Number( item.id ) : null );
    const page   = postId != null ? pageById.get( postId ) : null;
    return {
        key:       postId ?? item.id ?? Math.random().toString( 36 ).slice( 2 ),
        postId,
        url:       item.url ?? page?.url ?? '',
        section:   item.section ?? page?.section ?? '',
        type:      page?.type ?? item.type ?? 'page',
        hue:       page?.hue ?? ( ( ( postId || 0 ) * 47 ) % 360 ),
        status:    item.status === 'failed' ? 'failed' : 'completed',
        title:     item.title ?? '',
        meta:      item.meta ?? '',
        error:     item.error ?? '',
        errorCode: item.errorCode ?? item.error_code ?? '',
    };
};

/**
 * Coalesce remounts (Strict Mode, pages-array identity churn) onto one in-flight
 * request so we don't submit two bulk jobs / two single generates for the same
 * pages and double-write Latest Improvements.
 */
const inflightSingles = new Map(); // postId → Promise
const inflightBulks   = new Map(); // pagesKey → Promise

const startSingle = ( postId ) => {
    let p = inflightSingles.get( postId );
    if ( ! p ) {
        p = generateSingle( { postId } ).finally( () => {
            if ( inflightSingles.get( postId ) === p ) inflightSingles.delete( postId );
        } );
        inflightSingles.set( postId, p );
    }
    return p;
};

const startBulkJob = ( key, postIds ) => {
    let p = inflightBulks.get( key );
    if ( ! p ) {
        p = submitJob( postIds ).catch( ( err ) => {
            // Allow a retry after a failed submit for the same pages.
            if ( inflightBulks.get( key ) === p ) inflightBulks.delete( key );
            throw err;
        } );
        inflightBulks.set( key, p );
    }
    return p;
};

export const GenerationDrawer = ({ open, pages, onClose, onComplete, onPaywall, onNeedsAccount, onApiError, onEntitlement, onToast, internalLinkingCompanion, autopilotInviteAllowed = false, onAutopilot }) => {
    const [phase, setPhase]     = useState( 'idle' ); // idle | thinking | done
    const [results, setResults] = useState( [] );
    const pagesKey = ( pages || [] ).map( ( p ) => p.id ).join( ',' );
    // One Autopilot line after the first applied title: read the local "seen"
    // flag each time the drawer opens, and set it once the line has shown.
    const [inviteSeen, setInviteSeen] = useState( true );
    useEffect( () => { if ( open ) setInviteSeen( autopilotInviteSeen() ); }, [open] );
    const showAutopilotInvite = phase === 'done' && shouldInviteAutopilot( {
        successfulCount: results.filter( ( r ) => r.status === 'completed' ).length,
        autopilotOn: ! autopilotInviteAllowed,
        seen: inviteSeen,
    } );
    useEffect( () => { if ( showAutopilotInvite ) markAutopilotInviteSeen(); }, [showAutopilotInvite] );

    useEffect( () => {
        if ( !open ) {
            setPhase( 'idle' );
            setResults( [] );
            // Drop coalesced bulk jobs so a later open can submit fresh.
            // Clear the whole map — only one drawer runs at a time, and
            // pages may already be null (pagesKey '') when closing.
            inflightBulks.clear();
            return;
        }
        if ( !pages || pages.length === 0 ) return;

        const controller = new AbortController();
        const pageById   = new Map( pages.map( p => [ p.id, p ] ) );
        const pagesSnap  = pages; // stable for this run — ignore identity churn on `pages`
        const pushResult = ( r ) => setResults( prev => {
            if ( prev.some( x => x.key === r.key ) ) return prev;
            return [ ...prev, r ];
        } );

        const run = async () => {
            setPhase( 'thinking' );
            setResults( [] );

            try {
                if ( pagesSnap.length === 1 ) {
                    // ── Single page → /generate ──
                    const pg  = pagesSnap[0];
                    const res = await startSingle( pg.id );
                    if ( controller.signal.aborted ) return;
                    pushResult( {
                        key: pg.id, postId: pg.id, url: pg.url, section: pg.section, type: pg.type,
                        hue: pg.hue ?? 220, status: 'completed',
                        title: res.title ?? '', meta: res.meta ?? '',
                    } );
                    onEntitlement?.( res.entitlement_state );
                } else {
                    // ── Bulk → /jobs + poll ──
                    const job = await startBulkJob( pagesKey, pagesSnap.map( p => p.id ) );
                    if ( controller.signal.aborted ) return;
                    const terminalJob = await pollUntilComplete( job.jobId, {
                        signal: controller.signal,
                        onItem: ( item ) => pushResult( itemToResult( item, pageById ) ),
                    } );
                    if ( controller.signal.aborted ) return;
                    if ( terminalJob.status === 'failed' ) {
                        const resolvedIds = new Set(
                            ( terminalJob.items || [] )
                                .map( item => item.wp_post_id ?? ( /^\d+$/.test( String( item.id ) ) ? Number( item.id ) : null ) )
                                .filter( id => id != null )
                        );
                        pagesSnap.filter( page => !resolvedIds.has( page.id ) ).forEach( page => {
                            pushResult( {
                                key: page.id, postId: page.id, url: page.url, section: page.section, type: page.type,
                                hue: page.hue ?? 220, status: 'failed',
                                errorCode: 'JOB_FAILED', error: 'Generation did not complete for this page.',
                            } );
                        } );
                    }
                }
                if ( !controller.signal.aborted ) setPhase( 'done' );
            } catch ( err ) {
                if ( controller.signal.aborted || err?.name === 'AbortError' ) return;
                if ( needsAccount( err ) && onNeedsAccount ) {
                    // Guest first result not available (or used up): ask for an
                    // account and keep the picked page for after connect.
                    onClose();
                    onNeedsAccount( pagesSnap[0] || null, err );
                    return;
                }
                if ( isPaywall( err ) ) {
                    onClose();
                    onPaywall?.(
                        err.code === 'DAILY_QUOTA_EXCEEDED' ? 'daily-limit' : 'monthly-limit',
                        err.entitlement_state,
                        err
                    );
                    return;
                }
                // Non-paywall failure: surface a toast and mark any page that
                // does not already have a result as failed. pushResult skips
                // keys already present, so real successes are kept.
                onToast?.( errorToast( err ) );
                pagesSnap.forEach( ( pg ) => {
                    pushResult( {
                        key: pg.id, postId: pg.id, url: pg.url, section: pg.section, type: pg.type,
                        hue: pg.hue ?? 220, status: 'failed',
                        errorCode: err?.code || '', error: err?.message || '',
                    } );
                } );
                setPhase( 'done' );
            }
        };

        run();
        return () => controller.abort();
        // pagesKey (ids) — not `pages` — so a new array identity for the same
        // ids does not restart generation and double-write activity rows.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
    }, [open, pagesKey] );

    useEffect( () => {
        if ( !open ) return;
        const onKey = ( e ) => { if ( e.key === 'Escape' ) onClose(); };
        window.addEventListener( 'keydown', onKey );
        return () => window.removeEventListener( 'keydown', onKey );
    }, [open, onClose] );

    if ( !open || !pages ) return null;

    const total      = pages.length;
    const done       = results.length;
    const allDone    = phase === 'done';
    const successfulCount = results.filter( r => r.status === 'completed' ).length;
    const failedCount = results.filter( r => r.status === 'failed' ).length;
    const hasFailures = allDone && failedCount > 0;
    const noneSucceeded = allDone && successfulCount === 0;
    // Provider headline/footer only when every failure is a provider
    // failure. A 401 license error, or a mix of reasons, keeps the
    // 1.0.32 "No pages improved" heading.
    const providerOutage = noneSucceeded
        && results.length > 0
        && results.every( ( r ) => r.status === 'failed' && isProviderFailure( r ) );
    const revealedIds = new Set( results.map( r => r.postId ) );
    const upcoming   = !allDone ? pages.find( p => !revealedIds.has( p.id ) ) : null;

    const headlinePrimary = allDone
        ? providerOutage
            ? PROVIDER_UNAVAILABLE_TITLE
            : noneSucceeded
                ? 'No pages improved'
                : hasFailures
                    ? `${successfulCount} of ${total} pages improved`
                    : `${successfulCount} page${successfulCount === 1 ? '' : 's'} processed`
        : `${done} of ${total} complete`;

    const completionLabel = providerOutage
        ? ''
        : noneSucceeded
            ? 'Generation failed'
            : hasFailures
                ? 'Completed with issues'
                : 'Pass complete';

    const remaining = total - done;
    const footerStatus = allDone
        ? 'Title & meta descriptions are live in your site.'
        : remaining === 1 ? 'Wrapping up the last page…'
        : done === 0 ? 'Working through today\'s pages…'
        : `${remaining} page${remaining === 1 ? '' : 's'} to go`;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="OpptiAI Titles assistant"
            style={{
                position: 'fixed', inset: 0, zIndex: 1000,
                background: 'rgba(15,23,42,0.22)',
                backdropFilter: 'blur(1.5px)',
                display: 'flex', justifyContent: 'flex-end',
                animation: 'beepti-fade-in .18s ease',
            }}
            onClick={onClose}
        >
            <div onClick={e => e.stopPropagation()} style={{
                width: 420, maxWidth: '100%', background: 'var(--surface)',
                boxShadow: 'var(--shadow-lg)', display: 'flex', flexDirection: 'column',
                animation: 'beepti-slide-right .25s cubic-bezier(.2,.8,.2,1)',
                height: '100%', overflow: 'hidden',
                borderLeft: '1px solid var(--border)',
            }}>
                <div style={{ padding: '18px 22px 14px', borderBottom: '1px solid var(--hairline)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <Icon name={noneSucceeded || hasFailures ? 'alert' : allDone ? 'check' : 'sparkles'} size={13} style={{ color: noneSucceeded || hasFailures ? 'var(--warn-ink)' : allDone ? 'var(--ok-ink)' : 'var(--primary)' }}/>
                            {!( allDone && !completionLabel ) && (
                                <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                                    {allDone ? completionLabel : 'Today\'s pass'}
                                </span>
                            )}
                        </div>
                        <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em' }}>{headlinePrimary}</div>
                    </div>
                    <button onClick={onClose} aria-label="Close" style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-3)', padding: 6, borderRadius: 6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name="x" size={18}/>
                    </button>
                </div>

                <div style={{ padding: '10px 22px', borderBottom: '1px solid var(--hairline)' }}>
                    <Progress value={providerOutage ? 0 : done} max={total} tone={noneSucceeded || hasFailures ? 'warn' : allDone ? 'ok' : 'primary'} height={6}/>
                </div>

                <div aria-live="polite" style={{ flex: 1, overflowY: 'auto', padding: '4px 22px 12px' }}>
                    {results.map( ( r, i ) => (
                        <GenResultRow key={r.key} result={r} index={i} last={i === results.length - 1 && phase !== 'thinking'}
                            providerTitleVisible={providerOutage}
                            onEntitlement={onEntitlement} onApiError={onApiError} onToast={onToast}/>
                    ) )}
                    {phase === 'thinking' && upcoming && (
                        <GenPlaceholderRow page={upcoming} index={done}/>
                    )}
                    {showAutopilotInvite && (
                        <div data-beepti-autopilot-invite="" style={{ margin: '12px 0 4px', padding: '10px 12px', background: 'var(--primary-soft)', border: '1px solid var(--primary-border)', borderRadius: 'var(--r-sm)', fontSize: 12.5, color: 'var(--primary-ink)', lineHeight: 1.45, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                            <span>{AUTOPILOT_INVITE_LINE}</span>
                            <Button variant="secondary" size="sm" onClick={() => { onComplete?.( { total, successfulCount, failedCount } ); onAutopilot?.(); }}>{AUTOPILOT_INVITE_ACTION}</Button>
                        </div>
                    )}
                    {allDone && successfulCount > 0 && (
                        <NextAuditCard companion={internalLinkingCompanion}/>
                    )}
                </div>

                <div style={{ padding: '12px 22px', borderTop: '1px solid var(--hairline)', background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    {allDone ? (
                        <>
                            <div style={{ fontSize: 12, color: noneSucceeded || hasFailures ? 'var(--warn-ink)' : 'var(--ok-ink)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <Icon name={noneSucceeded || hasFailures ? 'alert' : 'trend'} size={13}/>
                                {providerOutage ? (
                                    <span>{PROVIDER_UNAVAILABLE_RETRY}</span>
                                ) : hasFailures ? (
                                    <span><strong>{successfulCount} succeeded</strong> · {failedCount} need{failedCount === 1 ? 's' : ''} retry</span>
                                ) : (
                                    <span>Coverage <strong>+{successfulCount} page{successfulCount !== 1 ? 's' : ''}</strong> · streak extended</span>
                                )}
                            </div>
                            <Button variant="primary" size="sm" iconRight="arrow-right" onClick={() => onComplete?.( { total, successfulCount, failedCount } )}>Done</Button>
                        </>
                    ) : (
                        <>
                            <span style={{ fontSize: 12, color: 'var(--text-3)', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                <span className="pulse-dot" style={{ width: 6, height: 6, background: 'var(--primary)' }}/>
                                {footerStatus}
                            </span>
                            <button onClick={onClose} style={{ background: 'transparent', border: 'none', padding: '4px 6px', fontSize: 12, color: 'var(--text-3)', fontWeight: 500, cursor: 'pointer' }}>Cancel</button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

const GenResultRow = ({ result, index, last, providerTitleVisible, onEntitlement, onApiError, onToast }) => {
    const [title, setTitle]   = useState( result.title );
    const [meta, setMeta]     = useState( result.meta );
    const [status, setStatus] = useState( result.status );
    const [editing, setEditing] = useState( false );
    const [busy, setBusy]     = useState( 'idle' ); // idle | regen | save | retry
    const titleRef = useRef( null );

    useEffect( () => { setTitle( result.title ); setMeta( result.meta ); setStatus( result.status ); }, [result.title, result.meta, result.status] );
    useEffect( () => { if ( editing && titleRef.current ) titleRef.current.focus(); }, [editing] );

    const postId = result.postId ?? result.key;

    const handleRegenerate = async () => {
        if ( busy !== 'idle' || postId == null ) return;
        setBusy( 'regen' );
        try {
            const res = await generateSingle( { postId, previous: { title, meta } } );
            setTitle( res.title ?? '' );
            setMeta( res.meta ?? '' );
            onEntitlement?.( res.entitlement_state );
        } catch ( err ) {
            onApiError?.( err );
        } finally {
            setBusy( 'idle' );
        }
    };

    const handleSave = async () => {
        if ( postId == null ) { setEditing( false ); return; }
        setBusy( 'save' );
        try {
            await updatePage( postId, { seoTitle: title, metaDesc: meta } );
            setEditing( false );
            onToast?.( { message: 'Saved', icon: 'check', tone: 'ok' } );
        } catch ( err ) {
            onApiError?.( err );
        } finally {
            setBusy( 'idle' );
        }
    };

    const handleRetry = async () => {
        if ( busy !== 'idle' || postId == null ) return;
        setBusy( 'retry' );
        try {
            const res = await generateSingle( { postId } );
            setTitle( res.title ?? '' );
            setMeta( res.meta ?? '' );
            setStatus( 'completed' );
            onEntitlement?.( res.entitlement_state );
        } catch ( err ) {
            onApiError?.( err );
        } finally {
            setBusy( 'idle' );
        }
    };

    const hue = result.hue ?? ( index * 80 ) % 360;
    const failed = status === 'failed';

    return (
        <div className="gen-row-in" style={{ padding: '14px 0', borderBottom: last ? 'none' : '1px solid var(--hairline)' }}>
            <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ flexShrink: 0 }}>
                    <PageAvatar section={result.section} hue={hue} uppercase failed={failed}/>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="mono" style={{ fontSize: 12, fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0 }}>{result.url}</span>
                        {!failed && (
                            <span className="gen-check" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 16, height: 16, borderRadius: 999, background: 'var(--ok-soft)', color: 'var(--ok-ink)', border: '1px solid var(--ok-border)', flexShrink: 0 }}>
                                <Icon name="check" size={9} strokeWidth={3}/>
                            </span>
                        )}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 1 }}>{result.section}</div>

                    {failed ? (
                        <div style={{ marginTop: 6 }}>
                            <div style={{ padding: '10px 12px', background: 'var(--danger-soft)', border: '1px solid var(--danger-border)', borderRadius: 'var(--r-sm)', fontSize: 12, color: 'var(--danger-ink)', display: 'flex', alignItems: 'center', gap: 8 }}>
                                <Icon name="alert" size={13}/>
                                {isRateLimitError( result ) ? (
                                    <span>
                                        <strong style={{ display: 'block' }}>{RATE_LIMIT_TITLE}</strong>
                                        <span>{RATE_LIMIT_MESSAGE}</span>
                                    </span>
                                ) : (
                                    <span>{userFacingGenerationRowMessage( result, { titleVisible: providerTitleVisible } )}</span>
                                )}
                            </div>
                            <div style={{ marginTop: 6 }}>
                                <Button variant="ghost" size="sm" icon="refresh" disabled={busy !== 'idle'} onClick={handleRetry}>
                                    {busy === 'retry' ? 'Retrying…' : 'Retry'}
                                </Button>
                            </div>
                        </div>
                    ) : editing ? (
                        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <input
                                ref={titleRef}
                                value={title}
                                onChange={e => setTitle( e.target.value )}
                                onKeyDown={e => { if ( e.key === 'Escape' ) setEditing( false ); if ( e.key === 'Enter' && ( e.metaKey || e.ctrlKey ) ) handleSave(); }}
                                placeholder="Title tag"
                                style={{ padding: '8px 10px', background: 'var(--surface)', border: '1px solid var(--primary-border)', boxShadow: '0 0 0 3px rgba(37,99,235,0.12)', borderRadius: 'var(--r-sm)', fontSize: 12.5, color: 'var(--text)', fontFamily: 'var(--font-sans)', outline: 0 }}/>
                            <textarea
                                value={meta}
                                onChange={e => setMeta( e.target.value )}
                                onKeyDown={e => { if ( e.key === 'Escape' ) setEditing( false ); if ( e.key === 'Enter' && ( e.metaKey || e.ctrlKey ) ) handleSave(); }}
                                rows={3}
                                placeholder="Meta description"
                                style={{ padding: '8px 10px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--r-sm)', fontSize: 12.5, color: 'var(--text)', lineHeight: 1.5, fontFamily: 'var(--font-sans)', resize: 'vertical', minHeight: 60, outline: 0 }}/>
                        </div>
                    ) : (
                        <div style={{ marginTop: 6, padding: '10px 12px', background: 'var(--surface-2)', borderRadius: 'var(--r-sm)', border: '1px solid var(--hairline)', opacity: busy === 'regen' ? 0.55 : 1 }}>
                            {busy === 'regen' ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-3)' }}>
                                    <span className="pulse-dot" style={{ width: 6, height: 6, background: 'var(--primary)' }}/>
                                    <span>Rewriting…</span>
                                </span>
                            ) : (
                                <>
                                    <div key={title} className="phrase-in" style={{ fontSize: 13, lineHeight: 1.35, color: '#1a0dab', fontFamily: 'arial, sans-serif', marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {title || <em style={{ color: 'var(--text-3)', fontStyle: 'normal' }}>(no title generated)</em>}
                                    </div>
                                    <div key={meta} className="phrase-in" style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--text-2)' }}>
                                        {meta || <em style={{ color: 'var(--text-3)', fontStyle: 'normal' }}>(no meta generated)</em>}
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {!failed && (
                        <div style={{ marginTop: 6, display: 'flex', gap: 2 }}>
                            <Button variant="ghost" size="sm" icon={editing ? 'check' : 'edit'} disabled={busy === 'save'} onClick={() => editing ? handleSave() : setEditing( true )}>
                                {editing ? ( busy === 'save' ? 'Saving…' : 'Save' ) : 'Edit'}
                            </Button>
                            <Button variant="ghost" size="sm" icon="refresh" disabled={busy !== 'idle' || editing} onClick={handleRegenerate}>
                                {busy === 'regen' ? 'Rewriting' : 'Regenerate'}
                            </Button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

const GenPlaceholderRow = ({ page }) => {
    const phrase = useRotatingPhrase( ASSISTANT_PHRASES, 1100, true );
    const hue = page.hue ?? 220;
    return (
        <div style={{ padding: '14px 0' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ flexShrink: 0 }}>
                    <PageAvatar type={page.type} section={page.section} hue={hue} uppercase/>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="mono" style={{ fontSize: 12, fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page.url}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 1 }}>{contentSubtitle( { type: page.type, section: page.section } )}</div>
                    <div style={{ marginTop: 6, padding: '10px 12px', background: 'var(--surface-2)', border: '1px solid var(--hairline)', borderRadius: 'var(--r-sm)', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-2)' }}>
                        <span className="pulse-dot" style={{ width: 6, height: 6, background: 'var(--primary)' }}/>
                        <span key={phrase} className="phrase-in" style={{ lineHeight: 1.4 }}>{phrase}</span>
                    </div>
                </div>
            </div>
        </div>
    );
};

/** Done-screen "Next free audit" card → OpptiAI Internal Linking (hidden when active). */
const NextAuditCard = ( { companion } ) => {
    const { show, url } = internalLinkingNextAudit( companion );
    if ( ! show ) return null;
    return (
        <div className="beepti-next-audit" style={{ marginTop: 14, padding: '14px 16px', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--surface-2)' }}>
            <div style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>
                {__( 'Next free audit', 'opptiai-titles' )}
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', marginBottom: 4 }}>
                {__( 'Titles done. Check your internal links next.', 'opptiai-titles' )}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-2)', lineHeight: 1.5, marginBottom: 10 }}>
                {__( 'OpptiAI Internal Linking scans your site for free and shows the orphan pages no other page links to.', 'opptiai-titles' )}
            </div>
            <a href={url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, fontWeight: 600, color: 'var(--primary-ink)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {__( 'Get the free Internal Linking audit', 'opptiai-titles' )}
                <Icon name="arrow-right" size={13}/>
            </a>
        </div>
    );
};
