// リポジトリのルートで、weekday_hours.py の実行後に node scripts/accidents/places/render-figures.mjs
// 公開CSVを元に画像と凡例を一緒に生成する。画面表示時にCSVのダウンロードは不要。
import { readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const { firstYear, lastYear, counts } = JSON.parse(readFileSync('lib/data/weekday-towns.json', 'utf8'))
const period = `${firstYear}-${lastYear}`
const csv = readFileSync(`public/data/lp/weekday-grid-${period}.csv`, 'utf8')
const bands = [
  { min: 1, color: '#398390' }, { min: 10, color: '#50bda8' }, { min: 100, color: '#a6ecb9' },
  { min: 500, color: '#ff985c' }, { min: 1000, color: '#ffe579' },
].map(band => ({ ...band, cells: 0, accidents: 0 }))

// 北を上にして、緯度0.05度・経度0.0625度を同じ大きさの正方形で表示。
const side = 480
const pixels = Buffer.alloc(side * side * 3, Buffer.from('092c35', 'hex'))
const seen = new Set()
let morning = 0
let afternoon = 0
for (const row of csv.trim().split(/\r?\n/).slice(1)) {
  const [west, south, am, pm, first, last] = row.split(',').slice(0, 6).map(Number)
  const x = (west - 122) * 16
  const y = (south - 24) * 20
  if (first !== firstYear || last !== lastYear || ![am, pm].every(n => Number.isInteger(n) && n >= 0)
    || !Number.isInteger(x) || Math.abs(Math.round(y) - y) > 1e-8 || x < 0 || x >= 384 || y < 0 || y >= 440) {
    throw new Error('区画または期間、件数が不正です')
  }
  const index = (20 + 439 - Math.round(y)) * side + 48 + x
  const band = bands.findLast(item => am + pm >= item.min)
  if (!band || seen.has(index)) throw new Error('空または重複した区画です')
  seen.add(index)
  morning += am
  afternoon += pm
  band.cells++
  band.accidents += am + pm
  pixels.set(Buffer.from(band.color.slice(1), 'hex'), index * 3)
}
if (morning !== counts.jp[0] || afternoon !== counts.jp[3]) throw new Error('市区町村集計と分布図が一致しません')

const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:source>https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html</dc:source>
<dc:description><rdf:Alt><rdf:li xml:lang="x-default">警察庁「交通事故統計情報のオープンデータ」(${period}) を加工して PathGuardian が作成。平日7〜8時台・14〜16時台の全年齢の人身事故。集計条件と凡例 https://path-guardian.com/accidents#weekday-summary</rdf:li></rdf:Alt></dc:description>
</rdf:Description></rdf:RDF></x:xmpmeta>`

await sharp(pixels, { raw: { width: side, height: side, channels: 3 } })
  .resize(1440, 1440, { kernel: 'nearest' })
  .withXmp(xmp)
  .png({ palette: true, compressionLevel: 9 })
  .toFile(`public/images/lp/traffic-accidents-japan-${period}.png`)
writeFileSync('lib/data/weekday-grid.json', JSON.stringify({ firstYear, lastYear, bands }, null, 2) + '\n')
await sharp('scripts/accidents/places/school-route-example.svg')
  .png({ palette: true, compressionLevel: 9 })
  .toFile('public/images/lp/school-route-example.png')
