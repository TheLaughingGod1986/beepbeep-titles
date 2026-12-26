<?php
/**
 * A single, administrator-requested reminder for the site's shared wallet.
 * WordPress owns the schedule. Neither plugin stores an email address.
 */

namespace BeepBeep_Titles;

defined( 'ABSPATH' ) || exit;

final class Credit_Reminder {
    private const HOOK = 'beepti_credit_reminder';
    private const OTHER_HOOK = 'bbai_credit_reminder';

    public static function init(): void {
        add_action( 'admin_post_' . self::HOOK, [ self::class, 'change' ] );
        add_action( self::HOOK, [ self::class, 'deliver' ], 10, 2 );
    }

    public static function deactivate(): void {
        wp_unschedule_hook( self::HOOK );
    }

    // A change of site, administrator address or salts invalidates old requests.
    private static function args( \WP_User $user ): array {
        return [ (int) $user->ID, wp_hash( home_url() . '|' . $user->user_email ) ];
    }

    public static function controls(): ?array {
        if ( ! current_user_can( 'manage_options' ) ) {
            return null;
        }
        $args = self::args( wp_get_current_user() );
        $pending = wp_next_scheduled( self::HOOK, $args ) ?: wp_next_scheduled( self::OTHER_HOOK, $args );
        return [
            'url'     => admin_url( 'admin-post.php' ),
            'action'  => self::HOOK,
            'nonce'   => wp_create_nonce( self::HOOK ),
            'pending' => $pending ?: 0,
        ];
    }

    public static function change(): void {
        $method = isset( $_SERVER['REQUEST_METHOD'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) : '';
        if ( 'POST' !== $method || ! current_user_can( 'manage_options' ) ) {
            wp_die( esc_html__( 'Administrator access required.', 'opptiai-titles' ), '', [ 'response' => 403 ] );
        }
        check_admin_referer( self::HOOK );
        $args = self::args( wp_get_current_user() );
        $choice = isset( $_POST['choice'] ) && is_string( $_POST['choice'] ) ? sanitize_key( wp_unslash( $_POST['choice'] ) ) : '';
        $ok = false;
        if ( 'cancel' === $choice ) {
            $own = wp_clear_scheduled_hook( self::HOOK, $args );
            $other = wp_clear_scheduled_hook( self::OTHER_HOOK, $args );
            $ok = false !== $own && false !== $other;
        } elseif ( 'schedule' === $choice ) {
            $shown = isset( $_POST['reset'] ) && is_string( $_POST['reset'] ) ? absint( wp_unslash( $_POST['reset'] ) ) : 0;
            $reset = self::confirmed_reset();
            if ( $reset > time() && $shown === $reset && is_email( wp_get_current_user()->user_email ) ) {
                $existing = wp_next_scheduled( self::HOOK, $args ) ?: wp_next_scheduled( self::OTHER_HOOK, $args );
                $ok = $existing ? $existing === $reset : wp_schedule_single_event( $reset, self::HOOK, $args );
            }
        }
        if ( ! $ok ) {
            wp_die( esc_html__( 'Could not update the reminder. Reload the dashboard and try again.', 'opptiai-titles' ), '', [ 'back_link' => true ] );
        }
        wp_safe_redirect( admin_url( 'admin.php?page=beepbeep-titles' ) );
        exit;
    }

    private static function confirmed_reset(): int {
        $client = new Api\Client();
        if ( ! $client->has_license() ) {
            return 0;
        }
        $quota = $client->quota();
        if ( ! is_array( $quota ) || ! empty( $quota['is_trial'] ) || 'trial' === ( $quota['plan'] ?? '' )
            || false === ( $quota['success'] ?? true ) ) {
            return 0;
        }
        $raw = $quota['reset_date'] ?? null;
        if ( ! is_string( $raw ) || ! preg_match( '/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/D', $raw ) ) {
            return 0;
        }
        try {
            $date = new \DateTimeImmutable( $raw );
            $errors = \DateTimeImmutable::getLastErrors();
            return $errors && ( $errors['warning_count'] || $errors['error_count'] ) ? 0 : $date->getTimestamp();
        } catch ( \Exception $e ) {
            return 0;
        }
    }

    public static function deliver( int $id, string $fingerprint ): void {
        $user = get_userdata( $id );
        if ( ! $user || ! user_can( $user, 'manage_options' ) || ! is_email( $user->user_email )
            || ! hash_equals( self::args( $user )[1], $fingerprint ) || ! ( new Api\Client() )->has_license() ) {
            return;
        }
        wp_mail(
            $user->user_email,
            __( 'Your OpptiAI credit reminder', 'opptiai-titles' ),
            __( 'You asked for a one-time reminder to check your monthly credits. Open your WordPress dashboard to see the current balance.', 'opptiai-titles' )
                . "\n\n" . admin_url( 'admin.php?page=beepbeep-titles' )
        );
    }
}
