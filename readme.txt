=== OpptiAI Titles – AI SEO Titles and Meta Descriptions ===
Contributors: beepbeepv2
Tags: seo, ai seo, meta description, seo title, seo titles
Requires at least: 6.3
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.0.34
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

SEO title and meta description checker: find missing, duplicate and wrong-length titles and descriptions. No account needed.

== Description ==

https://www.youtube.com/watch?v=zUo5rRgYCZ4

**SEO title and meta description check, no account needed: find missing, duplicate and wrong-length titles and descriptions. Works next to Yoast, Rank Math and AIOSEO.**

OpptiAI Titles scans your published pages inside WordPress and gives you a metadata health score, a list of the pages that need attention, and the order to fix them in. The scan is local and does not need an account. When you want help writing, connect a free OpptiAI account and generate SEO titles and meta descriptions. They're saved through the SEO plugin you already use, and you can edit or undo them.

**Two more free audits from OpptiAI:** [OpptiAI Alt Text](https://wordpress.org/plugins/beepbeep-ai-alt-text-generator/) shows how many of your images have no alt text, and [OpptiAI Internal Linking](https://wordpress.org/plugins/opptiai-internal-linking/) finds orphan pages that no other page links to. Both scan your site before you sign up.

= Features =

**SEO health check (no account)**

Find pages with:

* Missing SEO titles
* Missing meta descriptions
* Duplicate titles
* Duplicate descriptions
* Titles that are too short or too long
* Meta descriptions outside recommended lengths

You also get an overall health score, priority recommendations and progress tracking as issues are resolved.

**AI titles and meta descriptions you can edit**

Generate search-friendly SEO titles and meta descriptions from the Dashboard or Advanced Library. Each result is saved straight away, and you can edit or undo it.

**Works with your SEO plugin**

OpptiAI Titles does not replace your SEO suite. It detects which SEO plugin is active and writes metadata through it.

**Manual editing (no account)**

Edit titles and meta descriptions yourself from one list, without opening each page.

**Bulk optimisation**

Select many pages, and generate titles and meta descriptions in one run. You can edit any of them afterwards. Bulk works within your allowance once your account is connected.

**Autopilot (paid)**

Autopilot writes titles and meta descriptions for new posts when they're published, in the tone you choose. Included in Starter, Growth and Agency.

**Simple to use**

* Simple setup
* Local system fonts, no remote font loading

= How it works =

1. Install and activate OpptiAI Titles.
2. Run the free health check to find missing titles, missing meta descriptions and pages needing review. No account required.
3. Fix pages by hand, or connect a free OpptiAI account when you want AI suggestions.
4. Generate titles and meta one page at a time or in bulk from the Dashboard or Advanced Library, then edit any you want to change.
5. Optionally upgrade for a higher allowance and **Autopilot** (Starter, Growth or Agency).

= SEO plugin compatibility =

* **Yoast SEO:** `_yoast_wpseo_title`, `_yoast_wpseo_metadesc`
* **Rank Math:** `rank_math_title`, `rank_math_description`
* **All in One SEO (AIOSEO):** native AIOSEO tables
* **No SEO plugin:** stores fallback title and meta in post meta

= Free to try =

* **No account needed:** the SEO health check, full reports, manual metadata editing and settings.
* **OpptiAI account:** a monthly allowance of AI generations, used one page at a time or in bulk, performed by the external OpptiAI service.
* **Starter:** a higher allowance and **Autopilot** for newly published posts.
* **Growth or Agency:** higher allowances and **Autopilot** for newly published posts.

See [plans](https://oppti.dev/docs/titles/plans).

= Part of OpptiAI =

OpptiAI Titles shares one OpptiAI account and credit wallet with [OpptiAI Alt Text](https://wordpress.org/plugins/beepbeep-ai-alt-text-generator/) and [OpptiAI Internal Linking](https://wordpress.org/plugins/opptiai-internal-linking/). Each plugin runs its own free audit first.

= Privacy =

AI-generated suggestions are created securely using OpptiAI services.

Only the content required to generate suggestions is processed. Page titles and content snippets are sent only when AI generation is requested, including when an administrator enables Autopilot and publishes content.

No personal visitor information is collected. See the External Services section for details.

== External Services ==
This plugin connects to the OpptiAI API to generate SEO titles and meta descriptions. AI generation is performed by the external service and is not performed locally by this plugin.

Service: OpptiAI API
Service URL: https://alttext-ai-backend.onrender.com
Website: https://oppti.dev
Purpose: Generate SEO title and meta description suggestions, connect an OpptiAI account, report available service credits, and manage service billing status.
When data is sent: When an administrator signs in or registers, checks service usage, requests AI generation, uses Autopilot on publication, opens billing functions, or submits the contact support form.
Data sent: Site URL; WordPress, PHP, and plugin versions; a pseudonymous installation/site identifier; connected account credentials or license key for authentication; selected post IDs; post title, current SEO title, current meta description, excerpt or content snippet, content type and section; generation preferences; and request metadata needed to provide the service. When the contact support form is submitted, the name, reply email address, and message entered by the administrator are also sent, together with a plugin diagnostics summary (site name and URL; WordPress, PHP, and plugin versions; active theme and SEO plugin; account connection status with a masked license suffix; the connected account email; the submitting admin user's display name, email, and roles; and recent plugin activity log entries) so support can troubleshoot the request.
Privacy Policy: https://oppti.dev/privacy
Terms of Use: https://oppti.dev/terms

Service: PostHog (usage stats, opt-in only)
Service URL: https://us.i.posthog.com
Purpose: Help us understand which features are used so we can improve OpptiAI Titles.
When data is sent: Only after an administrator chooses "Share usage stats" on the first-run card, or turns on "Share usage stats with OpptiAI" in Settings, Privacy. It is off by default, and nothing is sent or queued before you opt in. Turning it off stops sending immediately.
Data sent: Feature usage events (for example, which screen was opened or that a generation finished), the plugin, WordPress and PHP versions, and a pseudonymous installation identifier. Never page content, titles, meta descriptions, URLs, post IDs, search terms or personal data.
Privacy Policy: https://posthog.com/privacy
Terms of Use: https://posthog.com/terms

== Installation ==
1. Upload the `opptiai-titles` folder to `/wp-content/plugins/` or install from **Plugins → Add New** (WordPress.org slug: `opptiai-titles`).
2. Activate **OpptiAI Titles** through the **Plugins** menu in WordPress.
3. Open **OpptiAI Titles** in the admin sidebar.
4. Run your first free SEO health check to review missing SEO titles and meta descriptions.
5. Connect your OpptiAI account when you want to request AI generation.
6. Review recommendations and generate AI improvements.
7. Apply changes individually or in bulk.

= Custom backend (optional) =

To point the plugin at a staging or self-hosted backend, add this to `wp-config.php`:

`define( 'BEEPBEEP_TITLES_API_URL', 'https://your-backend.example.com' );`

== Frequently Asked Questions ==

= Can I get a reminder when my credits reset? =

When your dashboard shows a confirmed reset time, you can download a calendar file and add it to your calendar. Times are shown in UTC.

Site administrators can also request one email to their own WordPress profile address. Email reminders are off by default. Choose "Cancel email reminder" on the dashboard to cancel. If both OpptiAI Alt Text and OpptiAI Titles support reminders on the same site, you can cancel from either dashboard.

Your site uses WP-Cron and WordPress mail to send the reminder. Delivery depends on your site's mail settings and may be delayed on quiet sites. You need to request a new reminder for each reset.

= Do I need an account to run the SEO health check? =

No. The health check, reports and manual editing run in WordPress without an account. An OpptiAI account is only needed when you ask for AI suggestions.

= Does this replace my SEO plugin? =

No. OpptiAI Titles works alongside Yoast SEO, Rank Math or AIOSEO and writes through them. It helps you find and fix SEO title and meta description issues.

= Can I undo AI changes? =

Yes. Every generated title and description can be edited, and a generated change can be undone.

= Can I optimise existing content? =

Yes. The plugin analyses existing metadata and suggests improvements rather than replacing everything.

= Is bulk optimisation supported? =

Yes. Generate improvements across many pages in one run, then edit any you want to change. Bulk works within your monthly allowance; if a selection needs more than you have left, you can run part of it now.

= Is this an AI title generator for WordPress? =

Yes. You can request AI-generated SEO titles and meta descriptions from the Dashboard or Advanced Library. Generation uses the OpptiAI service and your available credits.

= Can it generate meta descriptions automatically? =

Yes, with Autopilot on a **Starter, Growth or Agency** plan. Autopilot requests titles and descriptions from the external service when new content is published. You can still scan and edit manually without an account. AI generation on demand is free to try with an OpptiAI account, one page at a time or in bulk.

= Do I need a paid plan to use the plugin? =

No. Scanning, full reports, manual metadata editing and settings need no account. AI generation, including bulk, is free to try with an OpptiAI account. Autopilot is included in Starter, Growth and Agency.

= Will this improve your Google rankings? =

No plugin can promise rankings. Better titles and descriptions can help improve **search appearance** and click-through potential when your pages already rank.

= What data is removed on uninstall? =

Plugin options and transients are removed. Data written through Yoast, Rank Math or AIOSEO is never deleted. The optional "Delete data on uninstall" setting removes the plugin's own fallback post meta.

= What PHP and WordPress versions are supported? =

Requires **WordPress 6.3+** and **PHP 7.4+**, tested up to **WordPress 7.1**.

= Are there other OpptiAI plugins? =

Yes, two more free audits. [OpptiAI Alt Text](https://wordpress.org/plugins/beepbeep-ai-alt-text-generator/) shows how many of your images have no alt text, free to try, before you sign up. [OpptiAI Internal Linking](https://wordpress.org/plugins/opptiai-internal-linking/) finds every orphan page in one scan, in WordPress, with no account and no credits.

== Screenshots ==

1. SEO title and meta description check before you connect an account: health score, missing and duplicate SEO titles and meta descriptions, and the pages to fix first.
2. OpptiAI Titles Home: SEO title and meta description health score, today's priorities, coverage stats and optimisation controls.
3. OpptiAI Titles Advanced Library: filter pages needing attention and generate SEO titles or meta descriptions in bulk.
4. OpptiAI Titles Autopilot: choose a tone and auto-generate on publish (Starter, Growth or Agency).
5. OpptiAI Titles Settings: account connection, shared OpptiAI credit wallet, notifications and support.

== Development Notes ==
Non-minified React source files and the npm build configuration are included in this plugin package. Production assets are compiled into `build/` with `@wordpress/scripts` using `npm run build`.

WordPress.org slug / install folder: `opptiai-titles`. The plugin text domain is `opptiai-titles`, the same as the slug. The REST namespace and internal admin slug remain `beepbeep-titles` for backwards compatibility with existing installs and options.

== Changelog ==

= 1.0.34 =
* The first SEO health check now explains which pages it covers and lets you retry if a scan fails.

= 1.0.33 =
* See your next confirmed credit reset time and download a calendar reminder.
* Site administrators can request or cancel a one-time email reminder.
* See your options when you have too few credits left for a full page.
* Fixed: show one clear message when titles can't be generated, instead of a success message.
* Improved: choosing a plan before you have an account now opens Create account, and keeps your chosen plan through sign-up.
* Improved: after checkout, your plan shows as pending until payment is confirmed, then as active.
* Improved: clearer wording when you reach your generation limit, with a See plans button.
* Improved: after your first title is applied, a short note explains how Autopilot works.
* Improved: clearer wording in the Help guide, Autopilot samples and rate limit messages.
* Improved: translation readiness. Text now uses the plugin's WordPress.org text domain.

= 1.0.32 =
* Improved: after you connect your account, the Library opens with your page and one Optimise button ready.
* Improved: clicking Optimise before you have an account takes you straight to creating one, then back to that page.
* New: a first-run card asks whether to share usage stats with OpptiAI. Usage stats never include your post content. No usage stats are shared unless you choose to, and you can change this any time in Settings, Privacy.
* Improved: works on PHP 7.4 and newer. Sites on an older PHP version see a notice instead of an error.
* Improved: clearer usage stats wording in Settings.

= 1.0.31 =
* New: a "More from Oppti" panel after you have a result, pointing to our other plugins.
* Improved: if you turn on usage analytics later, the plugin can send a one-time snapshot that it was activated.
* Fixed: titles and descriptions are confirmed as saved before the plugin shows success, including in bulk and Autopilot, and on sites with plain permalinks.

= 1.0.30 - 2026-10-22 =
* New: Autopilot for new posts is now included in Starter, as well as Growth and Agency.
* Fixed: Autopilot no longer replaces an SEO title you already have when only the meta description is missing.
* Fixed: Starter and Agency accounts see their own plan and Manage billing in Settings.
* Fixed: sign-up errors stay on screen so you can read them.
* Security hardening.

= 1.0.29 - 2026-10-12 =
* Privacy: usage stats are only sent after you opt in.

= 1.0.28 - 2026-10-12 =
* **Improved**: Sign-up question options.

= 1.0.27 - 2026-10-12 =
* **Added**: An optional "How did you find us?" question on the sign-up form. You can skip it.

= 1.0.26 - 2026-09-02 =
* US visitors (Cloudflare CF-IPCountry) see USD Titles paywall amounts and check out with USD Stripe price IDs; non-US / unknown country unchanged (GBP).

= 1.0.25 - 2026-08-21 =
* In-plugin By line is now OpptiAI linked to https://oppti.dev.

= 1.0.24 - 2026-08-18 =
* Signed-out first open shows the free health-check onboarding wizard when `onboarding_complete` is false (no longer gated on a connected account). Quotas, billing id `pro`, and Guest Library behaviour are unchanged.

= 1.0.23 - 2026-08-18 =
* Add a quiet Home Alt Text cross-sell for signed-in Free, Starter, and Growth: locked copy with CTA “Open Alt Text” when installed or “Get OpptiAI Alt Text” when not; links to the sibling admin page or WordPress.org. Hidden from guests and Agency. Plan grid and Free allowance are unchanged.
* Credit usage card: clearer low-balance messages as you near the end of this month's credits. Quiet footnote: “Credits count generations, including retries and alt text. Pages count what you applied.”
* Settings plan CTA: “View Growth plan” (billing id `pro` unchanged). Credit Wallet keeps usage_by_feature split; AltText row shows Open when installed; Internal Linking and Schema stay Not installed with no Get / Install / WP.org.

= 1.0.22 - 2026-08-18 =
* Rename user-facing paid plan name from Pro to Growth to match the live Free / Starter / Growth / Agency grid (oppti.dev and checkout). Billing plan id `pro` and Stripe checkout are unchanged.

= 1.0.21 - 2026-08-17 =
* Replace WordPress.org directory icons and banners with original OpptiAI Titles artwork (SEO title / health-check / text-lines). Icons are no longer byte-identical copies of OpptiAI Alt Text chart assets. Paid plans and slugs unchanged.

= 1.0.20 - 2026-08-17 =
* Correct user-facing branding from “OptiAI” to “OpptiAI” (including the health-score disclaimer). Internal namespaces, text domain, REST slug, and option names are unchanged.
* Prevent the signed-out Home / Audit screen from flashing a false “No published pages… / 0 scanned” state on first paint after a successful scan. Coverage stats are seeded from PHP and the empty copy only shows once loaded totals are known.
* Signed-out SEO Health Check / local scanning remains free and account-free. The Free plan monthly AI allowance is unchanged. Paid plans unchanged.

= 1.0.19 - 2026-08-17 =
* Raise the Free plan monthly AI allowance (user-facing defaults, paywall, and WordPress.org copy).
* SEO Health Check / signed-out scanning remains free and does not require an account or consume credits.
* Paid plan allowances and Autopilot gating are unchanged.

= 1.0.18 - 2026-08-02 =
* Add PostHog product analytics for Titles plugin activity (lifecycle, screens, generation, auth, billing, scans, autopilot).
* Events are consent-gated and forwarded server-side with `plugin_slug=opptiai-titles` so they sit alongside Alt Text in the shared OpptiAI PostHog project.

= 1.0.16 - 2026-07-14 =
* Remove remote Google Fonts loading from the admin screen; the plugin now uses local system font stacks only.
* Restrict the support contact endpoint to administrators and filter attached activity diagnostics by per-post edit permissions.
* Restrict the `/billing/info` REST endpoint to administrators (`manage_options`); account-level billing and subscription details are no longer exposed to editors.
* SEO Health Check workflows remain the core experience: health score dashboard, site-wide metadata audit, AI title/meta generation, and bulk optimisation.

= 1.0.15 - 2026-07-14 =
* Tighten the activity REST endpoint so returned activity entries are filtered by `current_user_can( 'edit_post', $post_id )`.

= 1.0.14 - 2026-07-10 =
* Rebrand: BeepBeep Titles is now **OpptiAI Titles**, part of the OpptiAI platform. Display naming only: plugin slug, settings, accounts, licenses, and data are unchanged and existing installs are unaffected.
* The shared credit balance is now presented as the OpptiAI Credit Wallet.

= 1.0.13 - 2026-07-08 =
* Remove all bundled analytics and session replay. The plugin no longer sends any usage data to analytics services.
* Complete uninstall cleanup: remove the local encryption key, disconnect flag, support log, and site identifier options.
* Store the plugin's site identifier under its own `beepti_` prefixed option instead of a shared unprefixed key.

= 1.0.12 - 2026-07-02 =
* Remove use of WordPress authentication salts for plugin fingerprints and local license storage.
* Tighten REST permissions for page listing and job polling so returned posts and job writes are limited to posts the current user can edit.

= 1.0.9 - 2026-06-25 =
* Standardise the admin screen container width across Home, Library, Autopilot, Settings, Billing, and the signed-out audit dashboard.

= 1.0.8 - 2026-06-24 =
* Send support-form messages through the OpptiAI backend mailer with local mail fallback.

= 1.0.7 - 2026-06-24 =
* Connect from an existing OpptiAI Alt Text license when signing in or creating an account.

= 1.0.6 - 2026-06-24 =
* Clear stale account-exists messages when switching from account creation to sign-in.

= 1.0.5 - 2026-06-24 =
* Avoid unauthenticated billing-plan requests on the signed-out audit screen.

= 1.0.4 - 2026-06-24 =
* Remove non-essential auth request headers for WordPress Playground compatibility.

= 1.0.3 - 2026-06-24 =
* Improve OpptiAI account login and registration compatibility in WordPress Playground by using minimal auth request headers.

= 1.0.2 - 2026-06-24 =
* Fix OpptiAI account registration error handling when the service returns a JSON error response.

= 1.0.1 - 2026-06-24 =
* Release package refresh for WordPress.org resubmission.

= 1.0.0 - 2026-06-16 =
* **Initial public release** of OpptiAI Titles for WordPress.
* SEO Health Dashboard with coverage stats and progress tracking.
* AI-powered SEO **title tag** and **meta description** generation.
* Site-wide SEO audit for missing, duplicate, and weak metadata.
* Bulk optimisation from the Advanced Library.
* React admin dashboard with Home, Library, Autopilot, and Settings screens.
* Signed-out **AI Metadata Audit** conversion dashboard with real scan KPIs.
* **Autopilot** mode for requesting external AI metadata on publish.
* SEO plugin integration: Yoast SEO, Rank Math, All in One SEO, plus fallback meta.
* Service-credit and billing integration for external AI generation.
* Onboarding wizard, Help modal, and contact support form with diagnostics.
* Activity log for latest optimisation history.
* Plugin Check and WordPress.org packaging readiness.

== Upgrade Notice ==

= 1.0.34 =
The first SEO health check now explains which pages it covers and lets you retry if a scan fails.

= 1.0.33 =
See when credits reset, set an optional reminder, and keep your chosen plan through sign-up.

= 1.0.32 =
Runs on PHP 7.4 and newer, opens the Library ready to optimise after you connect, and asks before sharing any usage stats.

= 1.0.31 =
Confirms titles and descriptions are saved before showing success, and adds a More from Oppti panel after your first result.

= 1.0.30 =
Starter now includes Autopilot for new posts, Autopilot keeps any SEO title you already have, and paid plans show correctly in Settings. Includes security hardening.

= 1.0.24 =
Signed-out first open now shows the free health-check wizard when onboarding is incomplete. Free allowance and plan ids unchanged.

= 1.0.23 =
Adds a quiet Home cross-sell to OpptiAI Alt Text for Free, Starter, and Growth (CTAs “Open Alt Text” / “Get OpptiAI Alt Text”); clearer low-balance usage copy; and Settings Growth plan / wallet alignment. No plan ids, slug, or Free allowance changes.

= 1.0.21 =
WordPress.org directory icons and banners now use original OpptiAI Titles artwork (distinct from OpptiAI AltText). No functional or plan changes.

= 1.0.20 =
Fixes OpptiAI branding in user-facing copy and stops the Home audit from flashing a false empty/0-scanned state on first paint. Free monthly allowance unchanged; signed-out scans stay account-free.

= 1.0.19 =
The Free plan monthly AI allowance is now higher. Signed-out SEO health scans remain free and account-free.

= 1.0.18 =
Adds PostHog product analytics for Titles plugin activity in the shared OpptiAI project.

= 1.0.16 =
Removes remote Google Fonts loading and tightens support diagnostics permissions.

= 1.0.15 =
Filters activity REST responses by per-post edit permissions.

= 1.0.14 =
BeepBeep Titles is now OpptiAI Titles: new name, same plugin. No action needed; settings, accounts, and licenses carry over unchanged.

= 1.0.13 =
Removes all bundled analytics and session replay, completes uninstall cleanup, and prefixes the plugin's site identifier option.

= 1.0.12 =
Addresses WordPress.org review feedback for auth salt handling and REST route permissions.

= 1.0.9 =
Standardises the admin screen container width across the plugin screens.

= 1.0.8 =
Sends support-form messages through the OpptiAI backend mailer with local mail fallback.

= 1.0.7 =
Connects from an existing OpptiAI Alt Text license during account connection.

= 1.0.6 =
Clears stale account-exists messages when switching from account creation to sign-in.

= 1.0.5 =
Avoids unauthenticated billing-plan requests on the signed-out audit screen.

= 1.0.4 =
Removes non-essential auth request headers for WordPress Playground compatibility.

= 1.0.3 =
Improves account login and registration compatibility in WordPress Playground.

= 1.0.2 =
Fixes account registration error handling for OpptiAI service responses.

= 1.0.1 =
Release package refresh for WordPress.org resubmission.

= 1.0.0 =
Initial release. Connect your OpptiAI account to scan your site and start generating SEO titles and meta descriptions.
