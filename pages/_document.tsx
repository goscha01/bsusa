import Document, { Html, Head, Main, NextScript, DocumentContext } from 'next/document';
import { detectLocaleFromPath, HTML_LANG } from '../lib/i18n';

const GTM_ID = 'GTM-KRPBP963';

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
          <script
            async
            src={`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`}
          />
          <script
            dangerouslySetInnerHTML={{
              __html: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`,
            }}
          />
        </Head>
        <body>
          <Main />
          <NextScript />
        </body>
      </Html>
    );
  }
}
