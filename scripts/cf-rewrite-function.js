// CloudFront Function (viewer-request, runtime cloudfront-js-2.0).
//
// 1) Canonical host 301: bsusa.org / www.bsusa.org -> www.betterstartusa.org
//    with path + query preserved. Legacy acronym domain is kept registered
//    + CloudFront-aliased forever so existing links keep working.
// 2) Emit real HTTP 301 redirects for the four legacy program slugs that
//    were renamed in the 2026-12 program expansion. The query string is
//    preserved so Ad-Grants campaign tags survive the redirect.
// 3) Rewrite trailing-slash and extension-less URIs to serve the matching
//    index.html out of S3.
//
// Deploy with:
//   aws cloudfront update-function --name bsusa-rewrite-index \
//     --if-match <etag> --function-config Comment="",Runtime=cloudfront-js-2.0 \
//     --function-code fileb://scripts/cf-rewrite-function.js
//   aws cloudfront publish-function --name bsusa-rewrite-index --if-match <etag>
// Then associate with the default cache behavior (already associated if the
// function is live on the distribution).

var REDIRECTS = {
  '/programs/newcomer-orientation': '/programs/life-in-america/',
  '/programs/newcomer-orientation/': '/programs/life-in-america/',
  '/programs/career-pathways': '/programs/career/',
  '/programs/career-pathways/': '/programs/career/',
  '/programs/hands-on-trade-training': '/programs/career/',
  '/programs/hands-on-trade-training/': '/programs/career/',
  '/programs/small-business-support': '/programs/start-business/',
  '/programs/small-business-support/': '/programs/start-business/',
};

function buildQs(request) {
  if (!request.querystring) return '';
  var parts = [];
  for (var k in request.querystring) {
    var v = request.querystring[k];
    if (v && v.value !== undefined) parts.push(k + '=' + v.value);
  }
  return parts.length ? '?' + parts.join('&') : '';
}

function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var hostHeader = request.headers.host;
  var host = hostHeader ? hostHeader.value : '';

  if (host === 'bsusa.org' || host === 'www.bsusa.org') {
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: {
        'location': { value: 'https://www.betterstartusa.org' + uri + buildQs(request) },
        'cache-control': { value: 'public, max-age=3600' },
      },
    };
  }

  var target = REDIRECTS[uri];
  if (target) {
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: {
        'location': { value: target + buildQs(request) },
        'cache-control': { value: 'public, max-age=3600' },
      },
    };
  }

  if (uri.endsWith('/')) {
    request.uri = uri + 'index.html';
  } else if (!uri.includes('.')) {
    request.uri = uri + '/index.html';
  }

  return request;
}
