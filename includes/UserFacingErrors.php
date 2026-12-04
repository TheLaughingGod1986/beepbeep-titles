<?php
/**
 * User-facing copy for generation errors.
 *
 * Backend codes and provider messages stay in telemetry and in the JSON
 * `code` field. They are never shown in the admin UI.
 *
 * @package BeepBeep_Titles
 */

namespace BeepBeep_Titles;

defined( 'ABSPATH' ) || exit;

class UserFacingErrors {

    /**
     * Marketing copy for a provider / 5xx outage (OpenAI down, 503
     * UPSTREAM_RATE_LIMITED, and similar). Do not add timing claims or
     * upgrade wording here.
     */
    public static function provider_unavailable_message(): string {
        return __( "Couldn't generate right now. Please try again later.", 'beepbeep-titles' );
    }

    /**
     * True when the failure is the AI provider or an upstream 5xx, not the
     * site's own plan (402 / QUOTA_EXCEEDED stays a credit error).
     *
     * @param \WP_Error $error Client error.
     */
    public static function is_provider_failure( $error ): bool {
        if ( ! ( $error instanceof \WP_Error ) ) {
            return false;
        }
        $data   = $error->get_error_data();
        $data   = is_array( $data ) ? $data : [];
        $code   = (string) ( $data['code'] ?? '' );
        $status = (int) ( $data['status'] ?? 0 );
        return self::is_provider_failure_code( $code, $status );
    }

    /**
     * @param string $code   Backend or transport error code.
     * @param int    $status HTTP status.
     */
    public static function is_provider_failure_code( string $code, int $status = 0 ): bool {
        if ( $status >= 500 && $status <= 599 ) {
            return true;
        }
        $norm = strtoupper( str_replace( '-', '_', $code ) );
        if ( strpos( $norm, 'UPSTREAM_' ) === 0 ) {
            return true;
        }
        return in_array(
            $norm,
            [
                'PROVIDER_RATE_LIMITED',
                'SERVICE_UNAVAILABLE',
                'SERVER_ERROR',
                'INTERNAL_ERROR',
            ],
            true
        );
    }

    /**
     * Detail line for an Autopilot (or other) admin notice. Provider and 5xx
     * failures get the calm marketing sentence; other errors keep their
     * message unless that message is itself a raw code.
     *
     * @param \WP_Error $error Client error.
     */
    public static function notice_detail( $error ): string {
        if ( self::is_provider_failure( $error ) ) {
            return self::provider_unavailable_message();
        }
        $message = '';
        if ( $error instanceof \WP_Error ) {
            $message = trim( (string) $error->get_error_message() );
        }
        if ( $message === '' || self::looks_like_error_code( $message ) ) {
            return __( "Couldn't generate. Please try again later.", 'beepbeep-titles' );
        }
        return $message;
    }

    /**
     * True when a string is a bare machine code (e.g. UPSTREAM_RATE_LIMITED)
     * rather than a sentence.
     */
    public static function looks_like_error_code( string $text ): bool {
        $trimmed = trim( $text );
        if ( $trimmed === '' ) {
            return false;
        }
        return (bool) preg_match( '/^[A-Z][A-Z0-9_]{2,}$/', $trimmed );
    }
}
