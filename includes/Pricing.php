<?php
/**
 * The one place Titles tags pricing and upgrade links and checkout requests.
 *
 * Mirrors Alt Text's helper: plugin, utm_source=wp-plugin, utm_medium=titles and
 * utm_campaign=<surface>. Only fixed labels go in. No site URL, email, licence or
 * other personal data is ever added. JS twin: src/pricing.js.
 *
 * @package BeepBeep_Titles
 */

namespace BeepBeep_Titles;

defined( 'ABSPATH' ) || exit;

class Pricing {

    public const PLUGIN          = 'titles';
    public const UTM_SOURCE      = 'wp-plugin';
    public const UTM_MEDIUM      = 'titles';
    public const DEFAULT_SURFACE = 'upgrade';

    /** Lower-case a surface label and keep only [a-z0-9_-]. */
    public static function surface( $surface ): string {
        $label = is_scalar( $surface ) ? strtolower( preg_replace( '/[^a-z0-9_-]/i', '', (string) $surface ) ) : '';
        return $label !== '' ? $label : self::DEFAULT_SURFACE;
    }

    /**
     * Attribution params for one surface.
     *
     * @param mixed $surface Where the link or button is shown, e.g. 'monthly-limit'.
     * @return array<string,string>
     */
    public static function params( $surface = self::DEFAULT_SURFACE ): array {
        return [
            'plugin'       => self::PLUGIN,
            'utm_source'   => self::UTM_SOURCE,
            'utm_medium'   => self::UTM_MEDIUM,
            'utm_campaign' => self::surface( $surface ),
        ];
    }

    /**
     * Add the params to an oppti.dev pricing or upgrade link. Other hosts are
     * returned unchanged, and params already on the link are kept.
     *
     * @param mixed $surface
     */
    public static function with_params( string $url, $surface = self::DEFAULT_SURFACE ): string {
        $url = trim( $url );
        if ( $url === '' ) {
            return '';
        }
        $parts = wp_parse_url( $url );
        $host  = is_array( $parts ) && isset( $parts['host'] ) ? strtolower( (string) $parts['host'] ) : '';
        if ( $host !== 'oppti.dev' && $host !== 'www.oppti.dev' ) {
            return $url;
        }
        $existing = [];
        if ( ! empty( $parts['query'] ) ) {
            wp_parse_str( (string) $parts['query'], $existing );
        }
        $add = [];
        foreach ( self::params( $surface ) as $key => $value ) {
            if ( ! isset( $existing[ $key ] ) || (string) $existing[ $key ] === '' ) {
                $add[ $key ] = $value;
            }
        }
        return $add === [] ? $url : add_query_arg( $add, $url );
    }
}
