"use client"

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react"
import { GameKeyboardGuide } from "../game-keyboard-guide"
import {
  ArrowLeft,
  ArrowRight,
  CircleHelp,
  Eye,
  Film,
  Lightbulb,
  RefreshCw,
  Sparkles,
  Star,
  Trophy,
} from "lucide-react"
import { contains, correct, reasonablePrediction, type Attempt } from "@/lib/hunter/adventure/progress"
import { levels, movie, skills, type Stage } from "@/lib/hunter/adventure/stages"
import { Lupe } from "@/components/brand/lupe"
import s from "./adventure.module.css"

type Phase = "walk" | "find" | "predict" | "choose" | "look" | "review"

function shuffled() {
  const order = [0, 1, 2]
  for (let i = 2; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

function Clip({ stage, reveal, onDone }: { stage: Stage; reveal: boolean; onDone: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  }, [onDone])
  useEffect(() => {
    const element = video.current
    if (!element) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      done.current()
      return
    }
    let active = true
    const finish = () => {
      if (active) done.current()
    }
    const timer = setTimeout(finish, 8000)
    element.src = movie(stage.id, reveal ? "look" : "walk")
    element.play()?.catch(finish)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [stage, reveal])
  return (
    <video
      ref={video}
      muted
      playsInline
      poster={movie(stage.id, reveal ? "stop" : "start")}
      onError={onDone}
      onEnded={onDone}
      aria-label={reveal ? "うえから みる" : "みちを すすむ"}
    />
  )
}

type Props = {
  stage: Stage
  onBack: () => void
  onComplete: (a: Attempt) => string
  onNext: () => void
  onRetry: () => void
}

export function Play({ stage, onBack, onComplete, onNext, onRetry }: Props) {
  const [phase, setPhase] = useState<Phase>("walk")
  const [order] = useState(() => [shuffled(), shuffled()])
  const [hint, setHint] = useState(false)
  const [miss, setMiss] = useState(false)
  const [cursor, setCursor] = useState<[number, number]>([50, 50])
  const [point, setPoint] = useState<[number, number]>()
  const [prediction, setPrediction] = useState(-1)
  const [answer, setAnswer] = useState<Attempt>()
  const [reward, setReward] = useState("")
  const [before, setBefore] = useState(false)
  const [motion] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  const heading = useRef<HTMLHeadingElement>(null)
  const guide = useRef<HTMLParagraphElement>(null)
  const guideId = useId()
  const saved = useRef(false)
  const [x, y, w, h] = stage.region
  const phaseText = {
    walk: "みちを よく みてね",
    find: stage.find,
    predict: stage.secondPrediction ? "ありそうな ことを ひとつ えらぼう！" : "つぎに なにが おきそう？",
    choose: "きみなら どうする？",
    look: "うえから たしかめよう！",
    review: answer && correct(answer) ? "よく かんがえたね！" : "いっしょに たしかめよう！",
  }
  const progress = ["walk", "find", "predict", "choose", "look", "review"].indexOf(phase)
  const playing = phase === "walk" || phase === "look"
  useEffect(() => {
    if (playing) return
    // 画像の直前から Tab で操作できるようにする。
    if (phase === "find" && !before) guide.current?.focus({ preventScroll: true })
    else heading.current?.focus({ preventScroll: true })
  }, [phase, playing, before])

  function tap(px: number, py: number) {
    if (phase !== "find") return
    if (!contains(stage, px, py)) {
      setMiss(true)
      return
    }
    setPoint([px, py])
    setBefore(false)
    setPhase("predict")
  }
  function move(event: KeyboardEvent<HTMLButtonElement>) {
    const dx = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft")
    const dy = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp")
    if (!(dx || dy)) return
    event.preventDefault()
    const clamp = (n: number) => Math.max(0, Math.min(100, n))
    setCursor(([a, b]) => [clamp(a + dx * 5), clamp(b + dy * 5)])
  }
  function choose(index: number) {
    if (phase === "predict") {
      setPrediction(index)
      setPhase("choose")
    } else if (phase === "choose" && point) {
      setAnswer({ id: stage.id, x: point[0], y: point[1], prediction, action: index, hint: hint || miss })
      setPhase("look")
    }
  }
  function finishClip() {
    if (phase === "walk") setPhase("find")
    if (phase === "look" && answer) {
      if (!saved.current) {
        saved.current = true
        setReward(onComplete(answer))
      }
      setPhase("review")
    }
  }
  const options = phase === "predict" ? stage.predict : stage.options
  const atStart = phase === "find" && before
  const above = phase === "review" && !before
  return (
    <section className={s.play}>
      <div className={s.playTop}>
        <button className={s.plain} onClick={onBack}>
          <ArrowLeft size={18} /> もどる
        </button>
        <b>
          {String(stage.id).padStart(2, "0")}　{stage.title}
        </b>
        <span>{levels[(stage.id - 1) % 3]}</span>
      </div>
      <div className={s.steps} aria-label="ぼうけんの すすみぐあい">
        {["みつける", "よそう", "こうどう", "こたえあわせ"].map((label, i) => (
          <span key={label} data-lit={i <= Math.max(0, progress - 1)}>
            {label}
          </span>
        ))}
      </div>
      <div className={s.round}>
        <div>
          {phase === "find" && !before && <GameKeyboardGuide id={guideId} ref={guide} />}
          <div className={s.scene}>
            {playing ? (
              <Clip key={phase} stage={stage} reveal={phase === "look"} onDone={finishClip} />
            ) : (
              <img
                src={movie(stage.id, above ? "above" : atStart ? "start" : "stop")}
                alt={above ? "うえから みた みち" : stage.title}
              />
            )}
            {!playing && !atStart && !above && (point || hint) && (
              <div
                className={s.marker}
                style={{ left: x + "%", top: y + "%", width: w + "%", height: h + "%" }}
              />
            )}
            {phase === "find" && !before && (
              <button
                className={s.aim}
                onKeyDown={move}
                aria-label={`きになる ばしょを タッチ。${stage.find}`}
                aria-describedby={guideId}
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect()
                  if (!e.detail) tap(...cursor)
                  else
                    tap(
                      ((e.clientX - box.left) * 100) / box.width,
                      ((e.clientY - box.top) * 100) / box.height,
                    )
                }}
              >
                <span style={{ left: cursor[0] + "%", top: cursor[1] + "%" }} />
              </button>
            )}
            {playing && (
              <button className={s.skip} onClick={finishClip}>
                スキップ <ArrowRight size={15} />
              </button>
            )}
            {above && (
              <b className={s.viewLabel}>
                <Eye size={16} /> そらからの けしき
              </b>
            )}
          </div>
          {!playing && (
            <div className={s.tools}>
              {(phase === "find" || phase === "review") && (
                <button className={s.plain} onClick={() => setBefore((v) => !v)}>
                  <Eye size={17} />
                  {before
                    ? phase === "find"
                      ? "もどって えらぶ"
                      : "うえから みる"
                    : phase === "find"
                      ? "すこし まえの え"
                      : "きみの めせん"}
                </button>
              )}
              {phase === "review" && motion && (
                <button
                  className={s.plain}
                  onClick={() => {
                    setBefore(false)
                    setPhase("look")
                  }}
                >
                  <Film size={17} />
                  もういちど みる
                </button>
              )}
            </div>
          )}
        </div>
        <div className={s.roundPanel}>
          <div className={s.prompt}>
            <Lupe
              size="sm"
              mood={phase === "review" ? "wow" : phase === "find" ? "think" : "cheer"}
              decorative
            />
            <div>
              <small>{skills[stage.skill]}</small>
              <h2 tabIndex={-1} ref={heading}>
                {atStart ? "すこし まえの けしきだよ" : phaseText[phase]}
              </h2>
            </div>
          </div>
          {phase === "find" && !before && (
            <>
              <p className={s.notice} role="status">
                {hint
                  ? stage.hint
                  : miss
                    ? "もうすこし さがしてみよう。ヒントも あるよ！"
                    : "えの なかを タッチしてね。"}
              </p>
              {!hint && (
                <button className={s.pale} onClick={() => setHint(true)}>
                  <Lightbulb size={18} /> ルペに ヒントを きく
                </button>
              )}
            </>
          )}
          {(phase === "predict" || phase === "choose") && (
            <div className={s.choices} key={phase}>
              {order[phase === "predict" ? 0 : 1].map((i, n) => (
                <button key={i} onClick={() => choose(i)}>
                  <b>{n + 1}</b>
                  {options[i]}
                </button>
              ))}
            </div>
          )}
          {phase === "review" && answer && (
            <div className={s.result}>
              <p>{stage.review}</p>
              {!reasonablePrediction(answer) && (
                <p>
                  <CircleHelp size={16} /> こんな ことも あるよ。{stage.predict[0]}。
                </p>
              )}
              {answer.action !== 0 && <p>つぎは こうしてみよう。</p>}
              <p className={s.action}>
                <Star size={18} /> {stage.options[0]}
              </p>
              <div role="status" className={s.reward}>
                <Trophy size={21} /> {reward}
              </div>
              <button className={s.primary} onClick={onNext}>
                <Sparkles size={18} />
                つぎの ぼうけん <ArrowRight size={18} />
              </button>
              <div className={s.tools}>
                <button className={s.plain} onClick={onRetry}>
                  <RefreshCw size={16} /> やりなおす
                </button>
                <button className={s.plain} onClick={onBack}>
                  ノートを みる <ArrowRight size={17} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
