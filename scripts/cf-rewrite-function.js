// CloudFront Function (viewer-request, runtime cloudfront-js-2.0).
//
// 1) Emit real HTTP 301 redirects for the four legacy program slugs that
//    were renamed in the 2026-12 program expansion. The query string is
//    preserved so Ad-Grants campaign tags survive the redirect.
// 2) Rewrite trailing-slash and extension-less URIs to serve the matching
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

function handler(event) {
  var request = event.request;
  var uri = request.uri;

  var target = REDIRECTS[uri];
  if (target) {
    // Preserve query parameters so paid-ad campaign tags survive.
    var qs = '';
    if (request.querystring) {
      var parts = [];
      for (var k in request.querystring) {
        var v = request.querystring[k];
        if (v && v.value !== undefined) parts.push(k + '=' + v.value);
      }
      if (parts.length) qs = '?' + parts.join('&');
    }
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: {
        'location': { value: target + qs },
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
