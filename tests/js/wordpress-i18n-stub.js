/**
 * Jest stub for @wordpress/i18n (a WordPress-provided external at runtime).
 * Returns the source string so unit tests can assert exact copy.
 */
module.exports = {
	__: ( s ) => s,
	_x: ( s ) => s,
	_n: ( s ) => s,
	sprintf: ( s ) => s,
};
