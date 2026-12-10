/**
 * Jest stub for @wordpress/i18n (a WordPress-provided external at runtime).
 * Returns the source string so unit tests can assert exact copy. _n picks the
 * singular or plural form and sprintf fills %d, %s and numbered placeholders,
 * so count-based copy can be tested.
 */
function sprintf( format, ...args ) {
	let next = 0;
	return String( format ).replace( /%(?:(\d+)\$)?[ds]/g, ( match, position ) => {
		const index = position ? Number( position ) - 1 : next++;
		return index < args.length ? String( args[ index ] ) : match;
	} );
}

module.exports = {
	__: ( s ) => s,
	_x: ( s ) => s,
	_n: ( single, plural, number ) => ( Number( number ) === 1 ? single : plural ),
	sprintf,
};
