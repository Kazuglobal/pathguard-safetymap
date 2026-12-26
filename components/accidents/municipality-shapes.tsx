'use client'

import { useId, useRef, useState, useEffect } from 'react'
import { Minus, Plus, Scan, Focus } from 'lucide-react'
import { extent, type AreaStats } from '@/lib/accidents/year-end-municipalities'
import { percent } from '@/lib/accidents/year-end'
import { tone } from './year-end-charts'
import styles from './municipalities.module.css'

const mainIslands: Record<string, number[]> = {
  '13': [0, 0, 1780, 820],
  '42': [1550, 2400, 3450, 4700],
  '46': [2700, 0, 4900, 2850],
  '47': [8130, 1550, 10060, 3800],
}

export function shade(row: AreaStats, byCount: boolean) {
  if (byCount) {
    const level = [1, 5, 10, 30, 100].filter(n => row.count >= n).length
    return styles['level' + level]
  }
  if (row.change === null) return styles.neutral
  if (row.sparse) return styles.sparse
  return row.change === 0 ? styles.unchanged : tone(row.change)
}

export function displayChange(row: AreaStats) {
  return row.change === null ? '比較不可' : row.sparse ? '少数' : row.change === 0 ? '0%' : percent(row.change)
}

interface Props {
  rows: AreaStats[]
  selected: string
  byCount: boolean
  onSelect: (code: string) => void
}

export function MunicipalityShapes({ rows, selected, byCount, onSelect }: Props) {
  const stripes = useId()
  const pref = selected.slice(0, 2)
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(680)
  const [hover, setHover] = useState('')
  const [camera, setCamera] = useState<{ x: number, y: number, zoom: number, target: string } | null>(null)
  const drag = useRef<{ x: number, y: number, cx: number, cy: number, moved: boolean } | null>(null)
  const height = width < 500 ? 370 : 465
  useEffect(() => {
    const observer = new ResizeObserver(entries => setWidth(entries[0].contentRect.width))
    observer.observe(frame.current!)
    return () => observer.disconnect()
  }, [])
  const bounds = extent(rows.map(row => row.area))
  const scaleFor = ([x1, y1, x2, y2]: number[]) => Math.min((width - 48) / (x2 - x1), (height - 48) / (y2 - y1))
  const fullScale = scaleFor(bounds)
  const fit = ([x1, y1, x2, y2]: number[]) => ({
    x: (x1 + x2) / 2, y: (y1 + y2) / 2,
    zoom: scaleFor([x1, y1, x2, y2]) / fullScale,
  })
  const focus = rows.find(row => row.area.code === selected)
  const preview = rows.find(row => row.area.code === hover && hover !== selected)
  const initial = fit(mainIslands[pref] || bounds)
  // Search or a direct link may select an island outside the initial view.
  // Center it immediately, while preserving explicit pans and full-extent requests.
  const view = camera ?? initial
  const outside = focus && (
    Math.abs(focus.area.center[0] - view.x) * view.zoom * fullScale > width / 2 - 30 ||
    Math.abs(focus.area.center[1] - view.y) * view.zoom * fullScale > height / 2 - 24
  )
  const { x, y, zoom } = outside && camera?.target !== selected ? focusView(focus) : view
  const scale = fullScale * zoom
  const showAll = () => setCamera({ ...fit(bounds), target: selected })
  const pan = (cx: number, cy: number, z: number) => z <= 1 ? showAll() : setCamera({
    target: selected,
    x: Math.max(bounds[0], Math.min(bounds[2], cx)),
    y: Math.max(bounds[1], Math.min(bounds[3], cy)),
    zoom: Math.min(600, Math.max(1, z)),
  })

  function focusView(row: AreaStats) {
    const { center, bounds } = row.area
    const target = fit(bounds)
    // Distant outlying islands can make one municipality's bounds very wide.
    const newZoom = Math.max(initial.zoom, Math.min(initial.zoom * 15, target.zoom * 0.65))
    return { x: center[0], y: center[1], zoom: newZoom, target: selected }
  }

  const boxes: number[][] = []
  const labels = [...rows].sort((a, b) => Number(b === focus) - Number(a === focus) || b.count - a.count)
    .map(row => {
      const { center, code, city, name } = row.area
      const text = name.slice(city?.length ?? 0)
      const cx = (center[0] - x) * scale + width / 2
      const cy = (center[1] - y) * scale + height / 2
      const half = Math.max(text.length * 7 + 3, 29)
      if (cx < half || cy < 19 || cx > width - half || cy > height - 19) return null
      if (boxes.some(([bx, by, bw]) => Math.abs(bx - cx) < bw + half && Math.abs(by - cy) < 39)) return null
      boxes.push([cx, cy, half])
      return <text key={code} x={cx} y={cy - 2}>
        {text}
        <tspan x={cx} dy={15}>{byCount ? row.count + '件' : displayChange(row)}</tspan>
      </text>
    })

  return (
    <>
      <div className={styles.canvas} ref={frame}>
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height}
          aria-label={byCount ? "市区町村別の人身事故の合計件数。比較一覧でも確認できます" : "市区町村別の通常期比。比較一覧でも確認できます"} role="img" style={{ touchAction: zoom > 1 ? 'none' : 'pan-y' }}
          onPointerDown={event => {
            drag.current = { x: event.clientX, y: event.clientY, cx: x, cy: y, moved: false }
          }}
          onPointerMove={event => {
            const start = drag.current
            if (!start || !event.buttons || zoom <= 1) return
            const dx = event.clientX - start.x, dy = event.clientY - start.y
            if (!start.moved && Math.hypot(dx, dy) < 5) return
            start.moved = true
            event.currentTarget.setPointerCapture(event.pointerId)
            pan(start.cx - dx / scale, start.cy - dy / scale, zoom)
          }}
          onPointerLeave={() => setHover('')}
          onPointerCancel={() => { drag.current = null }}>
          <defs>
            <pattern id={stripes} width="6" height="6" patternUnits="userSpaceOnUse"
              patternTransform={`scale(${1 / scale})`}>
              <rect width="6" height="6" fill="#edf2f0" />
              <line x1="0" y1="6" x2="6" y2="0" stroke="#9aaead" strokeWidth="1.5" />
            </pattern>
          </defs>
          <g transform={`translate(${width/2},${height/2}) scale(${scale}) translate(${-x},${-y})`}>
            {rows.map(row => (
              <path key={row.area.code} data-area={row.area.code} d={row.area.path} fillRule="evenodd"
                style={!byCount && row.sparse && row.change !== null ? { fill: `url(#${stripes})` } : undefined}
                className={shade(row, byCount)} vectorEffect="non-scaling-stroke"
                onPointerEnter={event => { if (event.pointerType === 'mouse') setHover(row.area.code) }}
                onPointerLeave={() => setHover('')}
                onClick={() => { if (!drag.current?.moved) onSelect(row.area.code) }} />
            ))}
            {preview && <path className={styles.preview} d={preview.area.path} vectorEffect="non-scaling-stroke" />}
            {focus && <path className={styles.outline} d={focus.area.path} vectorEffect="non-scaling-stroke" />}
          </g>
          {labels}
        </svg>
      </div>
      <div className={styles.mapActions}>
        <div className={styles.zoom}>
          <button type="button" aria-label="地図を拡大" disabled={zoom >= 600} onClick={() => pan(x, y, zoom * 1.6)}><Plus /></button>
          <button type="button" aria-label="地図を縮小" disabled={zoom <= 1} onClick={() => pan(x, y, zoom / 1.6)}><Minus /></button>
        </div>
        <button type="button" onClick={showAll}><Scan size={16} />全域</button>
        {mainIslands[pref] && <button type="button" onClick={() => setCamera({ ...initial, target: selected })}>主要部</button>}
        {focus && <button type="button" onClick={() => setCamera(focusView(focus))}><Focus size={16} />選択地を拡大</button>}
        <span>{zoom > 1 ? 'ドラッグで移動' : '地図で地域を選択'}</span>
      </div>
      <div className={styles.readout}>
        {focus ? <>選択中　<strong>{focus.area.name}</strong>　{focus.count}件　{displayChange(focus)}</> :
          '地図に名前がない地域も、検索や一覧から選択できます。'}
        {preview && <p>カーソル位置　<strong>{preview.area.name}</strong>　{preview.count}件　{displayChange(preview)}</p>}
      </div>
    </>
  )
}
