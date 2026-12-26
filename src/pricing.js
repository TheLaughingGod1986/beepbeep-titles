/**
 * The one place Titles tags pricing and upgrade links.
 *
 * Mirrors Alt Text's helper: plugin, utm_source=wp-plugin, utm_medium=titles
 * and utm_campaign=<surface>. Only fixed labels go in. No site URL, email,
 * licence or other personal data is ever added. PHP twin: includes/Pricing.php.
 */

export const PRICING_PLUGIN = 'titles';
export const PRICING_UTM_SOURCE = 'wp-plugin';
export const PRICING_UTM_MEDIUM = 'titles';
export const PRICING_DEFAULT_SURFACE = 'upgrade';

const PRICING_HOSTS = [ 'oppti.dev', 'www.oppti.dev' ];

/** Lower-case a surface label and keep only [a-z0-9_-]. */
export function pricingSurface( surface ) {
    const label = String( surface || '' ).toLowerCase().replace( /[^a-z0-9_-]/g, '' );
    return label || PRICING_DEFAULT_SURFACE;
}

/**
 * The attribution params for one surface (for a checkout request body or a link).
 *
 * @param {string} [surface] Where the link or button is shown, e.g. 'monthly-limit'.
 * @returns {{plugin:string, utm_source:string, utm_medium:string, utm_campaign:string}}
 */
export function pricingParams( surface ) {
    return {
        plugin: PRICING_PLUGIN,
        utm_source: PRICING_UTM_SOURCE,
        utm_medium: PRICING_UTM_MEDIUM,
        utm_campaign: pricingSurface( surface ),
    };
}

/**
 * Add the attribution params to an oppti.dev pricing or upgrade link. Links to
 * other hosts are returned unchanged, and params already on the link are kept.
 *
 * @param {string} url
 * @param {string} [surface]
 * @returns {string}
 */
export function withPricingParams( url, surface ) {
    const base = String( url || '' ).trim();
    if ( ! base ) {
        return '';
    }
    let parsed;
    try {
        parsed = new URL( base );
    } catch ( e ) {
        return base;
    }
    if ( ! PRICING_HOSTS.includes( parsed.hostname.toLowerCase() ) ) {
        return base;
    }
    const params = pricingParams( surface );
    Object.keys( params ).forEach( ( key ) => {
        if ( ! parsed.searchParams.get( key ) ) {
            parsed.searchParams.set( key, params[ key ] );
        }
    } );
    return parsed.toString();
}
