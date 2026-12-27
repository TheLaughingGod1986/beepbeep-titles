import { useState } from 'react';
import { Icon, Button } from '../components';
import { Row, Stack } from '../ui';
import { Modal } from './Modal';

/**
 * 4-screen onboarding: Welcome -> choose what to scan -> run the free health
 * check -> show the score + opportunities found. Every step here is free —
 * no AI credits are used until the user chooses to optimise something later.
 */
export const Onboarding = ({ open, onClose, onComplete, onScan, availablePostTypes = [], onSaveScanScope }) => {
    const [step, setStep] = useState( 0 );
    // null means the default "all types", not an empty explicit selection.
    const [selectedTypes, setSelectedTypes] = useState( null );
    const [scanning, setScanning] = useState( false );
    const [scanError, setScanError] = useState( '' );
    const [health, setHealth] = useState( null );
    const [completing, setCompleting] = useState( false );
    const [completionError, setCompletionError] = useState( '' );
    const postTypes = availablePostTypes.length ? availablePostTypes : [ { slug: 'post', label: 'Posts' }, { slug: 'page', label: 'Pages' } ];
    const selectedSlugs = postTypes.map( pt => pt.slug ).filter( slug => selectedTypes === null || selectedTypes.has( slug ) );

    const steps = ['Welcome', 'Choose scope', 'Health check', 'Results'];

    const toggleType = ( slug ) => {
        setSelectedTypes( prev => {
            const next = new Set( prev === null ? postTypes.map( pt => pt.slug ) : prev );
            if ( next.has( slug ) ) next.delete( slug ); else next.add( slug );
            return next;
        } );
    };

    const runHealthCheck = async () => {
        if ( scanning || selectedSlugs.length === 0 ) return;
        setScanning( true );
        setScanError( '' );
        try {
            try {
                // The backend uses [] for all types; never send [] for an explicit
                // none selection, or silently scan a broader scope than requested.
                await onSaveScanScope?.( selectedSlugs.length === postTypes.length ? [] : selectedSlugs );
            } catch ( e ) {
                setScanError( 'We could not save your scan choices. Please try again.' );
                return;
            }
            const result = await onScan?.();
            const scan = result?.health;
            const { average_score: score, issues_found: issuesFound, items_scanned: itemsScanned } = scan || {};
            if ( ! Number.isFinite( score ) || score < 0 || score > 100
                || ! Number.isInteger( issuesFound ) || issuesFound < 0
                || ! Number.isInteger( itemsScanned ) || itemsScanned < 0 ) {
                throw new Error( 'Incomplete health check result' );
            }
            setHealth( { score, issuesFound, itemsScanned } );
            setStep( 3 );
        } catch ( e ) {
            setScanError( 'We could not complete the health check. Try again. No AI credits were used.' );
        } finally {
            setScanning( false );
        }
    };

    const complete = async () => {
        if ( completing ) return;
        setCompleting( true );
        setCompletionError( '' );
        try {
            await onComplete?.();
        } catch ( e ) {
            setCompletionError( 'We could not save your setup. Try again, or continue without saving for now.' );
        } finally {
            setCompleting( false );
        }
    };

    return (
        <Modal open={open} onClose={onClose} width={620} dismissable={false}>
            <Row align="stretch" gap={8} style={{ padding: '20px 28px 0' }}>
                {steps.map( ( s, i ) => (
                    <div key={i} style={{ flex: 1, height: 3, borderRadius: 999, background: i <= step ? 'var(--text)' : 'var(--bg-sunken)', transition: 'background .3s' }}/>
                ) )}
            </Row>
            <div style={{ padding: '8px 28px 4px', fontSize: 11, color: 'var(--text-3)', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                Step {step + 1} of {steps.length} · {steps[step]}
            </div>

            {/* ── Screen 1: Welcome ── */}
            {step === 0 && (
                <div style={{ padding: '16px 28px 28px' }}>
                    <Icon name="logo" size={44} style={{ color: 'var(--primary-strong)', marginBottom: 14 }}/>
                    <h2 style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em', margin: '0 0 8px' }}>Improve your website continuously with OpptiAI.</h2>
                    <p style={{ fontSize: 14, color: 'var(--text-2)', margin: 0, lineHeight: 1.55 }}>
                        OpptiAI scans your content, identifies issues and helps you improve them with AI-powered recommendations. The health check is free — you only spend credits when you choose to fix something.
                    </p>
                    <Stack gap={12} style={{ marginTop: 20, padding: 16, background: 'var(--bg-sunken)', borderRadius: 'var(--r-md)' }}>
                        {[
                            { icon: 'shield', text: 'Free health score — scanning never uses credits' },
                            { icon: 'zap',    text: 'Priority Action Centre shows what to fix first' },
                            { icon: 'flame',  text: 'Autopilot keeps new posts covered on paid plans' },
                        ].map( ( f, i ) => (
                            <Row key={i} gap={10} style={{ fontSize: 13, color: 'var(--text)' }}>
                                <Icon name={f.icon} size={15} style={{ color: 'var(--primary)' }}/>
                                {f.text}
                            </Row>
                        ) )}
                    </Stack>
                    <Row justify="between" align="stretch" style={{ marginTop: 20, flexWrap: 'wrap' }}>
                        <Button variant="ghost" size="md" onClick={onClose}>Set up later</Button>
                        <Button variant="primary" size="md" iconRight="arrow-right" onClick={() => setStep( 1 )}>Let's go</Button>
                    </Row>
                </div>
            )}

            {/* ── Screen 2: Choose what to scan ── */}
            {step === 1 && (
                <div style={{ padding: '16px 28px 28px' }}>
                    <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', margin: '0 0 8px' }}>Choose what to scan</h2>
                    <p style={{ fontSize: 14, color: 'var(--text-2)', margin: '0 0 16px', lineHeight: 1.5 }}>
                        Leave everything selected to scan your whole site, or narrow it down. You can change this later in Settings.
                    </p>
                    <Stack gap={0} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
                        {postTypes.map( ( pt, i ) => {
                            const checked = selectedSlugs.includes( pt.slug );
                            return (
                                <label key={pt.slug} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', cursor: 'pointer', borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
                                    <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleType( pt.slug )}
                                        style={{ width: 16, height: 16 }}
                                    />
                                    <span style={{ fontSize: 13.5, color: 'var(--text)' }}>{pt.label}</span>
                                </label>
                            );
                        } )}
                    </Stack>
                    {selectedSlugs.length === 0 && (
                        <p role="status" style={{ fontSize: 13, color: 'var(--text-2)' }}>Select at least one content type to continue.</p>
                    )}
                    <Row justify="between" align="stretch" style={{ marginTop: 20 }}>
                        <Button variant="ghost" size="md" onClick={() => setStep( 0 )}>Back</Button>
                        <Button variant="primary" size="md" disabled={selectedSlugs.length === 0} iconRight="arrow-right" onClick={() => { setScanError( '' ); setStep( 2 ); }}>Continue</Button>
                    </Row>
                </div>
            )}

            {/* ── Screen 3: Run free health check ── */}
            {step === 2 && (
                <div style={{ padding: '16px 28px 28px' }}>
                    <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', margin: '0 0 8px' }}>Run your free health check</h2>
                    <p style={{ fontSize: 14, color: 'var(--text-2)', margin: '0 0 20px', lineHeight: 1.55 }}>
                        We'll scan every selected page for missing titles, missing descriptions, duplicates and more. This is completely free — no credits are used.
                    </p>
                    <div style={{ padding: 28, background: 'var(--bg-sunken)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', textAlign: 'center' }}>
                        {scanError && <p role="alert" style={{ fontSize: 13.5, color: 'var(--danger)', margin: '0 0 14px' }}>{scanError}</p>}
                        {scanning ? (
                            <>
                                <span className="pulse-dot" style={{ width: 10, height: 10, background: 'var(--primary)', display: 'inline-block', marginBottom: 12 }}/>
                                <div style={{ fontSize: 14, color: 'var(--text-2)' }}>Scanning your site…</div>
                            </>
                        ) : (
                            <Button variant="primary" size="lg" icon="search" disabled={selectedSlugs.length === 0} onClick={runHealthCheck} style={{ whiteSpace: 'normal' }}>
                                {scanError ? 'Try health check again' : 'Run My Free Health Check'}
                            </Button>
                        )}
                    </div>
                    <Row justify="between" align="stretch" style={{ marginTop: 20 }}>
                        <Button variant="ghost" size="md" disabled={scanning} onClick={() => setStep( 1 )}>Back</Button>
                        {scanError && <Button variant="ghost" size="md" onClick={onClose}>Set up later</Button>}
                    </Row>
                </div>
            )}

            {/* ── Screen 4: Results ── */}
            {step === 3 && health && (
                <div style={{ padding: '12px 28px 28px' }}>
                    <div style={{
                        width: 44, height: 44, borderRadius: 999,
                        background: health.itemsScanned > 0 ? 'var(--ok-soft)' : 'var(--bg-sunken)',
                        border: health.itemsScanned > 0 ? '1px solid var(--ok-border)' : '1px solid var(--border)',
                        color: health.itemsScanned > 0 ? 'var(--ok-ink)' : 'var(--text-2)',
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                        marginBottom: 14,
                    }}>
                        <Icon name={health.itemsScanned > 0 ? 'check' : 'info'} size={22} strokeWidth={2.4}/>
                    </div>
                    <h2 style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em', margin: '0 0 6px' }}>
                        {health.itemsScanned > 0 ? <>Your site score is <span className="mono tnum">{health.score}</span></> : 'No published content found'}
                    </h2>
                    <p style={{ fontSize: 14, color: 'var(--text-2)', margin: '0 0 18px', lineHeight: 1.55 }}>
                        {health.itemsScanned === 0
                            ? <>Your selected content types have no published pages to scan. Choose another type or publish content before running another health check.</>
                            : health.issuesFound > 0
                                ? <>We found <span className="mono tnum" style={{ color: 'var(--text)', fontWeight: 600 }}>{health.issuesFound}</span> optimisation opportunit{health.issuesFound === 1 ? 'y' : 'ies'} across <span className="mono tnum" style={{ color: 'var(--text)', fontWeight: 600 }}>{health.itemsScanned}</span> {health.itemsScanned === 1 ? 'page' : 'pages'}.</>
                                : <>Nothing needs attention in the {health.itemsScanned} scanned {health.itemsScanned === 1 ? 'page' : 'pages'}.</>}
                    </p>
                    <Stack gap={8} style={{ padding: '14px 16px', background: 'var(--surface-2)', border: '1px solid var(--hairline)', borderRadius: 'var(--r-md)', marginBottom: 16 }}>
                        {['Free health checks whenever you want them', 'Fix issues one at a time or in bulk', 'You can change scan scope anytime in Settings'].map( ( t, i ) => (
                            <Row key={i} gap={10} style={{ fontSize: 13, color: 'var(--text)' }}>
                                <Icon name="check" size={13} strokeWidth={2.4} style={{ color: 'var(--ok-ink)', flexShrink: 0 }}/>
                                <span>{t}</span>
                            </Row>
                        ) )}
                    </Stack>
                    {completionError && <p role="alert" style={{ fontSize: 13.5, color: 'var(--danger)' }}>{completionError}</p>}
                    <Row justify={health.itemsScanned === 0 || completionError ? 'between' : 'end'} align="stretch" style={{ marginTop: 20, flexWrap: 'wrap' }}>
                        {completionError
                            ? <Button variant="ghost" size="md" disabled={completing} onClick={onClose}>Continue without saving</Button>
                            : health.itemsScanned === 0 && <Button variant="ghost" size="md" disabled={completing} onClick={() => setStep( 1 )}>Change scan scope</Button>}
                        <Button variant="primary" size="md" iconRight="arrow-right" disabled={completing} onClick={complete}>
                            {completing ? 'Saving...' : completionError ? 'Try saving again' : health.itemsScanned > 0 ? 'View Recommendations' : 'Go to dashboard'}
                        </Button>
                    </Row>
                </div>
            )}
        </Modal>
    );
};
