import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertProductionSource } from './production-source-guard.mjs'

const target = process.argv[2]
if (target === 'production') {
  assertProductionSource()
} else if (target !== 'preview' || process.env.GITHUB_ACTIONS !== 'true' ||
           process.env.GITHUB_EVENT_NAME !== 'pull_request') {
  throw Error('Use the preview or production workflow')
}
const preview = target === 'preview'
const config = preview ? 'wrangler.preview-resources.json' : 'wrangler.jsonc'
const database = preview ? 'pathguardian-preview' : 'pathguardian'
function execute(...args) {
  return execFileSync(process.execPath, [
    'node_modules/wrangler/bin/wrangler.js', 'd1', 'execute', database,
    '--remote', '--config', config, '--yes', '--json', ...args,
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
}
function query(sql) {
  const [response] = JSON.parse(execute('--command', sql))
  if (!response.success || !Array.isArray(response.results)) throw Error('D1 query failed')
  return response.results
}

const upgrades = [
  ['20261219090000_map_search.sql', ['idx_dr_map_user', 'idx_dr_map_guest', 'idx_dr_recent']],
  ['20261219090100_notification_bounds.sql', ['notification_bounds', 'idx_notification_south',
    'idx_notification_long', 'notification_route_extents', 'notification_bounds_insert', 'notification_bounds_update']],
  ['20261227090000_report_field_checks.sql', ['report_comments.field_check']],
]
const objects = () => new Set([
  ...query('SELECT name FROM sqlite_master').map(row => row.name),
  ...query('PRAGMA table_info(report_comments)').map(row => 'report_comments.' + row.name),
])
const before = objects()
for (const key of ['idx_dr_user', 'user_routes', 'danger_reports', 'report_comments', 'd1_migrations']) {
  if (!before.has(key)) throw Error('Missing prerequisite: ' + key)
}
const history = () => new Set(query('SELECT name FROM d1_migrations').map(row => row.name))
const applied = history()
const pending = []
for (const [name, keys] of upgrades) {
  if (keys.some(key => before.has(key) !== applied.has(name))) throw Error('Inconsistent D1 schema: ' + name)
  if (!applied.has(name)) pending.push(name)
}
if (pending.length) {
  const [stats] = query(`SELECT count(*) AS routes,
    count(*) FILTER (WHERE route_geometry IS NOT NULL AND NOT json_valid(route_geometry)) AS invalid,
    (SELECT count(*) FROM danger_reports) AS reports FROM user_routes`)
  console.log('Map migration input', stats)
  if (stats.invalid !== 0) throw Error('Invalid route geometry JSON')
  // Import complete trigger bodies and their history in one D1 file transaction.
  const dir = mkdtempSync(join(tmpdir(), 'map-upgrade-'))
  const file = join(dir, 'upgrade.sql')
  try {
    writeFileSync(file, pending.map(name =>
      readFileSync(join('lib/db/migrations', name), 'utf8') +
      `\nINSERT INTO d1_migrations (name) VALUES ('${name}');\n`
    ).join('\n'))
    execute('--file', file)
  } finally {
    rmSync(file, { force: true })
    rmdirSync(dir)
  }
  const after = objects()
  const recorded = history()
  for (const [name, keys] of upgrades) {
    if (!recorded.has(name) || keys.some(key => !after.has(key))) throw Error('Upgrade failed: ' + name)
  }
  const [counts] = query(`SELECT (SELECT count(*) FROM notification_route_extents) AS expected,
    (SELECT count(*) FROM notification_bounds) AS actual`)
  if (counts.expected !== counts.actual) throw Error('Incomplete route bounds')
  console.log('Verified route bounds', counts)
}
console.log('Map schema ready', { target, applied: pending })
