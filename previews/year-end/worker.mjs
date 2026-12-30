const mapPath = '/accidents/year-end'
const headers = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } })
    }
    if (url.pathname === '/' || url.pathname === mapPath + '/') {
      return new Response(null, { status: 302, headers: { ...headers, Location: mapPath } })
    }
    if (url.pathname === mapPath) {
      url.pathname = '/index.html'
    } else if (!/^\/assets\/[\w-]+\.(js|css)$/.test(url.pathname)) {
      return new Response(null, { status: 404, headers })
    }
    url.search = ''
    const asset = await env.ASSETS.fetch(new Request(url, { method: request.method }))
    const response = new Response(asset.body, asset)
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value)
    return response
  },
}
