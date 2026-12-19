import Document, { Html, Head, Main, NextScript, DocumentContext } from 'next/document';
import { detectLocaleFromPath, HTML_LANG } from '../lib/i18n';

/**
 * Container identifier for Google Tag Manager, configured per environment
 * via `NEXT_PUBLIC_GTM_ID`. If the variable is unset the loader script is
 * omitted — preview builds, local dev, and any environment where analytics
 * isn't wanted silently skip GTM rather than loading a stale/wrong ID.
 *
 * The bootstrap below is Google's documented GTM installation snippet,
 * adapted for Next.js SSG. It MUST push `{ 'gtm.start': ..., event: 'gtm.js' }`
 * to the data layer BEFORE loading gtm.js. The `gtm.js` event is the
 * primary trigger that the Google Tag's internal destination (`__dest_ga` +
 * `__ccd_em_*`) is rule-bound to — without it, those tags wait forever and
 * no `/g/collect` request is ever emitted. See the reproduction in
 * `scripts/gtm-snippet-comparison.mjs`.
 */
const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID;

interface Props {
  htmlLang: string;
  /**
   * True when the current page is in a category where we deliberately
   * suppress GTM, GA4 auto-collection, enhanced measurement and advertising
   * tags. See {@link isSensitivePathname}.
   */
  isSensitive: boolean;
}

/**
 * Routes where analytics must NOT auto-collect page URL / title / referrer /
 * link destinations / form interactions.
 *
 * Two trees are sensitive:
 *
 *   - `/opportunities/*` — opportunity titles and slugs can disclose
 *     disability-related conditions (e.g. "Adaptive Swimming Lessons
 *     for Children with Autism") that must not reach GA4, GTM, Google
 *     Ads or any third-party analytics surface.
 *   - `/admin/*` — the administrative interface displays real applicant
 *     PII and admin workflow URLs. Blocking GTM here prevents the GA4
 *     page_view stream from ever including application reference ids
 *     or admin page paths.
 *
 * The matcher runs at SSG time against `ctx.pathname` — the compile-time
 * route pattern (e.g. `/opportunities/[slug]`) — so every statically
 * exported sensitive HTML file is emitted without the GTM loader, and
 * no runtime check can accidentally flip it back on.
 *
 * Donation conversion tracking is explicitly preserved: `/donate/*` is
 * never classified as sensitive.
 */
export function isSensitivePathname(pathname: string | undefined | null): boolean {
  if (!pathname) return false;
  if (/^\/(ru\/|es\/)?opportunities(\/|$|\[)/.test(pathname)) return true;
  if (/^\/admin(\/|$|\[)/.test(pathname)) return true;
  // Story submission carries a beneficiary token in the query string and
  // their written feedback in the body — treat the whole /stories/submit
  // surface as sensitive so GTM never fires and the referrer is stripped.
  if (/^\/(ru\/|es\/)?stories\/submit(\/|$)/.test(pathname)) return true;
  return false;
}

export default class BsusaDocument extends Document<Props> {
  static async getInitialProps(ctx: DocumentContext) {
    const initialProps = await Document.getInitialProps(ctx);
    // `ctx.pathname` is the compile-time route (`/ru/about`) during SSG —
    // matches what useLocale reads at runtime, so initial HTML and client
    // state agree.
    const locale = detectLocaleFromPath(ctx.pathname || '/');
    const isSensitive = isSensitivePathname(ctx.pathname);
    return { ...initialProps, htmlLang: HTML_LANG[locale], isSensitive };
  }

  render() {
    const { isSensitive } = this.props;
    return (
      <Html lang={this.props.htmlLang}>
        <Head>
          {/*
            Sensitive routes get a referrer policy that strips the path when
            the user navigates anywhere else — same-origin or cross-origin.
            `origin` policy sends only `https://www.betterstartusa.org/` as
            the HTTP Referer header and populates `document.referrer` with
            just the origin on the destination page, so GA4's automatic
            `page_referrer` on the NEXT page cannot reveal that the user was
            on an opportunity page.
          */}
          {isSensitive && <meta name="referrer" content="origin" />}

          {GTM_ID && !isSensitive ? (
            <script
              // Google's official GTM snippet, verbatim except for the ID
              // substitution. Initializes dataLayer, pushes the required
              // `gtm.js` event with a start timestamp, then injects the
              // async gtm.js loader into <head>.
              dangerouslySetInnerHTML={{
                __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`,
              }}
            />
          ) : (
            // Sensitive route OR GTM not configured: still create the
            // dataLayer so `lib/analytics.ts` `push()` helpers don't throw.
            // On sensitive routes nothing consumes the queue — no gtm.js is
            // loaded, no network tags fire. The queue is discarded on
            // navigation to a non-sensitive route (see pages/_app.tsx).
            <script
              dangerouslySetInnerHTML={{
                __html: `window.dataLayer = window.dataLayer || [];`,
              }}
            />
          )}
        </Head>
        <body>
          <Main />
          <NextScript />
        </body>
      </Html>
    );
  }
}
