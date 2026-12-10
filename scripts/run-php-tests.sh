#!/usr/bin/env bash
# Dev-only PHP smoke tests (excluded from release via .distignore).
set -euo pipefail

cd "$(dirname "$0")/.."
export BEEPTI_ROOT="$(pwd)"

php <<'PHP'
<?php
$root = getenv( 'BEEPTI_ROOT' );
if ( ! is_string( $root ) || $root === '' ) {
	fwrite( STDERR, "FAIL: BEEPTI_ROOT not set\n" );
	exit( 1 );
}

if ( ! function_exists( 'sanitize_text_field' ) ) {
	function sanitize_text_field( $str ) {
		return trim( preg_replace( '/<[^>]*>/', '', (string) $str ) );
	}
}
if ( ! function_exists( 'sanitize_textarea_field' ) ) {
	function sanitize_textarea_field( $str ) {
		return trim( (string) $str );
	}
}

require $root . '/includes/SettingsSanitizer.php';

use BeepBeep_Titles\SettingsSanitizer;

function beepti_test_assert_eq( mixed $expected, mixed $actual, string $label ): void {
	if ( $expected !== $actual ) {
		fwrite( STDERR, "FAIL: {$label}\n  expected: " . var_export( $expected, true ) . "\n  actual:   " . var_export( $actual, true ) . "\n" );
		exit( 1 );
	}
}

$patch = SettingsSanitizer::sanitize_patch( [
	'tone'                => '<script>alert(1)</script>direct',
	'auto_generate'       => 'yes',
	'custom_instructions' => "  hello\nworld  ",
	'unknown_key'         => 'ignored',
] );

beepti_test_assert_eq( null, $patch['tone'] ?? null, 'invalid tone skipped' );
beepti_test_assert_eq( true, $patch['auto_generate'], 'auto_generate coerced to bool' );
beepti_test_assert_eq( 'hello world', $patch['custom_instructions'], 'custom_instructions trimmed' );
beepti_test_assert_eq( null, $patch['unknown_key'] ?? null, 'unknown key ignored' );

$valid = SettingsSanitizer::sanitize_patch( [ 'tone' => 'direct', 'title_length' => 'standard' ] );
beepti_test_assert_eq( 'direct', $valid['tone'], 'valid tone kept' );
beepti_test_assert_eq( 'standard', $valid['title_length'], 'valid title_length kept' );

$legacy = SettingsSanitizer::normalize_settings( [
	'notifications' => [
		'new_page'   => true,
		'digest'     => '1',
		'limit_warn' => false,
	],
] );
beepti_test_assert_eq( true, $legacy['notify_new_pages'], 'legacy new_page → notify_new_pages' );
beepti_test_assert_eq( true, $legacy['weekly_digest'], 'legacy digest → weekly_digest' );
beepti_test_assert_eq( false, $legacy['notify_quota_warning'], 'legacy limit_warn → notify_quota_warning' );
beepti_test_assert_eq( null, $legacy['notifications'] ?? null, 'legacy notifications key removed' );

$flat_wins = SettingsSanitizer::normalize_settings( [
	'notify_new_pages' => false,
	'notifications'    => [ 'new_page' => true ],
] );
beepti_test_assert_eq( false, $flat_wins['notify_new_pages'], 'flat key wins over legacy nested' );

echo "OK: SettingsSanitizer\n";

$contents = file_get_contents( $root . '/uninstall.php' );
if ( $contents === false ) {
	fwrite( STDERR, "FAIL: could not read uninstall.php\n" );
	exit( 1 );
}

$required = [
	'beepti_license_key',
	'beepti_account_email',
	'beepti_install_hash',
	'beepti_site_fingerprint',
	'beepti_settings',
	'beepti_seo_plugin',
	'beepti_last_scan',
	'beepti_db_version',
];

foreach ( $required as $option ) {
	if ( ! str_contains( $contents, "'{$option}'" ) ) {
		fwrite( STDERR, "FAIL: uninstall.php missing option {$option}\n" );
		exit( 1 );
	}
}

echo "OK: uninstall.php lists all required options\n";
PHP

php tests/php/telemetry-consent-test.php
php tests/php/telemetry-optin-toggle-test.php
php tests/php/telemetry-browser-strip-test.php
php tests/php/review-prompt-test.php
php tests/php/admin-country-test.php
php tests/php/support-inbox-test.php
php tests/php/telemetry-anonymous-test.php
php tests/php/request-source-test.php
php tests/php/autopilot-fill-test.php
php tests/php/more-from-oppti-test.php

php tests/php/post-presenter-identity-test.php

# 1.0.32
php tests/php/guest-first-result-test.php
php tests/php/php74-floor-test.php
php tests/php/consent-card-test.php
php tests/php/telemetry-payload-content-test.php
php tests/php/generation-persistence-test.php
php tests/php/provider-failure-state-test.php
php tests/php/pricing-params-test.php
