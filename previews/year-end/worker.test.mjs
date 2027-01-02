import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import worker from './worker.mjs'

const map = '/accidents/year-end'
const request = (path, method = 'GET') => new Request('https://preview.example' + path, { method })
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

test('only the PR 376 static bundle is bound, with routing before asset handling', () => {
  const config = JSON.parse(read('./wrangler.json'))
  assert.equal(config.name, 'pathguardian-pr-376')
  assert.equal(config.workers_dev, true)
  assert.equal(config.preview_urls, false)
  assert.equal(config.assets.run_worker_first, true)
  assert.equal(config.assets.directory, './dist')
  assert.equal(config.assets.not_found_handling, 'none')
  for (const key of ['routes', 'services', 'd1_databases', 'r2_buckets', 'vars', 'kv_namespaces']) {
    assert.equal(config[key], undefined)
  }
})

test('product pages, APIs, service worker and raw entry are never forwarded', async () => {
  for (const path of ['/landing', '/map', '/login', '/accidents', map + '/other', '/api', '/api/accidents',
    '/sw.js', '/manifest.webmanifest', '/sitemap.xml', '/index.html', '/_next/static/main.js', '/assets/index.js.map']) {
    const res = await worker.fetch(request(path), {})
    assert.equal(res.status, 404, path)
    assert.equal(res.headers.get('location'), null)
  }
  assert.equal((await worker.fetch(request(map, 'POST'), {})).status, 405)
  for (const path of ['/', map + '/']) {
    const res = await worker.fetch(request(path), {})
    assert.equal(res.status, 302)
    assert.equal(res.headers.get('location'), map)
  }
})

test('the built map and lazy municipality assets load without any product resources', async () => {
  const ASSETS = {
    fetch(req) {
      const url = new URL(req.url)
      assert.equal(url.search, '')
      return new Response(read('./dist' + url.pathname))
    },
  }
  const response = await worker.fetch(request(map + '?source=test'), { ASSETS })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('x-robots-tag'), /noindex/)
  assert.match(response.headers.get('content-security-policy'), /connect-src 'self'/)
  assert.match(await response.text(), /年末年始の人身事故マップ/)
  const files = readdirSync(new URL('./dist/assets/', import.meta.url))
  assert.ok(files.some(file => file.startsWith('year-end-municipalities-')))
  for (const file of files) {
    const res = await worker.fetch(request('/assets/' + file), { ASSETS })
    assert.equal(res.status, 200, file)
    assert.doesNotMatch(await res.text(), /path-guardian\.com|supabase\.co|\/_next\/|\/api\/|\/landing\b/)
  }
})
