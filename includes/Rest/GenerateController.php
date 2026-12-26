<?php
/**
 * Single + bulk generation REST handlers.
 *
 * @package BeepBeep_Titles
 */

namespace BeepBeep_Titles\Rest;

use BeepBeep_Titles\ActivityLog;
use BeepBeep_Titles\Api\Client;
use BeepBeep_Titles\PostPresenter;
use BeepBeep_Titles\Scoring\Metadata_Scoring_Engine;
use BeepBeep_Titles\Seo\MetaWriter;
use BeepBeep_Titles\Telemetry;
use OptiAI\Core\Scan\History_Repository;
use OptiAI\Core\Scan\Scan_Repository;

defined( 'ABSPATH' ) || exit;

class GenerateController {

    /** @var Client */
    private $client;

    public function __construct( Client $client ) {
        $this->client = $client;
    }

    public function generate( \WP_REST_Request $req ): \WP_REST_Response {
        $post = get_post( (int) $req->get_param( 'post_id' ) );
        if ( ! $post ) {
            return new \WP_REST_Response( [ 'success' => false, 'code' => 'INVALID_REQUEST', 'message' => __( 'Page not found.', 'opptiai-titles' ) ], 400 );
        }

        $previous = $req->get_param( 'previous' );
        $previous = $this->sanitize_previous( $previous );

        // Guest first result: no account yet, so try one page on the per-site
        // guest allowance. Anything the backend refuses becomes a sign-up
        // prompt, never a dead end.
        $guest  = ! $this->client->has_license();
        $result = $guest
            ? $this->client->generate_guest( PostPresenter::envelope( $post ), $this->generation_options(), $previous )
            : $this->client->generate(
                PostPresenter::envelope( $post ),
                $this->generation_options(),
                $previous
            );

        $guest_failure = ( $guest && is_wp_error( $result ) ) ? self::guest_failure( $result ) : null;
        if ( $guest_failure !== null ) {
            Telemetry::capture( 'generation_failed', [
                'generation_surface' => 'library',
                'generation_mode'    => 'single',
                'error_code'         => strtolower( $guest_failure['code'] ),
            ] );
            return new \WP_REST_Response( $guest_failure['body'], $guest_failure['status'] );
        }

        if ( is_wp_error( $result ) ) {
            $code = (string) $result->get_error_code();
            $event = ( false !== stripos( $code, 'credit' ) || false !== stripos( $code, 'quota' ) )
                ? 'generation_failed_no_credits'
                : 'generation_failed';
            Telemetry::capture( $event, [
                'generation_surface' => 'dashboard',
                'generation_mode'    => 'single',
                'error_code'         => sanitize_key( $code ),
                'post_id'            => (int) $post->ID,
            ] );
            return ErrorResponder::from_wp_error( $result );
        }

        // Snapshot the pre-optimise state so this can be undone.
        $before       = MetaWriter::read( $post->ID );
        $score_before = $this->current_item_score( $post->ID );

        // Persist into the active SEO plugin.
        $title = (string) ( $result['title'] ?? '' );
        $meta  = (string) ( $result['meta'] ?? '' );
        if ( ! MetaWriter::write_verified( $post->ID, $title, $meta ) ) {
            Telemetry::capture( 'generation_failed', [ 'error_code' => 'write_failed', 'generation_surface' => 'dashboard' ] );
            return new \WP_REST_Response( [ 'success' => false, 'code' => 'WRITE_FAILED', 'message' => __( 'Could not save generated metadata.', 'opptiai-titles' ) ], 500 );
        }
        ActivityLog::record( $post->ID, 'generated' );
        Telemetry::capture( 'generation_completed', [
            'generation_surface' => 'dashboard',
            'generation_mode'    => 'single',
            'page_count'         => 1,
            'is_regenerate'      => ! empty( $previous ),
        ] );
        Telemetry::generation_saved( [
            'generation_surface' => 'dashboard',
            'generation_mode'    => 'single',
            'page_count'         => 1,
        ] );
        ( new Scan_Repository( 'titles' ) )->mark_optimised( (string) $post->ID, $post->post_type );
        $this->bust_stats();
        // Refresh the local health score so the dashboard shows the
        // improvement immediately — free, no credits used.
        ( new Metadata_Scoring_Engine() )->run();
        $score_after = $this->current_item_score( $post->ID );

        ( new History_Repository( 'titles' ) )->record(
            (string) $post->ID,
            wp_json_encode( [ 'title' => $before['title'], 'meta' => $before['meta'] ] ),
            wp_json_encode( [ 'title' => $title, 'meta' => $meta ] ),
            $score_before,
            $score_after,
            1
        );

        $result['wp_post_id'] = $post->ID;
        if ( $guest ) {
            $result['guest'] = true;
        }
        return new \WP_REST_Response( $result, 200 );
    }

    /**
     * Map a refused guest generate to the REST reply the UI reacts to, or null
     * when it is an ordinary error (network, server, bad request).
     *
     * - GUEST_TRIAL_EXHAUSTED (402): this site's guest allowance is used up.
     *   Carries trial_limit when the backend sent it.
     * - GUEST_DUPLICATE_REQUEST (409): the backend saw a repeat of a request and
     *   did not generate. The UI shows a plain "try again".
     * - GUEST_SIGNUP_REQUIRED (401): no guest allowance, or any other auth or
     *   credit refusal. The UI offers Create account.
     *
     * Contract: docs in oppti-backend PR #55 (titles guest first result).
     *
     * @param \WP_Error $error Client error.
     * @return array{status:int,code:string,body:array}|null
     */
    public static function guest_failure( \WP_Error $error ): ?array {
        $data   = $error->get_error_data();
        $data   = is_array( $data ) ? $data : [];
        $status = (int) ( $data['status'] ?? 0 );
        $code   = strtoupper( (string) ( $data['code'] ?? '' ) );
        $body   = isset( $data['body'] ) && is_array( $data['body'] ) ? $data['body'] : [];

        if ( $status === 409 || $code === 'GUEST_DUPLICATE_REQUEST' ) {
            return [
                'status' => 409,
                'code'   => 'GUEST_DUPLICATE_REQUEST',
                'body'   => [
                    'success' => false,
                    'code'    => 'GUEST_DUPLICATE_REQUEST',
                    'message' => __( "That didn't go through. Please try again.", 'opptiai-titles' ),
                ],
            ];
        }

        $exhausted = ( $status === 402 && ! empty( $body['trial_exhausted'] ) )
            || in_array( $code, [ 'TRIAL_EXHAUSTED', 'TRIAL_LIMIT_REACHED', 'ANONYMOUS_TRIAL_EXHAUSTED' ], true );
        if ( $exhausted ) {
            $reply = [
                'success' => false,
                'code'    => 'GUEST_TRIAL_EXHAUSTED',
                'message' => __( 'Create an account or sign in to carry on with this site.', 'opptiai-titles' ),
            ];
            if ( isset( $body['trial_limit'] ) && is_numeric( $body['trial_limit'] ) ) {
                $reply['trial_limit'] = max( 0, (int) $body['trial_limit'] );
            }
            return [ 'status' => 402, 'code' => 'GUEST_TRIAL_EXHAUSTED', 'body' => $reply ];
        }

        if ( self::guest_needs_account( $error ) ) {
            return [
                'status' => 401,
                'code'   => 'GUEST_SIGNUP_REQUIRED',
                'body'   => [
                    'success' => false,
                    'code'    => 'GUEST_SIGNUP_REQUIRED',
                    'message' => __( 'Create an account or sign in to optimise this page.', 'opptiai-titles' ),
                ],
            ];
        }
        return null;
    }

    /**
     * Whether a guest generate failure means "make an account to continue":
     * no guest allowance for Titles on the backend, allowance used up, or any
     * auth / credit refusal. Network and server faults stay ordinary errors.
     *
     * @param \WP_Error $error Client error.
     */
    public static function guest_needs_account( \WP_Error $error ): bool {
        $data   = $error->get_error_data();
        $data   = is_array( $data ) ? $data : [];
        $status = (int) ( $data['status'] ?? 0 );
        $code   = strtoupper( (string) ( $data['code'] ?? '' ) );
        if ( in_array( $status, [ 401, 402, 403 ], true ) ) {
            return true;
        }
        return in_array( $code, [
            'LICENSE_REQUIRED', 'INVALID_LICENSE', 'SIGN_IN_REQUIRED', 'UNAUTHORIZED', 'AUTH_REQUIRED',
            'TRIAL_EXHAUSTED', 'TRIAL_LIMIT_REACHED', 'ANONYMOUS_TRIAL_EXHAUSTED', 'QUOTA_EXCEEDED', 'DAILY_QUOTA_EXCEEDED',
        ], true );
    }

    public function submit_job( \WP_REST_Request $req ): \WP_REST_Response {
        $post_ids = (array) $req->get_param( 'post_ids' );
        $post_ids = array_slice( $post_ids, 0, 100 );

        $pages   = [];
        $ordered = [];
        foreach ( $post_ids as $post_id ) {
            $post = get_post( $post_id );
            if ( ! $post ) {
                continue;
            }
            $envelope       = PostPresenter::envelope( $post );
            $envelope['id'] = (string) $post->ID; // client ref echoed back in poll items
            $pages[]        = $envelope;
            $ordered[]      = $post->ID;
        }

        if ( empty( $pages ) ) {
            return new \WP_REST_Response( [ 'success' => false, 'code' => 'INVALID_REQUEST', 'message' => __( 'No valid pages to generate.', 'opptiai-titles' ) ], 400 );
        }

        $scope   = $req->get_param( 'scope' );
        $context = $scope ? [ 'scope' => sanitize_text_field( $scope ) ] : [];

        $result = $this->client->submit_job( $pages, $this->generation_options(), $context );
        if ( is_wp_error( $result ) ) {
            Telemetry::capture( 'batch_generation_failed', [
                'generation_surface' => 'bulk_generation',
                'page_count'         => count( $pages ),
                'error_code'         => sanitize_key( (string) $result->get_error_code() ),
            ] );
            return ErrorResponder::from_wp_error( $result );
        }

        $job_id = (string) ( $result['jobId'] ?? '' );
        if ( $job_id !== '' ) {
            // Cache ordered post ids so we can map poll items back even if the
            // backend assigns its own item ids.
            set_transient( 'beepti_job_' . $job_id, $ordered, HOUR_IN_SECONDS );
        }

        Telemetry::capture( 'batch_generation_started', [
            'generation_surface' => 'bulk_generation',
            'generation_mode'    => 'batch',
            'page_count'         => count( $pages ),
            'job_id'             => $job_id,
        ] );

        return new \WP_REST_Response( $result, 200 );
    }

    public function poll_job( \WP_REST_Request $req ): \WP_REST_Response {
        $job_id = (string) $req['id'];
        $result = $this->client->poll_job( $job_id );
        if ( is_wp_error( $result ) ) {
            return ErrorResponder::from_wp_error( $result );
        }

        $ordered = get_transient( 'beepti_job_' . $job_id );
        $ordered = is_array( $ordered ) ? $ordered : [];
        $items   = isset( $result['items'] ) && is_array( $result['items'] ) ? $result['items'] : [];
        $wrote   = false;
        $write_failed = false;

        foreach ( $items as $i => &$item ) {
            $post_id = $this->resolve_item_post_id( $item, $ordered, $i );
            if ( $post_id > 0 ) {
                if ( ! current_user_can( 'edit_post', $post_id ) ) {
                    continue;
                }
                $item['wp_post_id'] = $post_id;
                $post               = get_post( $post_id );
                if ( $post ) {
                    $item['url']     = PostPresenter::permalink_path( $post );
                    $item['section'] = PostPresenter::section_for( $post );
                }

                if ( ( $item['status'] ?? '' ) === 'completed' ) {
                    // Polls re-hit completed items — persist once per post per job.
                    // claim_job_item_write() is atomic across overlapping polls so
                    // we never double-write ActivityLog / history / meta.
                    if ( $this->claim_job_item_write( $job_id, $post_id ) ) {
                        $title_out    = (string) ( $item['title'] ?? '' );
                        $meta_out     = (string) ( $item['meta'] ?? '' );
                        $before       = MetaWriter::read( $post_id );
                        $score_before = $this->current_item_score( $post_id );
                        if ( ! MetaWriter::write_verified( $post_id, $title_out, $meta_out ) ) {
                            $write_failed = true;
                            $guard = $this->job_item_guard_key( $job_id, $post_id );
                            delete_option( $guard );
                            delete_transient( $guard );
                            $item['status'] = 'failed';
                            $item['code'] = 'WRITE_FAILED';
                            Telemetry::capture( 'generation_failed', [ 'error_code' => 'write_failed', 'generation_surface' => 'bulk_generation' ] );
                            continue;
                        }
                        Telemetry::generation_saved( [
                            'generation_surface' => 'bulk_generation',
                            'generation_mode' => 'batch',
                            'page_count' => 1,
                        ] );
                        ActivityLog::record( $post_id, 'generated' );
                        if ( $post ) {
                            ( new Scan_Repository( 'titles' ) )->mark_optimised( (string) $post_id, $post->post_type );
                        }
                        ( new History_Repository( 'titles' ) )->record(
                            (string) $post_id,
                            wp_json_encode( [ 'title' => $before['title'], 'meta' => $before['meta'] ] ),
                            wp_json_encode( [ 'title' => $title_out, 'meta' => $meta_out ] ),
                            $score_before,
                            null,
                            1
                        );
                        $wrote = true;
                    }
                }
            }
        }
        unset( $item );

        $result['items'] = $items;
        if ( $write_failed ) {
            $result['persistence_failed'] = true;
        }

        if ( $wrote ) {
            $this->bust_stats();
        }

        // Clean up the post-id mapping once the job is terminal, and refresh
        // the local health score exactly once (not on every poll tick) so the
        // dashboard's "before / after" celebration reflects the new scores.
        // Keep per-item write guards (option + transient) so a late / overlapping
        // poll cannot re-persist activity + history for the same job items.
        if ( ! $write_failed && in_array( $result['status'] ?? '', [ 'completed', 'failed' ], true ) ) {
            delete_transient( 'beepti_job_' . $job_id );
            $this->release_job_item_option_guards( $job_id, $ordered );
            if ( $wrote ) {
                ( new Metadata_Scoring_Engine() )->run();
            }
            $telemetry_key = 'beepti_job_telemetry_' . $job_id;
            if ( ! get_transient( $telemetry_key ) ) {
                set_transient( $telemetry_key, 1, HOUR_IN_SECONDS );
                $completed_count = 0;
                foreach ( $items as $item ) {
                    if ( ( $item['status'] ?? '' ) === 'completed' ) {
                        ++$completed_count;
                    }
                }
                $status_event = ( $result['status'] ?? '' ) === 'completed'
                    ? 'batch_generation_completed'
                    : 'batch_generation_failed';
                Telemetry::capture( $status_event, [
                    'generation_surface' => 'bulk_generation',
                    'generation_mode'    => 'batch',
                    'page_count'         => count( $ordered ),
                    'completed_count'    => $completed_count,
                    'job_id'             => $job_id,
                ] );

            }
        }

        return new \WP_REST_Response( $result, 200 );
    }

    /**
     * Revert one page's title/meta to whatever it was immediately before the
     * most recent optimisation, per the shared history log. Undoing does not
     * refund the credit that was spent — it only reverts the content.
     */
    public function undo( \WP_REST_Request $req ) {
        $post_id = (int) $req->get_param( 'post_id' );
        $post    = get_post( $post_id );
        if ( ! $post ) {
            return new \WP_Error( 'beepti_not_found', __( 'Page not found.', 'opptiai-titles' ), [ 'status' => 404 ] );
        }

        $history = ( new History_Repository( 'titles' ) )->get_latest_for_item( (string) $post_id );
        if ( ! $history ) {
            return new \WP_Error( 'beepti_no_history', __( 'Nothing to undo for this page.', 'opptiai-titles' ), [ 'status' => 404 ] );
        }

        $old = json_decode( (string) $history['old_value'], true );
        if ( ! is_array( $old ) ) {
            return new \WP_Error( 'beepti_undo_failed', __( 'Could not read the previous version.', 'opptiai-titles' ), [ 'status' => 500 ] );
        }

        // restore() (not write()) — the pre-optimise value may genuinely be
        // empty, and write() treats an empty string as "leave unchanged",
        // which would silently no-op the undo for exactly the pages that
        // had no title/meta before OptiAI touched them.
        MetaWriter::restore( $post_id, (string) ( $old['title'] ?? '' ), (string) ( $old['meta'] ?? '' ) );
        ActivityLog::record( $post_id, 'edited' );
        Telemetry::capture( 'page_undone', [ 'post_id' => $post_id ] );
        $this->bust_stats();
        ( new Metadata_Scoring_Engine() )->run();

        return new \WP_REST_Response( ( new \BeepBeep_Titles\Scanner() )->format_post( get_post( $post_id ) ) );
    }

    /**
     * Bulk "Reset generated title & meta" (Settings → Danger zone). Reverts
     * every page this plugin has ever optimised back to its earliest
     * recorded pre-optimise snapshot — i.e. how it looked before OptiAI
     * touched it for the first time — using the same history log undo()
     * relies on. Manual edits made through the Library's edit modal are
     * untouched since they never go through GenerateController and so never
     * write a history row.
     */
    public function reset_all( \WP_REST_Request $req ): \WP_REST_Response {
        $snapshots = ( new History_Repository( 'titles' ) )->earliest_snapshots();
        $reset     = 0;

        foreach ( $snapshots as $site_item_id => $old_value_json ) {
            $post_id = (int) $site_item_id;
            $post    = get_post( $post_id );
            if ( ! $post ) {
                continue;
            }
            $old = json_decode( (string) $old_value_json, true );
            if ( ! is_array( $old ) ) {
                continue;
            }
            MetaWriter::restore( $post_id, (string) ( $old['title'] ?? '' ), (string) ( $old['meta'] ?? '' ) );
            ActivityLog::record( $post_id, 'edited' );
            ++$reset;
        }

        if ( $reset > 0 ) {
            $this->bust_stats();
            ( new Metadata_Scoring_Engine() )->run();
        }

        Telemetry::capture( 'generated_reset', [ 'reset_count' => $reset ] );

        return new \WP_REST_Response( [ 'success' => true, 'reset_count' => $reset ] );
    }

    private function current_item_score( int $post_id ): ?int {
        global $wpdb;
        if ( ! \OptiAI\Core\Scan\Schema::items_table_exists() ) {
            return null;
        }
        $table = \OptiAI\Core\Scan\Schema::items_table();
        // phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.NotPrepared -- values bound via prepare().
        $score = $wpdb->get_var( $wpdb->prepare(
            "SELECT score FROM {$table} WHERE module = %s AND site_item_id = %s",
            'titles',
            (string) $post_id
        ) );
        return null === $score ? null : (int) $score;
    }

    /** Options block shared by single + bulk generation. */
    private function generation_options(): array {
        $settings = get_option( 'beepti_settings', [] );
        $settings = is_array( $settings ) ? $settings : [];

        $brand = ! empty( $settings['brand_name_override'] )
            ? (string) $settings['brand_name_override']
            : get_bloginfo( 'name' );

        $options = [ 'brand_name' => $brand ];

        if ( ! empty( $settings['tone'] ) ) {
            $options['tone'] = (string) $settings['tone'];
        }

        $title_max = [ 'compact' => 50, 'standard' => 60, 'rich' => 65 ];
        $meta_max  = [ 'brief' => 130, 'standard' => 160, 'detailed' => 170 ];
        if ( isset( $settings['title_length'], $title_max[ $settings['title_length'] ] ) ) {
            $options['title_max_chars'] = $title_max[ $settings['title_length'] ];
        }
        if ( isset( $settings['meta_length'], $meta_max[ $settings['meta_length'] ] ) ) {
            $options['meta_max_chars'] = $meta_max[ $settings['meta_length'] ];
        }

        return $options;
    }

    private function sanitize_previous( $previous ): ?array {
        if ( ! is_array( $previous ) ) {
            return null;
        }
        $title = isset( $previous['title'] ) ? sanitize_text_field( (string) $previous['title'] ) : '';
        $meta  = isset( $previous['meta'] ) ? sanitize_textarea_field( (string) $previous['meta'] ) : '';
        if ( $title === '' && $meta === '' ) {
            return null;
        }
        return [ 'title' => $title, 'meta' => $meta ];
    }

    /** Map a poll item to a WP post id: prefer the echoed client id, else order. */
    private function resolve_item_post_id( array $item, array $ordered, int $index ): int {
        $id = $item['id'] ?? null;
        if ( is_numeric( $id ) && in_array( (int) $id, $ordered, true ) ) {
            return (int) $id;
        }
        return $ordered[ $index ] ?? 0;
    }

    /**
     * Atomically claim the right to persist one completed job item.
     * Overlapping polls both see status=completed; only the first writer wins.
     *
     * Uses add_option (atomic) plus a day-long transient so late polls after
     * the option guard is released still skip.
     */
    private function claim_job_item_write( string $job_id, int $post_id ): bool {
        if ( $job_id === '' || $post_id <= 0 ) {
            return false;
        }
        $key = $this->job_item_guard_key( $job_id, $post_id );
        if ( get_transient( $key ) ) {
            return false;
        }
        // add_option returns false when the key already exists — safe under concurrency.
        if ( ! add_option( $key, time(), '', false ) ) {
            return false;
        }
        set_transient( $key, 1, DAY_IN_SECONDS );

        $recorded_key         = 'beepti_job_hist_' . $job_id;
        $recorded             = get_transient( $recorded_key );
        $recorded             = is_array( $recorded ) ? $recorded : [];
        $recorded[ $post_id ] = true;
        set_transient( $recorded_key, $recorded, DAY_IN_SECONDS );

        return true;
    }

    /**
     * Drop the durable option locks once the job is terminal; the matching
     * transients remain for a day so a late poll cannot re-claim.
     *
     * @param array<int,int> $ordered
     */
    private function release_job_item_option_guards( string $job_id, array $ordered ): void {
        foreach ( $ordered as $post_id ) {
            $post_id = (int) $post_id;
            if ( $post_id <= 0 ) {
                continue;
            }
            delete_option( $this->job_item_guard_key( $job_id, $post_id ) );
        }
    }

    private function job_item_guard_key( string $job_id, int $post_id ): string {
        return 'beepti_ji_' . md5( $job_id . ':' . $post_id );
    }

    private function bust_stats(): void {
        delete_transient( 'beepti_stats' );
    }
}
