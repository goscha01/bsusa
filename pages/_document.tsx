import Document, { Html, Head, Main, NextScript, DocumentContext } from 'next/document';
import { detectLocaleFromPath, HTML_LANG } from '../lib/i18n';

/**
 * Container identifier for Google Tag Manager, configured per environment
 * via `NEXT_PUBLIC_GTM_ID`. If the variable is unset the loader script is
 * omitted — preview builds, local dev, and any environment where analytics
 * isn't wanted silently skip GTM rather than loading a stale/wrong ID.
 *
 * The dataLayer bootstrap below ALWAYS runs so `lib/analytics.ts`'s
 * `push()` helpers continue to queue events safely even when GTM isn't
 * loaded — events are a no-op in that case.
 *
 * ## Why no gtag() shim
 *
 * Earlier revisions of this file defined `function gtag(){dataLayer.push(arguments);}`
 * and called `gtag('js', new Date())`. That shim is a holdover from the
 * old gtag.js pattern and does NOT cause duplicate events when running
 * under GTM:
 *   - `gtag('js', <date>)` pushes `['js', <date>]` into the array, which
 *     GTM does not recognize as a `{event: ...}` event — so it does not
 *     fire any tag, including the GA4 page_view.
 *   - GA4 page_view fires exactly once per navigation, driven by GTM's
 *     built-in `gtm.js` / `gtm.load` triggers via the GA4 Configuration
 *     tag.
 * So the shim was harmless but pointless. Removed in the GTM-migration PR
 * to prevent a future contributor from upgrading it into a parallel
 * `gtag('config', 'G-...')` call that would double-fire page_view.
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
          {/* dataLayer must exist before any tag pushes to it. */}
          <script
            dangerouslySetInnerHTML={{
              __html: `window.dataLayer = window.dataLayer || [];`,
            }}
          />
          {GTM_ID ? (
            <script
              async
              src={`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`}
            />
          ) : null}
        </Head>
        <body>
          <Main />
          <NextScript />
        </body>
      </Html>
    );
  }
}
