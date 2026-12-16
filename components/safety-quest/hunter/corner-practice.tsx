"use client"

import { useRef, useState, type MouseEvent } from "react"
import { clueAtCornerPoint, cornerClues, type CornerClueId } from "@/lib/hunter/corner-practice"

const control = "min-h-11 rounded-xl px-4 py-2.5 text-left text-sm font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
const primary = `${control} bg-teal-800 text-white hover:bg-teal-900`
const paper = `${control} border border-stone-300 bg-white text-stone-900 hover:bg-stone-50`
const sceneImage = "/images/hunter/blind-corner-practice.webp"

type Step = "observe" | "predict" | "act" | "review"

function Sightline() {
  const [after, setAfter] = useState(false)
  return (
    <figure className="space-y-3 rounded-2xl bg-stone-100 p-4">
      <div className="flex flex-wrap gap-2" aria-label="見え方をくらべる">
        <button type="button" className={after ? paper : primary} aria-pressed={!after} onClick={() => setAfter(false)}>角の 手前</button>
        <button type="button" className={after ? primary : paper} aria-pressed={after} onClick={() => setAfter(true)}>車道の 前で 止まる</button>
      </div>
      <svg viewBox="0 0 320 166" className="w-full rounded-xl bg-[#f6ebdc]" role="img" aria-label={after ? "車道へ入る前の立ち位置では、右の道の見える範囲が広がっている" : "塀の手前の立ち位置では、右の道が塀に隠れている"}>
        <path d="M0 18H320V75H196V166H116V75H0Z" fill="#575e60" />
        <path d="M7 65H105M207 65H313M126 85V161M186 85V161" stroke="#faf5e7" strokeWidth="2" strokeDasharray="9 5" />
        <path d={after ? "M151 81L224 26L305 42Z" : "M150 135L175 77L193 77Z"} fill="#f9d77c" opacity=".9" />
        <rect x="201" y="85" width="112" height="81" rx="5" fill="#6c594f" />
        <text x="257" y="131" textAnchor="middle" fill="#fff" fontSize="16" fontWeight="700">へい</text>
        <circle cx="151" cy={after ? "81" : "135"} r="8" fill="#33c5a5" stroke="#132e28" strokeWidth="3" />
      </svg>
      <figcaption className="text-sm leading-relaxed text-stone-700" aria-live="polite">
        {after ? "見える範囲が広がります。それでも見えにくいときは、むりに渡らず大人に相談しよう。" : "へいの向こうは、写真だけでは分かりません。位置をかえて見え方をくらべよう。"}
        <span className="block pt-1 text-xs">見え方を説明するための図です。実際の道路の安全を示すものではありません。</span>
      </figcaption>
    </figure>
  )
}

export function CornerPractice() {
  const [step, setStep] = useState<Step>("observe")
  const [found, setFound] = useState<CornerClueId[]>([])
  const [selected, setSelected] = useState<CornerClueId | null>(null)
  const [pin, setPin] = useState<{ x: number; y: number } | null>(null)
  const [note, setNote] = useState("")
  const [prediction, setPrediction] = useState<"possible" | "unknown" | null>(null)
  const [action, setAction] = useState<"stop" | "rush" | null>(null)
  const [imageFailed, setImageFailed] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const pointerStart = useRef<{ x: number; y: number } | null>(null)
  const clue = cornerClues.find((item) => item.id === selected)
  const stepNumber = step === "observe" ? 1 : step === "predict" ? 2 : step === "act" ? 3 : 4

  function go(next: Step) {
    setStep(next)
    heading.current?.focus()
  }

  function choose(id: CornerClueId, point?: { x: number; y: number }) {
    setFound((previous) => previous.includes(id) ? previous : [...previous, id])
    setSelected(id)
    setPin(point ?? null)
    setNote("")
  }

  function observe(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail === 0) {
      setNote("下の「写真の場所をことばでえらぶ」からも、手がかりを選べます。")
      return
    }
    const start = pointerStart.current
    pointerStart.current = null
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) return
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) return
    const point = { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }
    const item = clueAtCornerPoint(point.x, point.y)
    if (item) choose(item.id, point)
    else {
      setSelected(null)
      setPin(point)
      setNote("この場所は「確認が必要」。はずれとは決めません。気づいたことを、大人と話してみよう。")
    }
  }

  function restart() {
    setFound([])
    setSelected(null)
    setPin(null)
    setNote("")
    setPrediction(null)
    setAction(null)
    go("observe")
  }

  return (
    <main className="min-h-dvh bg-[#fbf5e8] px-4 pb-12 pt-[max(1.25rem,env(safe-area-inset-top))] text-stone-900">
      <div className="mx-auto max-w-[38rem] space-y-4">
        <a href="/safety-quest" className={`inline-flex items-center ${paper}`}>← セーフティクエストへ</a>
        <header>
          <p className="text-xs font-black tracking-wider text-teal-800">きけんハンター ／ しゃしんでれんしゅう</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight">見えない 角の ミッション</h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-700">れんしゅう用に作った場所です。写真の送信や位置情報は使いません。</p>
        </header>
        <ol aria-label="れんしゅうの進み具合" className="grid grid-cols-4 gap-1.5 text-center text-xs font-bold">
          {["さがす", "よそう", "どうする", "ふりかえり"].map((title, index) => (
            <li key={title} aria-current={stepNumber === index + 1 ? "step" : undefined}
              className={`rounded-lg px-1 py-2 ${stepNumber === index + 1 ? "bg-teal-800 text-white" : "bg-stone-200 text-stone-800"}`}>
              {index + 1}. {title}
            </li>
          ))}
        </ol>

        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
          <h2 ref={heading} tabIndex={-1} className="text-xl font-black focus:outline-none">
            {step === "observe" ? "写真から、見えにくいところを さがそう" :
              step === "predict" ? "もしも… 何が おきるかな？" :
              step === "act" ? "自分なら、どうする？" : "つぎに 道を歩くときは"}
          </h2>
          {step === "observe" && (
            <>
              <p className="text-sm text-stone-700">気になった場所を タッチ。練習の手がかり {found.length}/{cornerClues.length}</p>
              {!imageFailed && (
                <button type="button" aria-label="れんしゅう写真から 手がかりを さがす" onClick={observe}
                  onPointerDown={(event) => { pointerStart.current = { x: event.clientX, y: event.clientY } }}
                  onPointerCancel={() => { pointerStart.current = null }}
                  className="relative block w-full touch-manipulation overflow-hidden rounded-xl bg-stone-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800">
                  {/* Native dimensions keep the hit map on the whole image without a crop. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={sceneImage} alt="住宅街の交差点。右に塀、左に停まっている車。" width={960} height={720}
                    draggable={false} onError={() => setImageFailed(true)} className="block h-auto w-full select-none" />
                  {pin && <span aria-hidden="true" className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-600/50 shadow-[0_0_0_2px_#17499a]"
                    style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }} />}
                </button>
              )}
              {imageFailed && <p className="text-sm">写真を表示できません。下の場所リストからも練習できます。</p>}
              <details className="rounded-xl border border-stone-300 p-3">
                <summary className="min-h-8 cursor-pointer text-sm font-bold text-teal-900">写真の場所をことばでえらぶ</summary>
                <div className="grid gap-2 pt-2 sm:grid-cols-2">
                  {cornerClues.map((item) => <button type="button" key={item.id} className={paper} aria-pressed={selected === item.id} onClick={() => choose(item.id)}>
                    {item.label}{found.includes(item.id) ? " ✓" : ""}
                  </button>)}
                </div>
              </details>
              <div role="status" className="min-h-6 text-sm leading-relaxed">
                {clue ? <><strong className="block text-teal-900">写真で 見えること</strong>{clue.fact}</> : note}
              </div>
              <button type="button" className={primary} onClick={() => go("predict")}>何が おきるか よそうする →</button>
            </>
          )}
          {step === "predict" && (
            <>
              <p className="text-sm leading-relaxed">写真で分かるのは、右の道の先が へいで かくれていること。見えない先では？</p>
              <div className="grid gap-2" role="group" aria-label="どうなるか よそう">
                <button type="button" className={paper} aria-pressed={prediction === "possible"} onClick={() => setPrediction("possible")}>右から 自転車が くるかもしれない</button>
                <button type="button" className={paper} aria-pressed={prediction === "unknown"} onClick={() => setPrediction("unknown")}>写真だけでは、来るか どうか わからない</button>
              </div>
              {prediction && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm leading-relaxed"><strong>ここからは「もしも」。</strong> {cornerClues[0].possibility} 本当に 自転車が 来るかは、この写真だけでは 分かりません。</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={paper} onClick={() => go("observe")}>← 写真へ</button>
                {prediction && <button type="button" className={primary} onClick={() => go("act")}>どうするか えらぶ →</button>}
              </div>
            </>
          )}
          {step === "act" && (
            <>
              <p className="text-sm">右の道の先が 見えないとき、どこで止まって、何を見る？</p>
              <div className="grid gap-2" role="group" aria-label="とる行動">
                <button type="button" className={paper} aria-pressed={action === "rush"} onClick={() => setAction("rush")}>見えないから 道へ出て、いそいで見る</button>
                <button type="button" className={paper} aria-pressed={action === "stop"} onClick={() => setAction("stop")}>車道に出る前に止まって、左右をたしかめる</button>
              </div>
              {action && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm leading-relaxed">
                {action === "rush" ? "出る前に、もういちど考えよう。車道に出ると、横から来る人や自転車に気づくのが遅れることがあります。" : "そうだね。車道に出る前に止まる。左右を見て、分からなければ無理に渡らない。"}
              </p>}
              {action && <Sightline />}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={paper} onClick={() => go("predict")}>← よそうへ</button>
                {action && <button type="button" className={primary} onClick={() => go("review")}>ふりかえる →</button>}
              </div>
            </>
          )}
          {step === "review" && (
            <>
              <p className="rounded-xl bg-teal-50 p-3 text-sm leading-relaxed"><strong>「どこで止まって、何をたしかめる？」</strong><br />家の人に、自分のことばで言ってみよう。</p>
              {cornerClues.map((item) => (
                <div key={item.id} className="border-t border-stone-200 pt-3 text-sm leading-relaxed">
                  <h3 className="font-black">{item.label}</h3>
                  <p><strong>写真では：</strong>{item.fact}</p>
                  <p><strong>もしも：</strong>{item.possibility}</p>
                  <p><strong>できること：</strong>{item.action}</p>
                </div>
              ))}
              <button type="button" className={primary} onClick={restart}>もういちど あそぶ</button>
            </>
          )}
        </section>
        <p className="text-xs leading-relaxed text-stone-700">この練習には周辺事故データを使っていません。実際の場所が安全かどうかは判定しません。歩きながらは遊ばないでね。</p>
      </div>
    </main>
  )
}
