<?php
/**
 * Dev-only (1.0.33): the one pricing helper. plugin=titles plus utm_source,
 * utm_medium and utm_campaign on pricing links and on the checkout request,
 * fixed labels only, other hosts untouched. Runs without WordPress; nothing is sent.
 */
namespace BeepBeep_Titles {
	final class AdminCountry { public static function country(): string { return 'GB'; } public static function resolve(): array { return [ 'country' => 'GB', 'source' => 'test' ]; } }
}
namespace {
	define( 'ABSPATH', '/tmp/' );
	define( 'BEEPTI_API_BASE', 'https://api.invalid' );
	define( 'BEEPTI_VERSION', '1.0.33' );
	define( 'BEEPTI_PLUGIN_ID', 'titles' );
	define( 'BEEPTI_PLUGIN_TITLE', 'OpptiAI Titles' );
	define( 'BEEPTI_PLUGIN_CHANNEL', 'test' );
	$GLOBALS['wp_version'] = '6.8';
	$GLOBALS['pp_opts']    = [ 'beepti_license_key' => 'lic-test', 'beepti_site_id' => str_repeat( 'a', 32 ), 'beepti_install_hash' => 'ih', 'beepti_site_fingerprint' => 'fp' ];
	$GLOBALS['pp_bodies']  = [];
	class WP_Error { public function __construct( ...$a ) {} public function get_error_message() { return ''; } }
	function get_option( $k, $d = false ) { return $GLOBALS['pp_opts'][ $k ] ?? $d; }
	function update_option( $k, $v, $a = null ) { $GLOBALS['pp_opts'][ $k ] = $v; return true; }
	function home_url() { return 'https://site.example'; }
	function wp_generate_uuid4() { return 'uuid'; }
	function wp_generate_password( $n = 12, $s = true ) { return 'pw'; }
	function wp_json_encode( $v ) { return json_encode( $v ); }
	function is_wp_error( $v ) { return $v instanceof WP_Error; }
	function __( $s, $d = null ) { return $s; }
	function wp_parse_url( $u ) { return parse_url( $u ); }
	function wp_parse_str( $s, &$out ) { parse_str( $s, $out ); }
	function add_query_arg( $args, $url ) { return $url . ( false === strpos( $url, '?' ) ? '?' : '&' ) . http_build_query( $args ); }
	function wp_remote_request( $url, $args ) { $GLOBALS['pp_bodies'][] = [ $url, json_decode( (string) ( $args['body'] ?? '' ), true ) ]; return [ 'code' => 200, 'body' => '{"success":true}' ]; }
	function wp_remote_retrieve_response_code( $r ) { return $r['code']; }
	function wp_remote_retrieve_body( $r ) { return $r['body']; }

	$root = dirname( __DIR__, 2 );
	require $root . '/includes/Api/Client.php';
	require $root . '/includes/Pricing.php';
	use BeepBeep_Titles\Api\Client;
	use BeepBeep_Titles\Pricing;

	function pp_assert( $cond, $label ) {
		if ( ! $cond ) { fwrite( STDERR, "FAIL: {$label}
" ); exit( 1 ); }
	}

	// 1. Fixed params.
	pp_assert( [ 'plugin' => 'titles', 'utm_source' => 'wp-plugin', 'utm_medium' => 'titles', 'utm_campaign' => 'monthly-limit' ] === Pricing::params( 'monthly-limit' ), 'params carry plugin and utm' );
	pp_assert( 'upgrade' === Pricing::params()['utm_campaign'], 'default campaign is upgrade' );
	pp_assert( 'upgrade' === Pricing::surface( '' ) && 'upgrade' === Pricing::surface( null ) && 'upgrade' === Pricing::surface( [ 'x' ] ), 'empty or odd surface falls back' );
	pp_assert( 'paywallmodal' === Pricing::surface( 'Paywall Modal!' ), 'surface keeps only safe characters' );
	pp_assert( [ 'plugin', 'utm_campaign', 'utm_medium', 'utm_source' ] === ( function () { $k = array_keys( Pricing::params( 'x' ) ); sort( $k ); return $k; } )(), 'no personal data keys' );

	// 2. Links.
	$out = Pricing::with_params( 'https://oppti.dev/pricing', 'settings' );
	parse_str( (string) parse_url( $out, PHP_URL_QUERY ), $q );
	pp_assert( 'titles' === $q['plugin'] && 'wp-plugin' === $q['utm_source'] && 'titles' === $q['utm_medium'] && 'settings' === $q['utm_campaign'], 'oppti.dev link is tagged' );
	pp_assert( 'https://example.com/pricing' === Pricing::with_params( 'https://example.com/pricing', 'settings' ), 'other hosts are unchanged' );
	pp_assert( '' === Pricing::with_params( '  ', 'x' ), 'empty link stays empty' );
	$kept = Pricing::with_params( 'https://oppti.dev/pricing?utm_campaign=mail', 'settings' );
	parse_str( (string) parse_url( $kept, PHP_URL_QUERY ), $q2 );
	pp_assert( 'mail' === $q2['utm_campaign'] && 'titles' === $q2['plugin'], 'existing params are kept' );

	// 3. Checkout request carries them, with plugin_id titles.
	$client = new Client();
	$client->create_checkout( 'price_x', 'https://site.example/ok', 'https://site.example/cancel', 'starter', 'monthly-limit' );
	[ $url, $body ] = end( $GLOBALS['pp_bodies'] );
	pp_assert( str_ends_with( $url, '/billing/checkout' ), 'checkout hits /billing/checkout' );
	pp_assert( 'titles' === $body['plugin'] && 'wp-plugin' === $body['utm_source'] && 'titles' === $body['utm_medium'] && 'monthly-limit' === $body['utm_campaign'], 'checkout body carries plugin and utm' );
	pp_assert( 'titles' === $body['plugin_id'], 'checkout body sends plugin_id titles' );
	$client->create_checkout( 'price_x', 'https://site.example/ok', 'https://site.example/cancel', 'starter' );
	[ , $body ] = end( $GLOBALS['pp_bodies'] );
	pp_assert( 'upgrade' === $body['utm_campaign'], 'checkout default campaign is upgrade' );

	echo "OK: pricing params helper (params, links, checkout body)
";
}
