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
}

export default class BsusaDocument extends Document<Props> {
  static async getInitialProps(ctx: DocumentContext) {
    const initialProps = await Document.getInitialProps(ctx);
    // `ctx.pathname` is the compile-time route (`/ru/about`) during SSG —
    // matches what useLocale reads at runtime, so initial HTML and client
    // state agree.
    const locale = detectLocaleFromPath(ctx.pathname || '/');
    return { ...initialProps, htmlLang: HTML_LANG[locale] };
  }

  render() {
    return (
      <Html lang={this.props.htmlLang}>
        <Head>
          {GTM_ID ? (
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
            // GTM not configured: still create the dataLayer so
            // `lib/analytics.ts` `push()` helpers queue events safely.
            // When GTM is later enabled, the queue flushes.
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
