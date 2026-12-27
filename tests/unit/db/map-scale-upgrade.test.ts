// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { expect, it } from 'vitest'

const directory = join(process.cwd(), 'lib/db/migrations')
const upgrades = ['20261219090000_map_search.sql', '20261219090100_notification_bounds.sql', '20261227090000_report_field_checks.sql']
const large = process.env.RUN_MAP_UPGRADE_100K === '1'

it('upgrades existing data and maintains route bounds without changing source rows', () => {
  const db = new Database(':memory:')
  const size = large ? 100000 : 50
  const migrate = (file: string) =>
    db.exec(readFileSync(join(directory, file), 'utf8').replaceAll('--> statement-breakpoint', ''))
  try {
    db.pragma('foreign_keys = ON')
    for (const file of readdirSync(directory).sort()) {
      if (file.endsWith('.sql') && file < upgrades[0]) migrate(file)
    }
    const insertRoute = db.prepare(`INSERT INTO user_routes
      (id,user_id,name,start_address,start_lat,start_lng,end_address,end_lat,end_lng,route_geometry)
      VALUES (?, 'u','route','a',35,139,'b',35,139,?)`)
    const insertReport = db.prepare(`INSERT INTO danger_reports
      (id,user_id,title,danger_type,danger_level,latitude,longitude,status)
      VALUES (?, ?, 'synthetic','traffic',3,35,139,'approved')`)
    const line = JSON.stringify({ type: 'LineString', coordinates: [[139,35],[139.4,35.1],[139.1,34.9]] })
    db.transaction(() => {
      for (let i = 0; i < size; i++) {
        insertRoute.run('r'+i, i % 5 ? line : null)
        insertReport.run('p'+i, 'u'+i)
      }
    })()
    db.exec("INSERT INTO report_comments(id,user_id,report_id,content) VALUES ('c1','u','p0','existing comment')")
    const start = performance.now()
    for (const file of upgrades) db.transaction(() => migrate(file))()
    console.info('Map upgrade', { routes: size, reports: size, migrationMs: performance.now() - start })
    const count = (table: string) => db.prepare('SELECT count(*) FROM '+table).pluck().get()
    expect(count('user_routes')).toBe(size)
    expect(count('danger_reports')).toBe(size)
    expect(count('report_create_history')).toBe(size)
    expect(db.prepare("SELECT content,field_check FROM report_comments WHERE id='c1'").get())
      .toEqual({ content: 'existing comment', field_check: null })
    expect(() => db.exec("UPDATE report_comments SET field_check='unsupported'")).toThrow()
    db.exec("UPDATE report_comments SET field_check='ongoing'")
    expect(count('report_comments')).toBe(1)
    expect(count('notification_bounds')).toBe(size * 0.8)
    expect(db.prepare('SELECT count(*) FROM user_routes WHERE route_geometry=?').pluck().get(line)).toBe(size * 0.8)
    expect(db.prepare("SELECT * FROM notification_bounds WHERE route_id='r1'").get())
      .toEqual({ route_id: 'r1', south: 34.9, north: 35.1, west: 139, east: 139.4 })
    db.prepare("UPDATE user_routes SET route_geometry=? WHERE id='r0'").run(line)
    expect(count('notification_bounds')).toBe(size * 0.8 + 1)
    db.exec("DELETE FROM user_routes WHERE id='r1'")
    expect(count('notification_bounds')).toBe(size * 0.8)
    expect(db.pragma('foreign_key_check')).toEqual([])
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok')
  } finally { db.close() }
}, 60000)
