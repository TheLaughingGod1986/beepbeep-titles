<?php
/**
 * Dev-only: when the AI provider returns 503 UPSTREAM_RATE_LIMITED, the
 * plugin keeps the machine code for telemetry but shows Marketing's calm
 * copy to users. A 200 success still writes the result. 402 quota handling
 * is unchanged. Runs without WordPress; nothing is sent (wp_remote_request
 * is stubbed). PHP 7.4 syntax so it also runs on the 7.4 floor.
 */
namespace BeepBeep_Titles {
	final class AdminCountry { public static function country(): string { return 'GB'; } }
	class PostPresenter { public static function envelope( $post ) { return [ 'url' => '/about', 'h1' => 'About us', 'content_excerpt' => 'Body text' ]; } }
	class ActivityLog { public static function record( ...$a ) { $GLOBALS['g_activity']++; } }
	class Telemetry {
		public static function capture( $e, $p = [] ) { $GLOBALS['g_events'][] = [ $e, $p ]; }
		public static function generation_saved( $p ) { $GLOBALS['g_events'][] = [ 'title_meta_generated', $p ]; }
	}
}
namespace BeepBeep_Titles\Seo {
	class MetaWriter {
		public static function read( $id ) { return [ 'title' => '', 'meta' => '' ]; }
		public static function write_verified( $id, $t, $m, $fill = false ) { $GLOBALS['g_writes'][] = [ $id, $t, $m ]; return true; }
	}
}
namespace BeepBeep_Titles\Scoring { class Metadata_Scoring_Engine { public function run() {} } }
namespace OptiAI\Core\Scan {
	class Schema { public static function items_table_exists() { return false; } }
	class Scan_Repository { public function __construct( ...$a ) {} public function mark_optimised( ...$a ) {} }
	class History_Repository { public function __construct( ...$a ) {} public function record( ...$a ) {} }
}
namespace {
	define( 'ABSPATH', '/tmp/' );
	define( 'BEEPTI_API_BASE', 'https://api.invalid' );
	define( 'BEEPTI_VERSION', '1.0.32' );
	define( 'BEEPTI_PLUGIN_ID', 'titles' );
	define( 'BEEPTI_PLUGIN_TITLE', 'OpptiAI Titles' );
	define( 'BEEPTI_PLUGIN_CHANNEL', 'test' );
	$GLOBALS['wp_version'] = '6.8';
	$GLOBALS['g_opts'] = [
		'beepti_site_id'           => str_repeat( 'b', 32 ),
		'beepti_install_hash'      => 'install-1',
		'beepti_site_fingerprint'  => 'fp-1',
		'beepti_license_key'       => 'lic-test-1',
	];
	$GLOBALS['g_calls'] = [];
	$GLOBALS['g_reply'] = [ 'code' => 503, 'body' => '{"success":false,"code":"UPSTREAM_RATE_LIMITED","message":"exceeded your current quota"}' ];
	$GLOBALS['g_events'] = [];
	$GLOBALS['g_writes'] = [];
	$GLOBALS['g_activity'] = 0;

	class WP_Error {
		private $c; private $m; private $d;
		public function __construct( $c = '', $m = '', $d = null ) { $this->c = $c; $this->m = $m; $this->d = $d; }
		public function get_error_code() { return $this->c; }
		public function get_error_message() { return $this->m; }
		public function get_error_data() { return $this->d; }
	}
	class WP_REST_Request {
		private $p;
		public function __construct( array $p ) { $this->p = $p; }
		public function get_param( $k ) { return $this->p[ $k ] ?? null; }
	}
	class WP_REST_Response {
		public $data; public $status;
		public function __construct( $data = null, $status = 200 ) { $this->data = $data; $this->status = $status; }
	}
	function get_option( $k, $d = false ) { return $GLOBALS['g_opts'][ $k ] ?? $d; }
	function update_option( $k, $v, $a = null ) { $GLOBALS['g_opts'][ $k ] = $v; return true; }
	function delete_transient( $k ) { return true; }
	function home_url() { return 'https://site.example'; }
	function get_site_url() { return 'https://site.example'; }
	function is_multisite() { return false; }
	function get_bloginfo( $k ) { return 'Site'; }
	function wp_generate_uuid4() { return 'uuid'; }
	function wp_generate_password( $n = 12, $s = true ) { return 'pw'; }
	function wp_json_encode( $v ) { return json_encode( $v ); }
	function is_wp_error( $v ) { return $v instanceof WP_Error; }
	function sanitize_key( $k ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $k ) ); }
	function sanitize_text_field( $s ) { return trim( (string) $s ); }
	function __( $s, $d = null ) { return $s; }
	function get_post( $id ) { return $id ? (object) [ 'ID' => (int) $id, 'post_type' => 'page', 'post_title' => 'About us' ] : null; }
	function wp_remote_request( $url, $args ) {
		$GLOBALS['g_calls'][] = [ 'url' => $url, 'headers' => $args['headers'], 'body' => json_decode( $args['body'] ?? 'null', true ) ];
		return $GLOBALS['g_reply'];
	}
	function wp_remote_retrieve_response_code( $r ) { return $r['code']; }
	function wp_remote_retrieve_body( $r ) { return $r['body']; }

	$root = getenv( 'BEEPTI_ROOT' ) ?: dirname( __DIR__, 2 );
	require $root . '/includes/UserFacingErrors.php';
	require $root . '/includes/AutopilotGuard.php';
	require $root . '/includes/Api/Client.php';
	require $root . '/includes/Rest/ErrorResponder.php';
	require $root . '/includes/Rest/GenerateController.php';
	use BeepBeep_Titles\Api\Client;
	use BeepBeep_Titles\AutopilotGuard;
	use BeepBeep_Titles\Rest\ErrorResponder;
	use BeepBeep_Titles\Rest\GenerateController;
	use BeepBeep_Titles\UserFacingErrors;

	$fail = 0;
	function pf_check( $ok, $label ) { global $fail; if ( ! $ok ) { fwrite( STDERR, "FAIL: {$label}\n" ); $fail++; } else { echo "ok - {$label}\n"; } }

	$calm = "Couldn't generate right now. Please try again later.";

	// Helpers.
	pf_check( true === UserFacingErrors::is_provider_failure_code( 'UPSTREAM_RATE_LIMITED', 503 ), 'UPSTREAM_RATE_LIMITED is a provider failure' );
	pf_check( true === UserFacingErrors::is_provider_failure_code( 'provider_rate_limited', 0 ), 'provider_rate_limited is a provider failure' );
	pf_check( true === UserFacingErrors::is_provider_failure_code( '', 502 ), 'bare 5xx is a provider failure' );
	pf_check( false === UserFacingErrors::is_provider_failure_code( 'QUOTA_EXCEEDED', 402 ), '402 quota is not a provider failure' );
	pf_check( false === UserFacingErrors::is_provider_failure_code( 'RATE_LIMIT_EXCEEDED', 429 ), '429 user rate limit is not a provider failure' );
	pf_check( $calm === UserFacingErrors::provider_unavailable_message(), 'marketing copy is exact' );

	$provider_err = new WP_Error( 'beepti_api_error', 'exceeded your current quota', [ 'status' => 503, 'code' => 'UPSTREAM_RATE_LIMITED' ] );
	pf_check( true === UserFacingErrors::is_provider_failure( $provider_err ), 'WP_Error 503 is a provider failure' );
	pf_check( $calm === UserFacingErrors::notice_detail( $provider_err ), 'notice detail hides the OpenAI quota text' );
	pf_check( false === strpos( UserFacingErrors::notice_detail( $provider_err ), 'UPSTREAM_RATE_LIMITED' ), 'notice detail hides the raw code' );

	$quota_err = new WP_Error( 'beepti_api_error', 'No credits left', [ 'status' => 402, 'code' => 'QUOTA_EXCEEDED' ] );
	pf_check( true === AutopilotGuard::is_credit_error( $quota_err ), '402 is still a credit error' );
	pf_check( false === AutopilotGuard::is_credit_error( $provider_err ), '503 is not a credit error' );
	pf_check( false === UserFacingErrors::is_provider_failure( $quota_err ), '402 is not a provider failure' );

	$res = ErrorResponder::from_wp_error( $provider_err );
	pf_check( 503 === $res->status && 'UPSTREAM_RATE_LIMITED' === $res->data['code'], 'REST keeps the machine code' );
	pf_check( $calm === $res->data['message'], 'REST message is the marketing copy' );
	pf_check( false === strpos( json_encode( $res->data ), 'quota' ), 'REST body does not pass through provider quota text' );

	$quota_res = ErrorResponder::from_wp_error( $quota_err );
	pf_check( 402 === $quota_res->status && 'QUOTA_EXCEEDED' === $quota_res->data['code'], '402 status and code are unchanged' );
	pf_check( 'No credits left' === $quota_res->data['message'], '402 message is left as-is' );

	$ref    = new ReflectionClass( 'BeepBeep_Titles\\Api\\Client' );
	$client = $ref->newInstanceWithoutConstructor();
	$cfs    = $ref->getMethod( 'code_for_status' );
	$cfs->setAccessible( true );
	pf_check( 'SERVICE_UNAVAILABLE' === $cfs->invoke( $client, 503 ), 'status 503 maps to SERVICE_UNAVAILABLE when the body has no code' );
	pf_check( 'QUOTA_EXCEEDED' === $cfs->invoke( $client, 402 ), 'status 402 still maps to QUOTA_EXCEEDED' );

	// Live-shaped stub: signed-in generate against a 503 UPSTREAM_RATE_LIMITED body.
	$controller = new GenerateController( new Client() );
	$res = $controller->generate( new WP_REST_Request( [ 'post_id' => 7 ] ) );
	pf_check( 1 === count( $GLOBALS['g_calls'] ), 'one backend call for the 503' );
	pf_check( 503 === $res->status && 'UPSTREAM_RATE_LIMITED' === $res->data['code'], 'controller surfaces the 503 code' );
	pf_check( $calm === $res->data['message'], 'controller message is the marketing copy' );
	pf_check( [] === $GLOBALS['g_writes'] && 0 === $GLOBALS['g_activity'], 'failed 503 writes nothing' );

	// 200 success sanity check against the same stub harness.
	$GLOBALS['g_reply'] = [ 'code' => 200, 'body' => '{"success":true,"title":"About Us | Site","meta":"Who we are."}' ];
	$GLOBALS['g_writes'] = [];
	$res = $controller->generate( new WP_REST_Request( [ 'post_id' => 7 ] ) );
	pf_check( 200 === $res->status, '200 success still returns 200' );
	pf_check( 'About Us | Site' === ( $res->data['title'] ?? '' ), '200 success returns the generated title' );
	pf_check( [ 7, 'About Us | Site', 'Who we are.' ] === $GLOBALS['g_writes'][0], '200 success is written to the page' );

	if ( $fail ) { exit( 1 ); }
	echo "OK: provider failure state\n";
}
