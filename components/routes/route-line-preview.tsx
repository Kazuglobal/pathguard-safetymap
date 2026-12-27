/** 背景地図を利用できなくても、検索・座標入力した線の向きと形を確認できるようにする。 */
export function RouteLinePreview({ points }: { points: [number, number][] }) {
  if (points.length < 2) {
    return <p className="grid h-full place-items-center px-4 text-center text-sm">背景地図を表示できません。住所検索か座標入力で道すじを指定できます。</p>
  }
  const latScale = Math.cos(points[0][1] * Math.PI / 180)
  const xs = points.map(([lng]) => lng * latScale)
  const ys = points.map(([, lat]) => -lat)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const width = Math.max(...xs) - minX
  const height = Math.max(...ys) - minY
  const scale = Math.min(250 / (width || 1e-9), 144 / (height || 1e-9))
  const line = points.map((_, i) => [140 + (xs[i] - minX - width / 2) * scale, 86 + (ys[i] - minY - height / 2) * scale])
  return (
    <figure className="flex h-full flex-col justify-center gap-2 p-3">
      <svg viewBox="0 0 280 172" className="min-h-0 flex-1" role="img" aria-label="入力した通学路の線">
        <polyline points={line.map(point => point.join(",")).join(" ")} fill="none" stroke="#2563eb" strokeWidth="4" strokeLinejoin="round" />
        <circle cx={line[0][0]} cy={line[0][1]} r="6" fill="#0c7a55" />
        <circle cx={line[line.length - 1][0]} cy={line[line.length - 1][1]} r="6" fill="#b42318" />
      </svg>
      <figcaption className="text-center text-xs">背景地図なしの概略図（上が北）<br />緑が始点、赤が終点です。</figcaption>
    </figure>
  )
}
