// Run only in a dedicated Node process with --require tsx/cjs.
// Share the HTTP harness and assertions with Vitest without a separate test runner.
const { runMapLoopback } = require('./map-loopback-run.ts')
const test = {}
const Module = require('node:module')

function isolate(id, exports) {
  const filename = require.resolve(id)
  if (require.cache[filename]) throw Error('Dependency was loaded before test isolation: ' + id)
  const stub = new Module(filename)
  stub.filename = filename
  stub.exports = exports
  stub.loaded = true
  require.cache[filename] = stub
}

async function loadRoute() {
  isolate('@/lib/db/client', { getDb: () => test.db() })
  isolate('@/lib/auth/actor', { getActor: () => test.actor() })
  isolate('@/lib/db/repos/notifications.repo', {})
  isolate('@/lib/geocoding/gsi-reverse-geocode', {})
  isolate('@/lib/upstash-rate-limiter', {})
  return require('@/app/api/reports/route')
}

runMapLoopback(process.argv[2], test, loadRoute).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
