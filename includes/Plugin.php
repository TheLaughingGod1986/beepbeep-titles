<?php
/**
 * Plugin bootstrap.
 *
 * Quota lives on the backend now — there is no local usage table and no
 * direct Anthropic path. This class wires the admin UI + REST proxy, the
 * fallback head filters (when no SEO plugin is active), and the optional
 * auto-generate-on-publish behaviour.
 *
 * @package BeepBeep_Titles
 */

namespace BeepBeep_Titles;

use BeepBeep_Titles\Api\Client;
use BeepBeep_Titles\Seo\MetaWriter;
use OptiAI\Core\Module_Registry;
use OptiAI\Core\Module_Report;
use OptiAI\Core\Scan\History_Repository;
use OptiAI\Core\Scan\Scan_Repository;
use OptiAI\Core\Scan\Schema;

defined( 'ABSPATH' ) || exit;

class Plugin {

    public function init(): void {
        Credit_Reminder::init();
        ( new Admin( $this ) )->init();
        ( new RestApi( $this ) )->init();

        // PostHog: flush lifecycle queue + detect version bumps on admin load.
        add_action( 'admin_init', static function (): void {
            Telemetry::maybe_record_update();
            Telemetry::flush_lifecycle_queue();
        }, 5 );

        // Remember a Website Auditor deep-link (source/finding) for sign-up attribution.
        add_action( 'admin_init', [ AuditorAttribution::class, 'remember' ] );

        // Let sibling OptiAI plugins (and, later, a shared Hub) detect this
        // module the same way this plugin already detects Alt Text.
        Module_Registry::register( 'titles', BEEPTI_SLUG . '/' . basename( BEEPTI_FILE ), admin_url( 'admin.php?page=beepbeep-titles' ), BEEPTI_PLUGIN_TITLE );
        Module_Report::expose( 'titles', BEEPTI_PLUGIN_TITLE );

        // Narrow scanning to the post types chosen on the onboarding "what to
        // scan" step / Settings screen. An empty selection (the default)
        // scans every public post type — never narrows to nothing.
        add_filter( 'beepti_scanned_post_types', static function ( array $types ): array {
            $settings   = get_option( 'beepti_settings', [] );
            $chosen     = is_array( $settings['scan_post_types'] ?? null ) ? $settings['scan_post_types'] : [];
            if ( empty( $chosen ) ) {
                return $types;
            }
            $narrowed = array_values( array_intersect( $types, $chosen ) );
            return empty( $narrowed ) ? $types : $narrowed;
        } );

        // When no SEO plugin owns the head, emit our generated title + meta.
        if ( MetaWriter::active() === 'fallback' ) {
            MetaWriter::register_fallback_filters();
        }

        // Keep the cached SEO-plugin choice fresh if the user (de)activates one.
        add_action( 'activated_plugin',   [ MetaWriter::class, 'refresh' ] );
        add_action( 'deactivated_plugin', [ MetaWriter::class, 'refresh' ] );

        // Auto-generate on publish when enabled; remote generation may require
        // an account and available OpptiAI service credits.
        add_action( 'save_post', [ $this, 'maybe_auto_generate' ], 20, 3 );

        // Keep the cached stats (Home's "Today's Pass") in step with the live
        // Library: any publish/unpublish/trash changes the counts, so bust the
        // transient on status transitions and deletes — not just when Autopilot
        // happens to run. Without this the dashboard reads up to 15 min stale.
        add_action( 'transition_post_status', [ $this, 'invalidate_stats_on_transition' ], 10, 3 );
        add_action( 'deleted_post', [ $this, 'invalidate_stats_on_delete' ], 10, 1 );

        // Surface deferred admin notices (e.g. auto-generate failures).
        add_action( 'admin_notices', [ $this, 'render_admin_notices' ] );

        // Scheduled scans (free — no credits) — see run_scheduled_scan().
        add_action( 'beepti_scheduled_scan', [ $this, 'run_scheduled_scan' ] );
        self::sync_scheduled_scan();
    }

    // ----------------------------------------------------------------
    // Scheduled scans (Phase 2) — free, local, no AI credits
    // ----------------------------------------------------------------

    /**
     * Reconciles the WP-Cron schedule with the `scan_daily` setting. Cheap
     * (wp_next_scheduled() reads the cached cron array) so it is safe to run
     * on every `init`, and is also called immediately after a settings save
     * so toggling the option takes effect without waiting for the next
     * request's init to notice a drift.
     */
    public static function sync_scheduled_scan(): void {
        $settings = get_option( 'beepti_settings', [] );
        $enabled  = ! empty( $settings['scan_daily'] );
        $next     = wp_next_scheduled( 'beepti_scheduled_scan' );

        if ( $enabled && ! $next ) {
            wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', 'beepti_scheduled_scan' );
        } elseif ( ! $enabled && $next ) {
            wp_unschedule_event( $next, 'beepti_scheduled_scan' );
        }
    }

    /**
     * Runs the free local scan/score pass and, if it found anything new,
     * queues a plain-language admin notice — never runs paid optimisation.
     */
    public function run_scheduled_scan(): void {
        $before_summary = ( new \OptiAI\Core\Scan\Scan_Repository( 'titles' ) )->get_summary();

        ( new Scanner() )->scan_and_cache();
        ( new Scoring\Metadata_Scoring_Engine() )->run();

        $settings = get_option( 'beepti_settings', [] );

        $after_summary = ( new \OptiAI\Core\Scan\Scan_Repository( 'titles' ) )->get_summary();
        $new_issues    = max( 0, ( $after_summary['total'] - $after_summary['by_status']['excellent'] )
            - ( $before_summary['total'] - $before_summary['by_status']['excellent'] ) );

        Telemetry::capture( 'scheduled_scan_completed', [
            'new_issues'   => $new_issues,
            'items_before' => (int) ( $before_summary['total'] ?? 0 ),
            'items_after'  => (int) ( $after_summary['total'] ?? 0 ),
        ] );

        if ( empty( $settings['notify_new_pages'] ) ) {
            return;
        }

        if ( $new_issues > 0 ) {
            $this->queue_admin_notice(
                sprintf(
                    /* translators: %d: number of newly found optimisation opportunities. */
                    _n(
                        '%d new optimisation opportunity was found on your last scheduled scan.',
                        '%d new optimisation opportunities were found on your last scheduled scan.',
                        $new_issues,
                        'opptiai-titles'
                    ),
                    $new_issues
                ),
                'info'
            );
        }
    }

    // ----------------------------------------------------------------
    // Activation / deactivation
    // ----------------------------------------------------------------

    public static function activate(): void {
        self::set_defaults();
        self::drop_legacy_table();

        // Shared OptiAI scan-storage tables — safe to call even if a sibling
        // OptiAI plugin already created them (dbDelta reconciles, it does
        // not fail on "already exists").
        Schema::install();

        // Establish stable identity + detect the SEO plugin once.
        $client = new Client();
        $client->install_hash();
        $client->fingerprint();
        MetaWriter::refresh();
        Telemetry::on_activate();

        flush_rewrite_rules();
    }

    public static function deactivate(): void {
        Credit_Reminder::deactivate();
        Telemetry::on_deactivate();
        delete_transient( 'beepti_scan_lock' );
        delete_transient( 'beepti_stats' );
        $next = wp_next_scheduled( 'beepti_scheduled_scan' );
        if ( $next ) {
            wp_unschedule_event( $next, 'beepti_scheduled_scan' );
        }
        flush_rewrite_rules();
    }

    private static function set_defaults(): void {
        add_option( 'beepti_settings', [
            'tone'                 => 'direct',
            'title_length'         => 'standard',
            'meta_length'          => 'standard',
            'auto_generate'        => false,
            'onboarding_complete'  => false,
            'custom_instructions'  => '',
            'brand_name_override'  => '',
            'delete_on_uninstall'    => false,
            'notify_new_pages'     => true,
            'weekly_digest'        => false,
            'notify_quota_warning' => true,
        ] );
    }

    /** Remove the pre-1.0 local usage table — quota is backend-owned now. */
    private static function drop_legacy_table(): void {
        global $wpdb;
        $table = $wpdb->prefix . 'beepti_usage_log';
        // phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQL.NotPrepared, PluginCheck.Security.DirectDB.UnescapedDBParameter -- $table is a prefix-built identifier (cannot be a placeholder); static DDL with no user input.
        $wpdb->query( "DROP TABLE IF EXISTS {$table}" );
        delete_option( 'beepti_db_version' );
    }

    // ----------------------------------------------------------------
    // Auto-generate on publish
    // ----------------------------------------------------------------

    public function maybe_auto_generate( int $post_id, \WP_Post $post, bool $update ): void {
        if ( wp_is_post_autosave( $post_id ) || wp_is_post_revision( $post_id ) ) {
            return;
        }
        if ( $post->post_status !== 'publish' ) {
            return;
        }
        // Cover the same post types the scanner/Library does (all public types
        // incl. custom post types) so Autopilot doesn't lag behind the manual
        // pipeline — shares the `beepti_scanned_post_types` filter as one source.
        if ( ! in_array( $post->post_type, Scanner::post_types(), true ) ) {
            return;
        }

        $settings = get_option( 'beepti_settings', [] );
        if ( empty( $settings['auto_generate'] ) ) {
            return;
        }

        // Only fill gaps — never overwrite copy that already exists.
        $current = MetaWriter::read( $post_id );
        if ( ! AutopilotFill::is_empty( $current['title'] ) && ! AutopilotFill::is_empty( $current['meta'] ) ) {
            return;
        }

        $client = new Client();
        if ( ! $client->has_license() ) {
            return;
        }

        // Out of credits: stay quiet until a quota read shows credits again.
        if ( AutopilotGuard::is_paused() ) {
            return;
        }

        $result = $client->generate(
            $this->autopilot_page_envelope( $post, $current ),
            $this->autopilot_options( $settings ),
            null,
            Client::SOURCE_AUTOPILOT
        );

        if ( is_wp_error( $result ) && AutopilotGuard::is_credit_error( $result ) ) {
            // One notice and one event per pause, not one per publish.
            if ( AutopilotGuard::pause_for_credits() ) {
                $this->queue_admin_notice( AutopilotGuard::paused_notice(), 'warning' );
                Telemetry::capture( 'autopilot_failed', [
                    'error_code'         => 'quota_exceeded',
                    'generation_surface' => 'autopilot',
                ] );
            }
            return;
        }

        if ( is_wp_error( $result ) ) {
            $this->queue_admin_notice(
                sprintf(
                    /* translators: 1: post title, 2: error message */
                    __( 'OpptiAI Titles could not auto-generate SEO for “%1$s”: %2$s', 'opptiai-titles' ),
                    $post->post_title,
                    UserFacingErrors::notice_detail( $result )
                ),
                'warning'
            );
            Telemetry::capture( 'autopilot_failed', [
                'error_code'         => sanitize_key( (string) $result->get_error_code() ),
                'generation_surface' => 'autopilot',
            ] );
            return;
        }

        // Preserve fields already owned by the site when Autopilot fills gaps.
        $writes = AutopilotFill::writes( $current, $result );
        $after  = AutopilotFill::after( $current, $result );
        if ( ! MetaWriter::write_verified( $post_id, $writes['title'], $writes['meta'], true ) ) {
            Telemetry::capture( 'autopilot_failed', [ 'error_code' => 'write_failed', 'generation_surface' => 'autopilot' ] );
            return;
        }
        ActivityLog::record( $post_id, 'auto' );
        Telemetry::capture( 'autopilot_generated', [
            'generation_surface' => 'autopilot',
            'generation_mode'    => 'auto',
            'page_count'         => 1,
        ] );
        Telemetry::generation_saved( [
            'generation_surface' => 'autopilot',
            'generation_mode'    => 'auto',
            'page_count'         => 1,
        ] );
        ( new Scan_Repository( 'titles' ) )->mark_optimised( (string) $post_id, $post->post_type );
        ( new History_Repository( 'titles' ) )->record(
            (string) $post_id,
            wp_json_encode( [ 'title' => $current['title'], 'meta' => $current['meta'] ] ),
            wp_json_encode( $after ),
            null,
            null,
            1
        );
        delete_transient( 'beepti_stats' );
    }

    /**
     * Bust the cached stats when a scanned post enters or leaves 'publish'
     * (new post published, draft → publish, publish → trash, etc.). Anything
     * that doesn't touch the published set leaves the counts unchanged.
     */
    public function invalidate_stats_on_transition( string $new_status, string $old_status, \WP_Post $post ): void {
        if ( $new_status === $old_status ) {
            return;
        }
        if ( $new_status !== 'publish' && $old_status !== 'publish' ) {
            return;
        }
        if ( ! in_array( $post->post_type, Scanner::post_types(), true ) ) {
            return;
        }
        delete_transient( 'beepti_stats' );
    }

    /** Permanently deleting a published, scanned post lowers the counts. */
    public function invalidate_stats_on_delete( int $post_id ): void {
        $post = get_post( $post_id );
        if ( ! $post || $post->post_status !== 'publish' ) {
            return;
        }
        if ( ! in_array( $post->post_type, Scanner::post_types(), true ) ) {
            return;
        }
        delete_transient( 'beepti_stats' );
    }

    private function autopilot_page_envelope( \WP_Post $post, array $current ): array {
        $envelope = PostPresenter::envelope( $post, $current );

        // Preserve the v1 auto-generate payload: the publish hook has always
        // sent a simplified section (no Shop / taxonomy lookup on save_post).
        $envelope['section'] = $post->post_type === 'page' ? 'Pages' : 'Blog';

        return $envelope;
    }

    private function autopilot_options( array $settings ): array {
        $brand = ! empty( $settings['brand_name_override'] ) ? (string) $settings['brand_name_override'] : get_bloginfo( 'name' );
        $opts  = [ 'brand_name' => $brand ];
        if ( ! empty( $settings['tone'] ) ) {
            $opts['tone'] = (string) $settings['tone'];
        }
        return $opts;
    }

    // ----------------------------------------------------------------
    // Admin notices (deferred)
    // ----------------------------------------------------------------

    private function queue_admin_notice( string $message, string $type = 'info' ): void {
        $notices   = get_transient( 'beepti_admin_notices' );
        $notices   = is_array( $notices ) ? $notices : [];
        foreach ( $notices as $existing ) {
            if ( ( $existing['message'] ?? '' ) === $message ) {
                return; // Same notice already queued; never stack duplicates.
            }
        }
        $notices[] = [ 'message' => $message, 'type' => $type ];
        set_transient( 'beepti_admin_notices', $notices, 5 * MINUTE_IN_SECONDS );
    }

    public function render_admin_notices(): void {
        $notices = get_transient( 'beepti_admin_notices' );
        if ( empty( $notices ) || ! is_array( $notices ) ) {
            return;
        }
        delete_transient( 'beepti_admin_notices' );

        foreach ( $notices as $notice ) {
            $class = 'notice notice-' . ( $notice['type'] === 'warning' ? 'warning' : 'info' ) . ' is-dismissible';
            printf( '<div class="%1$s"><p>%2$s</p></div>', esc_attr( $class ), esc_html( $notice['message'] ) );
        }
    }
}
