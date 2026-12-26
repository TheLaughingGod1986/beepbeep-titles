import { useState, useEffect, useRef } from 'react';
import { __ } from '@wordpress/i18n';
import { WPChrome } from './chrome';
import { Dashboard } from './screens/Dashboard';
import { AuditSignedOutScreen } from './screens/Audit';
import { PagesLibrary } from './screens/Library';
import { AutopilotScreen } from './screens/Autopilot';
import { BillingScreen } from './screens/Billing';
import { SettingsScreen } from './screens/Settings';
import { Onboarding, GenerationDrawer, Paywall, Toast, HelpModal, ConnectModal, BulkConfirm, CheckoutContinue } from './modals/index';
import { SignOutConfirm } from './auth';
import { getUsdPriceId } from './billingPlansCatalog';
import { getInitialData, fetchQuota, fetchPages, fetchActivity, runScan, normalizeQuota, normalizeStats, createCheckout, createBillingPortal, clearLicense, saveSettings, fetchSettings, fetchHealth, fetchPriorities, fetchHealthItems, runHealthScan, undoPage, fetchAeo, resetGenerated, recordReviewPrompt, dismissMoreFromOppti, saveConsent } from './api';
import { paywallTrigger, errorToast, checkoutErrorToast, guestNeedsAccountToast } from './errors';
import { createCheckoutFlow } from './checkoutFlow';
import { hasDailyCap, isPaidPlan, autopilotToggleGate } from './quota';
import { UPGRADE_TRIGGER } from './limitHit';
import { usePaywallGate } from './hooks/usePaywallGate';
import { resolveAllowedTab } from './navigation';
import { recordCheckoutAttempt, recordCheckoutSuccess, recordCheckoutFailure } from './billingTelemetry';
import { track, trackPluginOpened, trackScreen, trackPaywallShown, setTelemetryConnected, setTelemetryEnabled } from './telemetry';
import { shouldShowConsentCard, answerConsent } from './consent';
import { ConsentCard } from './components/ConsentCard';
import { quotaFromAuthResponse, CONNECT_LANDING_TAB } from './connectLanding';
import { createPendingPlan } from './pendingPlan';
import { checkoutConfirmation, PENDING_RECHECK_DELAYS_MS, PLAN_CONFIRMED_LINE } from './planPending';
import { PlanPendingNotice } from './components/PlanPendingNotice';
import { shouldInviteAutopilot, autopilotInviteSeen, markAutopilotInviteSeen } from './autopilotInvite';

// Checkout opens Stripe in a new tab, so the success return is a fresh page
// load that doesn't know which plan was bought. We stash the intent in
// localStorage (shared across tabs, same origin) at redirect time and read it
// back on return so the success handler can name the plan/price. 1h freshness
// guards against a stale entry from an abandoned attempt.
const PENDING_CHECKOUT_KEY = 'beepti_pending_checkout';
const PENDING_CHECKOUT_TTL = 60 * 60 * 1000;
const persistPendingCheckout = ( plan, priceId, from = {} ) => {
    try {
        localStorage.setItem( PENDING_CHECKOUT_KEY, JSON.stringify( {
            plan, price_id: priceId, ts: Date.now(), returned: false,
            from_plan: from.plan ?? null, from_credits: from.credits ?? null,
        } ) );
    } catch ( e ) {}
};
const markPendingCheckoutReturned = () => {
    try {
        const raw = localStorage.getItem( PENDING_CHECKOUT_KEY );
        const v = raw ? JSON.parse( raw ) : null;
        if ( v ) localStorage.setItem( PENDING_CHECKOUT_KEY, JSON.stringify( { ...v, returned: true } ) );
    } catch ( e ) {}
};
const readPendingCheckout = () => {
    try {
        const raw = localStorage.getItem( PENDING_CHECKOUT_KEY );
        if ( ! raw ) return null;
        const v = JSON.parse( raw );
        if ( ! v || ( Date.now() - ( v.ts || 0 ) ) > PENDING_CHECKOUT_TTL ) return null;
        return v;
    } catch ( e ) { return null; }
};
const clearPendingCheckout = () => { try { localStorage.removeItem( PENDING_CHECKOUT_KEY ); } catch ( e ) {} };

export default function App() {
    const initial = getInitialData();
    const isAdmin = !! initial.isAdmin;

    const [tab, setTab]       = useState( 'dashboard' );
    const [checkoutPanel, setCheckoutPanel] = useState( null );
    const [user, setUser]     = useState( initial.user );
    const [quota, setQuota]   = useState( initial.quota );
    const [settings, setSettings] = useState( initial.settings );
    const [stats, setStats]   = useState( () => initial.stats ?? null );
    const [reviewPrompt, setReviewPrompt] = useState( () => ( {
        eligible: !! initial.reviewPrompt?.eligible,
        done:     !! initial.reviewPrompt?.done,
        url:      initial.reviewPrompt?.url || '',
    } ) );
    const answerReviewPrompt = ( choice ) => {
        setReviewPrompt( r => ( { ...r, done: true } ) );
        recordReviewPrompt( choice ).catch( () => {} );
    };
    const [moreFromOppti, setMoreFromOppti] = useState( () => ( { ...initial.moreFromOppti } ) );
    const dismissMorePanel = () => {
        setMoreFromOppti( m => ( { ...m, dismissed: true } ) );
        dismissMoreFromOppti().catch( () => {} );
    };
    const [quotaReady, setQuotaReady] = useState( false );
    const [activity, setActivity] = useState( [] );
    const [queuePages, setQueuePages] = useState( [] );
    const [health, setHealth] = useState( null );
    const [healthReady, setHealthReady] = useState( false );
    const [priorities, setPriorities] = useState( [] );
    const [previousScore, setPreviousScore] = useState( null );
    const [aeo, setAeo] = useState( null );
    const [autoOptimise, setAutoOptimise] = useState( initial.settings?.auto_generate ?? false );
    const [connected, setConnected] = useState( initial.connected );

    const [paywall, setPaywall]       = useState( { open: false, trigger: 'default', entitlement: null } );
    const [drawer, setDrawer]         = useState( { open: false, pages: null } );
    const [bulkConfirm, setBulkConfirm] = useState( { open: false, pages: [] } );
    const [toast, setToast]           = useState( null );
    const [onboardingOpen, setOnboardingOpen] = useState( false );
    const [helpOpen, setHelpOpen]     = useState( false );
    const [signOutOpen, setSignOutOpen] = useState( false );
    const [connectOpen, setConnectOpen] = useState( false );
    const [connectMode, setConnectMode] = useState( 'register' ); // 'register' | 'password'
    // The plan a signed-out visitor chose, kept through Create account / Sign in.
    const pendingPlan = useRef( null );
    if ( ! pendingPlan.current ) pendingPlan.current = createPendingPlan();
    // After checkout: null | 'pending' | 'confirmed' (see src/planPending.js).
    const [planState, setPlanState] = useState( null );
    const planTimers = useRef( [] );
    const quotaRef = useRef( null );
    // First action after connect: one Optimise card at the top of the Library.
    const [firstAction, setFirstAction] = useState( { active: false, page: null } );
    // First-run usage-stats card: shown until an admin answers it.
    const [consentCard, setConsentCard] = useState( () => ( { show: shouldShowConsentCard( initial.telemetry ), busy: false } ) );
    const handleConsentAnswer = async ( optIn ) => {
        setConsentCard( c => ( { ...c, busy: true } ) );
        try {
            const on = await answerConsent( optIn, { save: saveConsent, setTelemetryEnabled, trackPluginOpened } );
            setSettings( s => ( s ? { ...s, usage_stats_opt_in: on } : s ) );
            setConsentCard( { show: false, busy: false } );
        } catch ( e ) {
            setConsentCard( c => ( { ...c, busy: false } ) );
            setToast( { message: 'Failed to save preferences', icon: 'alert', tone: 'warn' } );
        }
    };

    // Open the connect modal on a specific tab ('register' = create account,
    // 'password' = sign in) so each entry point lands on the right form.
    const openConnect = ( mode = 'register', { plan = null } = {} ) => {
        // Keep the chosen plan, or drop a stale one when connect opens for another reason.
        pendingPlan.current.remember( plan );
        setConnectMode( mode );
        setConnectOpen( true );
        track( mode === 'password' ? 'login_cta_clicked' : 'signup_cta_clicked', { feature_name: mode === 'password' ? 'login' : 'signup' } );
        track( 'login_modal_opened', { mode } );
    };

    const selectTab = ( nextTab ) => {
        const resolved = resolveAllowedTab( nextTab, connected, { isAdmin } );
        setTab( resolved );
        trackScreen( resolved );
    };

    const handleSignOut = async () => {
        try { await clearLicense(); } catch ( e ) {}
        track( 'license_disconnected', { source: 'sign_out' } );
        setConnected( false );
        setTelemetryConnected( false );
        setFirstAction( { active: false, page: null } );
        setQuota( normalizeQuota( null ) );
        // Land on the signed-out audit report (Home) rather than Settings —
        // it carries the reconnect CTA and shows what's at stake.
        setTab( 'dashboard' );
        setToast( { message: 'Signed out', sub: 'Connect your account to resume generation.', icon: 'check', tone: 'ok' } );
    };

    const plan = quota?.plan || 'free';
    quotaRef.current = quota;
    const { canGenerateOne, isBulkOverLimit, heroCap, costPerPage } = usePaywallGate( quota );
    // Shared wallet may have no daily sub-cap (daily_limit: null) — then
    // exhaustion means MONTHLY credits, not today's allowance.
    const exhaustedTrigger = hasDailyCap( quota ) ? 'daily-limit' : 'monthly-limit';

    // The avatar menu represents the OpptiAI account (license), not the WP
    // user — show the account email when we know it, fall back to WP identity.
    const accountEmail = quota?.account_email || initial.accountEmail || '';
    const menuUser     = accountEmail ? { name: accountEmail.split( '@' )[0], email: accountEmail } : user;

    // Soft-refresh the shared wallet when the admin tab regains focus so
    // credits spent in AltText / Linking / Auditor show up without a full reload.
    useEffect( () => {
        const onResume = () => {
            if ( document.visibilityState === 'hidden' ) return;
            refreshQuota();
        };
        document.addEventListener( 'visibilitychange', onResume );
        window.addEventListener( 'focus', onResume );
        return () => {
            document.removeEventListener( 'visibilitychange', onResume );
            window.removeEventListener( 'focus', onResume );
        };
    }, [] );

    // Bootstrap: refresh quota + load queue/stats on mount.
    useEffect( () => {
        trackPluginOpened();
        trackScreen( 'dashboard' );
        refreshQuota();
        loadQueuePages();
        loadStats();
        loadActivity();
        loadHealth();
        loadPriorities();
        loadSettings();
        loadAeo();

        // Returning from Stripe checkout?
        const params  = new URLSearchParams( window.location.search );
        const billing = params.get( 'beepti_billing' );
        const stashed = readPendingCheckout();
        if ( billing === 'success' ) {
            // Stripe sends the user back before our backend always has the
            // payment, so show "pending" and only say the plan is active once
            // the quota response confirms it (see src/planPending.js).
            markPendingCheckoutReturned();
            setPlanState( 'pending' );
            verifyCheckout( readPendingCheckout(), 0 );
        } else if ( billing === 'cancelled' ) {
            setToast( { message: 'Checkout cancelled', sub: 'No charge was made.', icon: 'info', tone: 'warn' } );
            track( 'checkout_cancelled' );
            clearPendingCheckout();
        }
        if ( billing ) {
            params.delete( 'beepti_billing' );
            const qs = params.toString();
            window.history.replaceState( {}, '', window.location.pathname + ( qs ? '?' + qs : '' ) );
        } else if ( stashed?.returned ) {
            // Came back to this page after Stripe (a refresh, as the notice says): check again.
            setPlanState( 'pending' );
            verifyCheckout( stashed, 0 );
        } else if ( initial.licenseAdopted ) {
            // Another OpptiAI plugin on this site already had a license in
            // the database — we connected with it automatically.
            track( 'license_adopted' );
            setToast( { message: 'Account connected automatically', sub: 'We found an existing OpptiAI account connection on this site.', icon: 'check', tone: 'ok' } );
        } else if ( ! initial.connected ) {
            // No account yet — nudge the user toward the connect modal.
            setToast( { message: 'Connect your OpptiAI account', sub: 'Create an account or sign in to activate AI title & meta generation.', icon: 'info', tone: 'warn' } );
        }
    }, [] );

    // First-open users see the free health-check wizard once (signed-in or guest).
    // Missing onboarding_complete is treated as complete so existing installs are not interrupted.
    useEffect( () => {
        if ( ! ( settings?.onboarding_complete ?? true ) ) {
            setOnboardingOpen( true );
            track( 'onboarding_opened' );
        }
    }, [settings?.onboarding_complete] );

    // Keep admin-only navigation protected when connection state changes.
    useEffect( () => {
        setTab( current => resolveAllowedTab( current, connected, { isAdmin } ) );
    }, [connected] );

    /**
     * Re-read the plan after Stripe checkout until it shows the plan bought.
     * Telemetry fires only once the plan is confirmed.
     */
    const verifyCheckout = async ( intent, attempt ) => {
        const q = await refreshQuota();
        if ( q && q.connected === false ) {
            // Not connected on this site: nothing to confirm here.
            clearPendingCheckout();
            setPlanState( null );
            return;
        }
        const status = checkoutConfirmation(
            { plan: intent?.plan, fromPlan: intent?.from_plan, fromCredits: intent?.from_credits },
            q
        );
        if ( status === 'confirmed' ) {
            recordCheckoutSuccess( { plan: intent?.plan || q?.plan || null, priceId: intent?.price_id } );
            track( 'checkout_completed', { plan: intent?.plan || q?.plan || null } );
            clearPendingCheckout();
            setPlanState( 'confirmed' );
            setToast( { message: __( 'Plan updated', 'opptiai-titles' ), sub: PLAN_CONFIRMED_LINE, icon: 'crown', tone: 'ok' } );
            return;
        }
        if ( attempt < PENDING_RECHECK_DELAYS_MS.length ) {
            planTimers.current.push( setTimeout( () => verifyCheckout( intent, attempt + 1 ), PENDING_RECHECK_DELAYS_MS[ attempt ] ) );
        }
    };

    useEffect( () => () => { planTimers.current.forEach( clearTimeout ); }, [] );

    const refreshQuota = async () => {
        try {
            const q = await fetchQuota();
            setQuota( q );
            setConnected( !! q.connected );
            return q;
        } catch ( e ) {
            // A stored license key that the backend no longer recognises
            // (revoked, expired, or from a different environment) must not
            // leave the UI showing "Active"/connected while every real
            // feature 401s — flip to the disconnected state so the reconnect
            // path surfaces instead of a silent, confusing failure.
            if ( e?.code === 'INVALID_LICENSE' ) {
                setConnected( false );
                setQuota( normalizeQuota( null ) );
            }
            return null;
        }
        finally { setQuotaReady( true ); }
    };

    // Push fresh entitlement_state (from a /generate response) into quota.
    const applyEntitlement = ( ent ) => {
        if ( ent ) {
            setQuota( normalizeQuota( ent ) );
        }
    };

    const loadQueuePages = async () => {
        try {
            const res = await fetchPages( { filter: 'needs', perPage: 5 } );
            setQueuePages( res.pages || [] );
        } catch ( e ) {
            setQueuePages( [] );
        }
    };

    const loadStats = async () => {
        try {
            const res   = await fetchPages( { filter: 'needs', perPage: 1 } );
            const next  = normalizeStats( {
                ...( res.stats || {} ),
                needs_attention: ( res.stats || {} ).remaining ?? res.total ?? 0,
            } );
            if ( next ) setStats( next );
        } catch ( e ) {
            // A failed request must NOT render as real zeros — "0% coverage, 0
            // needing" is indistinguishable from "all optimised" and hides
            // pages that need work. Keep the last known figures and surface the
            // failure instead of silently overwriting with zeros.
            setStats( prev => prev ?? normalizeStats( { total: 0 } ) );
            setToast( { message: 'Couldn’t refresh your library stats', sub: 'Showing the last known figures — check your connection and try again.', icon: 'alert', tone: 'warn' } );
        }
    };

    const loadActivity = async () => {
        try {
            const res = await fetchActivity( { limit: 30 } );
            setActivity( res.events || [] );
        } catch ( e ) {
            setActivity( [] );
        }
    };

    // ── Health (dashboard-first score + Today's Priorities) ──
    const loadHealth = async () => {
        try {
            const res = await fetchHealth();
            setHealth( prev => {
                if ( prev && prev.score !== res.score ) setPreviousScore( prev.score );
                return res;
            } );
        } catch ( e ) {
            // Keep the last known score rather than flashing to zero.
        } finally {
            setHealthReady( true );
        }
    };

    /** Pulls available_post_types (and any other server-computed fields) into local settings state. */
    const loadSettings = async () => {
        try {
            const res = await fetchSettings();
            setSettings( s => ( { ...s, ...res } ) );
        } catch ( e ) {
            // Keep whatever settings we already have (from initial PHP data).
        }
    };

    /** Onboarding's "choose what to scan" step — persists before the first scan runs. */
    const handleSaveScanScope = async ( postTypes ) => {
        try {
            await saveSettings( { scan_post_types: postTypes } );
            setSettings( s => ( { ...s, scan_post_types: postTypes } ) );
        } catch ( e ) {
            // Non-fatal — the scan still runs against every post type.
        }
    };

    const loadAeo = async () => {
        try {
            setAeo( await fetchAeo() );
        } catch ( e ) {
            // Leave null — the Summary Card shows "Coming soon" until this loads.
        }
    };

    const loadPriorities = async () => {
        try {
            // Fetch every issue group the backend will return (capped at 10)
            // so the Summary Cards can look up specific codes without a
            // second request; the Priority Action Centre + Today's
            // Priorities banner only render the top few of these.
            const res = await fetchPriorities( { limit: 10 } );
            setPriorities( res.priorities || [] );
        } catch ( e ) {
            setPriorities( [] );
        }
    };

    /** Free, local rescore — no credits used. Used by Quick Scan. */
    const handleQuickScan = async () => {
        try {
            await runHealthScan();
        } catch ( e ) { /* fall through to refresh with whatever we have */ }
        await loadHealth();
        await loadPriorities();
        loadAeo();
    };

    /** Full scan: coverage stats + health score together (the existing "Run Full Scan" path). */
    const handleFullScan = async () => {
        const result = await handleScan();
        loadHealth();
        loadPriorities();
        loadAeo();
        return result;
    };

    /**
     * Onboarding's "Run My Free Health Check" — deliberately lighter than
     * handleFullScan: only the two calls the results screen needs (score +
     * issue count), not the whole library/activity/queue reload.
     */
    const handleOnboardingScan = async () => {
        const scan = await runHealthScan();
        loadPriorities();
        return { health: scan };
    };

    /** Pull up to `limit` affected items for one issue code, for an expanded Priority card. */
    const loadIssueItems = async ( issueCode, { limit = 50 } = {} ) => {
        const res = await fetchHealthItems( { issue: issueCode, sort: 'lowest-score', perPage: limit } );
        return res.items || [];
    };

    const pagesFromHealthItems = ( items ) => ( items || [] )
        .map( ( item ) => {
            const id = Number( item.id || item.site_item_id );
            return {
                ...item,
                id,
                url: item.url || item.edit_url || '',
                title: item.title || item.post_title || '',
                hue: item.hue ?? ( ( id * 47 ) % 360 ),
            };
        } )
        // Require a real WP post the current user can edit.
        .filter( ( pg ) => Number.isFinite( pg.id ) && pg.id > 0 && ( pg.url || pg.edit_url ) );

    /** Open the credits paywall with live remaining balance (never drop entitlement). */
    const openCreditsPaywall = ( trigger = 'monthly-limit' ) => {
        setPaywall( {
            open: true,
            trigger,
            entitlement: quota,
        } );
        trackPaywallShown( trigger );
    };

    /** "Optimise All" on a Priority card — queue every affected item into the existing credit-consuming generation flow. */
    const handleOptimiseIssue = async ( issueCode ) => {
        if ( ! canGenerateOne() ) {
            openCreditsPaywall( exhaustedTrigger );
            return;
        }
        try {
            const items = await loadIssueItems( issueCode, { limit: 100 } );
            const pages = pagesFromHealthItems( items );
            if ( ! pages.length ) {
                setToast( {
                    message: 'No pages found for this issue',
                    sub: 'Try Quick Scan to refresh results, then try again.',
                    icon: 'info',
                    tone: 'warn',
                } );
                return;
            }
            openBulk( pages );
        } catch ( e ) {
            handleApiError( e );
        }
    };

    /** Settings → Danger zone: revert every page this plugin has ever optimised. Does not refund credits already spent. */
    const handleResetGenerated = async () => {
        const res = await resetGenerated();
        loadQueuePages();
        loadStats();
        loadActivity();
        loadHealth();
        loadPriorities();
        return res;
    };

    /** Revert one page to its pre-optimise value. Does not refund the credit spent. */
    const handleUndo = async ( postId ) => {
        try {
            await undoPage( postId );
            setToast( { message: 'Change undone', sub: 'The page is back to its previous title and meta description.', icon: 'check', tone: 'ok' } );
            loadHealth();
            loadPriorities();
            loadActivity();
            loadStats();
        } catch ( e ) {
            handleApiError( e );
        }
    };

    /** "Optimise Critical Issues" hero button — every item currently scored critical. */
    const handleOptimiseCritical = async () => {
        if ( ! canGenerateOne() ) {
            openCreditsPaywall( exhaustedTrigger );
            return;
        }
        try {
            const res = await fetchHealthItems( { status: 'critical', sort: 'lowest-score', perPage: 100 } );
            const pages = pagesFromHealthItems( res.items || [] );
            if ( ! pages.length ) {
                setToast( {
                    message: 'No critical pages to optimise',
                    sub: 'Try Quick Scan to refresh results, then try again.',
                    icon: 'info',
                    tone: 'warn',
                } );
                return;
            }
            openBulk( pages );
        } catch ( e ) {
            handleApiError( e );
        }
    };

    // Merge top-level quota fields onto entitlement so the paywall can show
    // "1 left, needs 2" when the API returns remaining without a full snapshot.
    const entitlementForPaywall = ( err, fallback = null ) => {
        const base = err?.entitlement_state || fallback || {};
        const remaining = err?.credits_remaining ?? base.credits_remaining ?? quota?.credits_remaining;
        return {
            ...base,
            reset_date: base.reset_date ?? fallback?.reset_date ?? null,
            ...( remaining != null ? { credits_remaining: remaining } : {} ),
            credits_per_page: base.credits_per_page ?? quota?.credits_per_page ?? costPerPage,
            ...( err?.required_credits != null ? { required_credits: err.required_credits } : {} ),
        };
    };

    /**
     * Create account / Sign in succeeded. Apply the register or login payload
     * now (it already carries the connected quota) instead of waiting for a
     * second /quota, then land on the Library with one Optimise action.
     */
    const handleConnected = ( res ) => {
        const q = quotaFromAuthResponse( res );
        if ( q ) {
            setQuota( q );
            setConnected( true );
            setQuotaReady( true );
            setTelemetryConnected( true );
        }
        // Background refresh only; it never flips back to signed out unless
        // the backend rejects the licence.
        refreshQuota();
        const landing = resolveAllowedTab( CONNECT_LANDING_TAB, true, { isAdmin } );
        setTab( landing );
        trackScreen( landing );
        // A plan was chosen before the account existed: carry on to checkout with it.
        const chosen = pendingPlan.current.take();
        if ( chosen ) {
            setToast( { message: __( 'Account connected', 'opptiai-titles' ), sub: __( 'Carrying on to checkout with the plan you chose.', 'opptiai-titles' ), icon: 'check', tone: 'ok' } );
            startCheckout( resolveCheckoutArgs( chosen ) );
            return;
        }
        setFirstAction( ( f ) => ( { active: true, page: f.page } ) );
        setToast( { message: 'Account connected', sub: 'Pick a page below and click Optimise.', icon: 'check', tone: 'ok' } );
    };

    // ── Error → paywall / toast ──
    const handleApiError = ( err ) => {
        if ( err?.name === 'AbortError' ) return;
        const trigger = paywallTrigger( err );
        if ( trigger ) {
            setPaywall( { open: true, trigger, entitlement: entitlementForPaywall( err, quota ) } );
            trackPaywallShown( trigger );
            return;
        }
        if ( err?.code === 'INVALID_LICENSE' ) {
            setConnected( false );
            setTab( 'dashboard' );
            setConnectOpen( true );
        }
        setToast( errorToast( err ) );
    };

    // ── Open generation drawer ──
    const openGen = () => {
        if ( ! canGenerateOne() ) {
            openCreditsPaywall( exhaustedTrigger );
            return;
        }
        const count = Math.min( heroCap(), queuePages.length );
        if ( count <= 0 ) return;
        track( 'generation_started', { generation_mode: count > 1 ? 'batch' : 'single', page_count: count } );
        setDrawer( { open: true, pages: queuePages.slice( 0, count ) } );
    };

    const openGenSingle = ( pg ) => {
        if ( ! canGenerateOne() ) {
            openCreditsPaywall( exhaustedTrigger );
            return;
        }
        track( 'generation_started', { generation_mode: 'single', page_count: 1 } );
        setDrawer( { open: true, pages: [ { ...pg, hue: pg.hue ?? 220 } ] } );
    };

    /**
     * Guest first result: a signed-out user picks one page on the Library and
     * clicks Optimise. The page is remembered so that, if an account is
     * needed first, the Library offers that same page right after connect.
     */
    const openGuestGen = ( pg ) => {
        if ( ! pg ) return;
        const page = { ...pg, hue: pg.hue ?? 220 };
        setFirstAction( { active: false, page } );
        track( 'generation_started', { generation_mode: 'single', page_count: 1, source: 'guest' } );
        setDrawer( { open: true, pages: [ page ] } );
    };

    const handleGuestNeedsAccount = ( page, err ) => {
        openConnect( 'register' );
        setToast( guestNeedsAccountToast( err ) );
    };

    const openBulk = ( pages ) => {
        if ( ! pages?.length ) {
            setToast( {
                message: 'No pages to optimise',
                sub: 'Try Quick Scan to refresh results, then try again.',
                icon: 'info',
                tone: 'warn',
            } );
            return;
        }
        if ( isBulkOverLimit( pages.length ) ) {
            openCreditsPaywall( 'bulk' );
            return;
        }
        // Single items already get a preview/confirm inside the drawer
        // itself — the pre-flight estimate below is specifically for bulk.
        if ( pages.length === 1 ) {
            track( 'generation_started', { generation_mode: 'single', page_count: 1 } );
            setDrawer( { open: true, pages } );
            return;
        }
        setBulkConfirm( { open: true, pages } );
    };

    const confirmBulk = () => {
        const pages = bulkConfirm.pages;
        setBulkConfirm( { open: false, pages: [] } );
        track( 'generation_started', { generation_mode: 'batch', page_count: pages.length } );
        setDrawer( { open: true, pages } );
    };

    const completeGen = ( summary = {} ) => {
        const total = summary.total ?? drawer.pages?.length ?? 0;
        const successfulCount = summary.successfulCount ?? total;
        const failedCount = summary.failedCount ?? 0;
        if ( successfulCount > 0 ) {
            setReviewPrompt( r => ( r.eligible ? r : { ...r, eligible: true } ) );
            setMoreFromOppti( m => ( m.eligible ? m : { ...m, eligible: true } ) );
        }
        setDrawer( { open: false, pages: null } );
        setToast( failedCount > 0
            ? {
                message: `${ successfulCount } of ${ total } page${ total === 1 ? '' : 's' } improved`,
                sub: `${ failedCount } page${ failedCount === 1 ? '' : 's' } could not be generated and can be retried.`,
                icon: 'alert',
                tone: 'warn',
            }
            : {
                message: `${ successfulCount } page${ successfulCount === 1 ? '' : 's' } improved`,
                sub: 'Title & meta descriptions are live in your site.',
                icon: 'sparkles',
                tone: 'ok',
            }
        );
        loadQueuePages();
        loadStats();
        loadActivity();
        loadHealth();
        loadPriorities();
        refreshQuota();
    };

    const handleAutoToggle = async ( val ) => {
        // Autopilot (auto-generate on publish) is included on Starter, Growth and
        // Agency; Free opens the paywall. Turning off stays allowed so a
        // previously enabled site can pause.
        const gate = autopilotToggleGate( val, plan );
        if ( gate ) {
            setPaywall( { open: true, trigger: gate, entitlement: quota } );
            trackPaywallShown( gate );
            return;
        }
        try {
            await saveSettings( { auto_generate: val } );
            setAutoOptimise( val );
            setSettings( s => ( { ...s, auto_generate: val } ) );
            setToast( { message: val ? 'Auto-generate enabled' : 'Auto-generate paused', sub: val ? 'OpptiAI Titles will write title & meta for every new page you publish.' : null, icon: val ? 'check' : 'info', tone: 'ok' } );
        } catch ( e ) {
            handleApiError( e );
        }
    };

    // Open a URL produced by an async call in a new tab without tripping popup
    // blockers: synchronously open a blank tab on the user gesture, then point
    // it at the resolved URL (or close it and fall back if the call failed).
    //
    // NB: do NOT pass 'noopener' to window.open here — with noopener the call
    // returns null, so we'd lose the handle and the fallback would navigate
    // the *current* WordPress tab to Stripe. We open a real handle and sever
    // window.opener manually for the same security benefit.
    // Popup blockers require a synchronous window.open on the click gesture.
    // We open a real handle immediately, paint a short "Opening…" message so
    // the blank tab doesn't feel hung, then navigate once Stripe returns a URL.
    // Optional hooks let callers observe the resolved result without coupling
    // this popup helper to checkout semantics. `onResolved(res)` fires once a
    // usable URL is in hand (right before navigating); `onFailed(reason)` fires
    // when the call throws or returns no usable URL. Both are no-ops by default.
    const openInNewTab = async ( getUrl, { onResolved, onFailed } = {} ) => {
        const win = window.open( 'about:blank', '_blank' );
        if ( win ) {
            try { win.opener = null; } catch ( e ) {}
            try {
                win.document.open();
                win.document.write( '<!doctype html><title>Opening checkout…</title><body style="font:14px/1.4 system-ui,sans-serif;padding:24px;color:#334155">Opening Stripe Checkout…</body>' );
                win.document.close();
            } catch ( e ) {}
        }
        try {
            const res = await getUrl();
            if ( res?.url ) {
                onResolved?.( res );
                if ( win ) { win.location = res.url; }
                else { window.location.href = res.url; } // popup blocked — same-tab fallback
            } else {
                // 200 with no url — surface whatever the backend said (e.g. a
                // bad/archived Stripe price) instead of a generic message.
                if ( win ) win.close();
                onFailed?.( res );
                setPaywall( ( p ) => ( { ...p, open: false } ) );
                setToast( checkoutErrorToast( res ) );
            }
        } catch ( e ) {
            if ( win ) win.close();
            if ( e?.name === 'AbortError' ) return;
            onFailed?.( e );
            // License / quota errors still route to the connect modal or paywall.
            if ( e?.code === 'INVALID_LICENSE' || paywallTrigger( e ) ) { handleApiError( e ); return; }
            // Close the paywall so the toast isn't buried under the modal and the
            // failure is obvious (Pro used to fail with SITE_LIMIT and look like a no-op).
            setPaywall( ( p ) => ( { ...p, open: false } ) );
            setToast( checkoutErrorToast( e ) );
        }
    };

    // ── Billing: open Stripe checkout / portal in a new tab (shared account) ──
    // Resolve a plan key (or { plan, priceId, surface }) to checkout args. US
    // visitors always get the USD Stripe price id so checkout.session charges
    // dollars; non-US keeps plan-key resolution (GBP) on the backend.
    const resolveCheckoutArgs = ( checkout = 'pro' ) => {
        const args = typeof checkout === 'string' ? { plan: checkout } : { ...checkout };
        if ( ! args.priceId && initial?.billing?.isUs ) {
            const usdId = initial.billing.usdPriceIds?.[ args.plan === 'growth' ? 'pro' : args.plan ]
                || getUsdPriceId( args.plan );
            if ( usdId ) {
                args.priceId = usdId;
            }
        }
        return args;
    };

    const goToCheckout = ( checkout = 'pro' ) => {
        const args = resolveCheckoutArgs( checkout );
        if ( ! connected ) {
            // Create account first (not Sign in), and keep the chosen plan so
            // checkout carries on with it once the account is connected.
            setPaywall( { open: false, trigger: 'default', entitlement: null } );
            openConnect( 'register', { plan: args } );
            setToast( {
                message: __( 'Create an account to continue', 'opptiai-titles' ),
                sub: __( 'Your chosen plan will carry on to checkout once your account is connected.', 'opptiai-titles' ),
                icon: 'info',
                tone: 'warn',
            } );
            return;
        }
        startCheckout( args );
    };

    // Same-tab Stripe Checkout, one click = one session, visible recovery
    // panel — see src/checkoutFlow.js. Created once; deps read live state via refs.
    const checkoutDeps = useRef( {} );
    checkoutDeps.current = { handleApiError, setPaywall };
    const checkoutFlow = useRef( null );
    if ( ! checkoutFlow.current ) {
        checkoutFlow.current = createCheckoutFlow( {
            createCheckout,
            track,
            navigate: ( url ) => window.location.assign( url ),
            showPanel: ( panel ) => setCheckoutPanel( panel ),
            onRouteError: ( e ) => {
                // License / quota errors still route to the connect modal or paywall.
                if ( e?.code === 'INVALID_LICENSE' || paywallTrigger( e ) ) {
                    checkoutDeps.current.handleApiError( e );
                    return true;
                }
                return false;
            },
            closePaywall: () => checkoutDeps.current.setPaywall( ( p ) => ( { ...p, open: false } ) ),
            onAttempt: ( { plan: chosenPlan, priceId } ) => {
                // Stash the intent (and the plan and credits before it) so the
                // return can tell "paid and applied" from "paid, not applied yet".
                persistPendingCheckout( chosenPlan, priceId, { plan: quotaRef.current?.plan, credits: quotaRef.current?.credits_remaining } );
                recordCheckoutAttempt( { plan: chosenPlan, priceId } );
                track( 'upgrade_cta_clicked', { plan: chosenPlan || 'pro', feature_name: 'billing' } );
                track( 'checkout_started', { plan: chosenPlan || 'pro' } );
            },
            onFailure: ( failure ) => recordCheckoutFailure( failure ),
        } );
    }
    const startCheckout = ( args ) => checkoutFlow.current.start( args );

    const handleUpgrade      = () => goToCheckout( 'pro' );
    const handleBuyCredits   = () => goToCheckout( 'credits' );
    const handleManageBilling = () => {
        track( 'billing_portal_opened' );
        openInNewTab( () => createBillingPortal() );
    };

    const handleScan = async () => {
        try {
            const result = await runScan();
            await loadQueuePages();
            await loadStats();
            await loadActivity();
            return result;
        } catch ( e ) {
            return null;
        }
    };

    // ── Tab content ──
    let body = null;
    switch ( tab ) {
        case 'dashboard':
            body = connected ? (
                <Dashboard
                    quota={quota}
                    quotaReady={quotaReady}
                    stats={stats}
                    activity={activity}
                    queuePages={queuePages}
                    autoOptimise={autoOptimise}
                    onAutoToggle={handleAutoToggle}
                    onGenerate={openGen}
                    onUpgrade={() => openCreditsPaywall( UPGRADE_TRIGGER )}
                    onView={selectTab}
                    altTextCompanion={initial.altTextCompanion}
                    internalLinkingCompanion={initial.internalLinkingCompanion}
                    reviewPrompt={reviewPrompt}
                    onReviewAnswer={answerReviewPrompt}
                    moreFromOppti={moreFromOppti}
                    onMoreFromOpptiDismiss={dismissMorePanel}
                    health={health}
                    healthReady={healthReady}
                    previousScore={previousScore}
                    priorities={priorities}
                    aeo={aeo}
                    onQuickScan={handleQuickScan}
                    onFullScan={handleFullScan}
                    onOptimiseCritical={handleOptimiseCritical}
                    onOptimiseIssue={handleOptimiseIssue}
                    onLoadIssueItems={loadIssueItems}
                    onOptimiseSingleItem={( item ) => {
                        if ( ! item?.edit_url || ! item?.site_item_id ) {
                            setToast( {
                                message: 'Page not found',
                                sub: 'It may have been deleted. Run Quick Scan to refresh, then try again.',
                                icon: 'alert',
                                tone: 'warn',
                            } );
                            return;
                        }
                        openGenSingle( {
                            id: Number( item.site_item_id ),
                            url: item.edit_url || '',
                            title: item.post_title || '',
                            hue: ( Number( item.site_item_id ) * 47 ) % 360,
                        } );
                    }}
                    onUndo={handleUndo}
                />
            ) : (
                <AuditSignedOutScreen
                    stats={stats}
                    onConnect={() => openConnect( 'register' )}
                    onHelp={() => { track( 'help_opened' ); setHelpOpen( true ); }}
                    onLibrary={() => selectTab( 'library' )}
                    onAutopilot={() => selectTab( 'automation' )}
                />
            );
            break;
        case 'automation':
            body = (
                <AutopilotScreen
                    settings={settings}
                    autoOptimise={autoOptimise}
                    onAutoToggle={handleAutoToggle}
                    onToast={setToast}
                    locked={ ! isPaidPlan( plan ) }
                    onUpgrade={() => setPaywall( { open: true, trigger: 'autopilot', entitlement: quota } )}
                />
            );
            break;
        case 'settings':
            body = (
                <SettingsScreen
                    plan={plan}
                    quota={quota}
                    user={user}
                    accountEmail={accountEmail}
                    settings={settings}
                    connected={connected}
                    onUpgrade={() => openCreditsPaywall( UPGRADE_TRIGGER )}
                    onBuyCredits={handleBuyCredits}
                    onManageBilling={handleManageBilling}
                    onToast={setToast}
                    onConnect={refreshQuota}
                    onOpenConnect={() => openConnect( 'register' )}
                    onSignIn={() => openConnect( 'password' )}
                    onSignOut={() => setSignOutOpen( true )}
                    onReset={handleResetGenerated}
                />
            );
            break;
        case 'billing':
            // Admin-only diagnostics. Guard in render too (not just nav) so a
            // stale/forced tab can't expose it to non-admins.
            body = isAdmin ? (
                <BillingScreen
                    quota={quota}
                    initial={initial}
                    onRefreshQuota={refreshQuota}
                    onToast={setToast}
                />
            ) : null;
            break;
    }

    return (
        <>
            <WPChrome
                activeTab={tab}
                onTab={selectTab}
                plan={plan}
                user={menuUser}
                connected={connected}
                isAdmin={isAdmin}
                creditsUsed={quotaReady ? ( quota?.monthly_used ?? null ) : null}
                creditsLimit={quotaReady ? ( quota?.monthly_limit ?? null ) : null}
                creditsRemaining={quotaReady ? ( quota?.credits_remaining ?? null ) : null}
                creditsPerPage={costPerPage}
                onSignOut={() => setSignOutOpen( true )}
                onHelp={() => { track( 'help_opened' ); setHelpOpen( true ); }}
                onConnect={() => openConnect( 'register' )}
                onSignIn={() => openConnect( 'password' )}
                onUpgrade={() => openCreditsPaywall( UPGRADE_TRIGGER )}
            >
                <PlanPendingNotice status={planState} onDismiss={() => setPlanState( null )}/>
                {consentCard.show && (
                    <ConsentCard
                        busy={consentCard.busy}
                        onAccept={() => handleConsentAnswer( true )}
                        onDecline={() => handleConsentAnswer( false )}
                    />
                )}
                {body}
                {/*
                 * Kept mounted (not swapped in/out via the switch above) and
                 * hidden with CSS rather than unmounted, for two reasons:
                 *  1. It starts fetching as soon as the app loads, in parallel
                 *     with the dashboard's own bootstrap calls, so by the time
                 *     someone clicks the tab the list is often already there.
                 *  2. Once loaded, switching away and back is instant — no
                 *     more re-fetch + blank "Loading…" flash on every visit.
                 */}
                <div style={{ display: tab === 'library' ? 'block' : 'none' }}>
                    <PagesLibrary
                        quota={quota}
                        connected={connected}
                        firstAction={firstAction}
                        onFirstActionDone={() => setFirstAction( { active: false, page: null } )}
                        onConnect={() => openConnect( 'register' )}
                        onGenerate={openGenSingle}
                        onGuestGenerate={openGuestGen}
                        onBulkGenerate={openBulk}
                        onUpgrade={() => openCreditsPaywall( UPGRADE_TRIGGER )}
                    />
                </div>
            </WPChrome>

            <Onboarding
                open={onboardingOpen}
                onClose={() => setOnboardingOpen( false )}
                onScan={async () => {
                    track( 'onboarding_scan_started' );
                    return handleOnboardingScan();
                }}
                availablePostTypes={settings?.available_post_types || []}
                onSaveScanScope={handleSaveScanScope}
                onComplete={async () => {
                    try {
                        await saveSettings( { onboarding_complete: true } );
                        setSettings( s => ( { ...s, onboarding_complete: true } ) );
                    } catch ( e ) {}
                    track( 'onboarding_completed' );
                    setOnboardingOpen( false );
                    setToast( { message: 'Welcome to OpptiAI Titles', sub: 'Your OpptiAI service credits are ready to use.', icon: 'logo', tone: 'ok' } );
                }}
            />

            <HelpModal
                open={helpOpen}
                onClose={() => setHelpOpen( false )}
                onStartScan={() => selectTab( 'dashboard' )}
            />

            <ConnectModal
                open={connectOpen}
                initialMode={connectMode}
                onClose={() => setConnectOpen( false )}
                onSuccess={handleConnected}
            />

            <SignOutConfirm
                open={signOutOpen}
                onCancel={() => setSignOutOpen( false )}
                onConfirm={() => { setSignOutOpen( false ); handleSignOut(); }}
            />

            <BulkConfirm
                open={bulkConfirm.open}
                count={bulkConfirm.pages.length}
                creditsRemaining={quota?.credits_remaining ?? null}
                costPerPage={costPerPage}
                onCancel={() => setBulkConfirm( { open: false, pages: [] } )}
                onConfirm={confirmBulk}
            />

            <GenerationDrawer
                open={drawer.open}
                pages={drawer.pages}
                onClose={() => setDrawer( { open: false, pages: null } )}
                onComplete={completeGen}
                onNeedsAccount={handleGuestNeedsAccount}
                autopilotInviteAllowed={connected && ! autoOptimise}
                onAutopilot={() => selectTab( 'automation' )}
                internalLinkingCompanion={initial.internalLinkingCompanion}
                onPaywall={( trigger, entitlement, err ) => {
                    setPaywall( {
                        open: true,
                        trigger,
                        entitlement: entitlementForPaywall( err || { entitlement_state: entitlement }, quota ),
                    } );
                    trackPaywallShown( trigger );
                }}
                onApiError={handleApiError}
                onEntitlement={applyEntitlement}
                onToast={setToast}
            />

            <Paywall
                open={paywall.open}
                trigger={paywall.trigger}
                entitlement={paywall.entitlement}
                stats={stats}
                connected={connected}
                onClose={() => setPaywall( { open: false, trigger: 'default', entitlement: null } )}
                onCheckout={goToCheckout}
                onUpgrade={handleUpgrade}
                onBuyCredits={handleBuyCredits}
                onConnect={( planArgs ) => {
                    setPaywall( { open: false, trigger: 'default', entitlement: null } );
                    // Create account (not Sign in), keeping the plan that was clicked.
                    openConnect( 'register', { plan: planArgs } );
                }}
                sourceScreen={tab}
            />

            {toast && <Toast {...toast} onDismiss={() => setToast( null )}/>}
            {checkoutPanel && (
                <CheckoutContinue
                    url={checkoutPanel.url || ''}
                    sessionId={checkoutPanel.sessionId || ''}
                    message={checkoutPanel.message || ''}
                    onClose={() => setCheckoutPanel( null )}
                />
            )}
        </>
    );
}
