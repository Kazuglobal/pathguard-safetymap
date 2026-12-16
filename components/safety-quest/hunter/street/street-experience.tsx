"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { useReducedMotion } from "framer-motion"
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, Check, CheckCircle2,
  ChevronRight, Eye, Footprints, Hand, Layers, MapPinned, RotateCcw, Volume2, VolumeX,
} from "lucide-react"

import { containRect, regionToContainerPct, type Size } from "@/lib/hunter/image-geometry"
import { KID_LABEL_BY_KIND } from "@/lib/hunter/kid-copy"
import { streetEvidence, type StreetScene } from "@/lib/hunter/street-scenes"
import type { HunterAccidentSummary } from "@/lib/hunter/types"
import { RubyText } from "../ruby-text"
import { Mascot, tokens } from "../theme"
import { canReveal, directions, initialRound, responses, stepStreet, visibleFrom, type Choice } from "./street-round"
import { StreetView } from "./street-view"
import { useStreetSound } from "./use-street-sound"

const C = tokens.color
const labels = { ahead: "まえ", left: "ひだり", right: "みぎ", up: "うえ", down: "あしもと" }
const arrows = { left: ArrowLeft, right: ArrowRight, up: ArrowUp, down: ArrowDown }
const objects = { car: "くるま", bicycle: "じてんしゃ", pedestrian: "あるいている 人", water: "みず", object: "おちてくる もの" }
const box = { w: 4, h: 3 }

type Props = {
  imageUrl: string
  scenes: readonly StreetScene[]
  candidateCount: number
  accident: HunterAccidentSummary | null
  onDone: () => void
}

// Fixed 4:3 viewport. The outline is computed on the drawn photo, never on its letterbox.
function SourcePhoto({ imageUrl, scene }: Pick<Props, "imageUrl"> & { scene: StreetScene }) {
  const [natural, setNatural] = useState<Size | null>(null)
  const [failed, setFailed] = useState(false)
  if (failed) return <p role="status" className="grid h-full place-items-center p-5 text-sm font-bold text-white">
    しゃしんを ひらけないよ。れんしゅうには もどれるよ。
  </p>
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl}
        alt="AIと しらべた しゃしん"
        draggable={false}
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-contain"
        onError={() => setFailed(true)}
        onLoad={({ currentTarget }) => setNatural({ w: currentTarget.naturalWidth, h: currentTarget.naturalHeight })}
      />
      {natural && <span
        data-testid="street-region"
        aria-hidden="true"
        className="pointer-events-none absolute rounded-lg"
        style={{
          ...regionToContainerPct(scene.hazard.region, containRect(natural, box), box),
          border: "3px solid " + C.sun, boxShadow: "0 0 0 1px #2d241c, 0 0 0 100vmax rgba(8,25,20,.48)",
        }}
      />}
    </>
  )
}

function Control({ id, children, onClick, tone = "plain", disabled, pressed }: {
  id: string
  children: ReactNode
  onClick: () => void
  tone?: "plain" | "dark" | "gold" | "seen"
  disabled?: boolean
  pressed?: boolean
}) {
  const bg = { plain: C.card, dark: C.primaryStrong, gold: C.sun, seen: C.primarySoft }[tone]
  return (
    <button
      type="button"
      data-testid={"street-" + id}
      disabled={disabled}
      aria-pressed={pressed}
      className={"flex min-h-[52px] w-full min-w-0 touch-manipulation items-center justify-center gap-2 rounded-2xl border-2 px-3 py-2.5 text-center text-[15px] font-black leading-snug active:translate-y-[2px] disabled:opacity-55 " + tokens.cls.focus}
      style={{
        color: tone === "dark" ? "#fff" : C.night, background: bg,
        borderColor: tone === "seen" ? C.primaryStrong : "rgba(36,56,50,.12)",
        boxShadow: tone === "gold" ? tokens.shadow.pressSun : tone === "dark" ? "0 3px 0 #095439" : tokens.shadow.pressPaper,
      }}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function SourceNote({ accident, scene, candidateCount, sceneCount }: Pick<Props, "accident" | "candidateCount"> & {
  scene: StreetScene; sceneCount: number
}) {
  const evidence = streetEvidence(accident)
  return (
    <details
      className="rounded-2xl border border-black/10 bg-white/65 px-3.5 text-[13px] font-bold leading-relaxed"
      style={{ color: C.ink, wordBreak: "normal" }}
      data-testid="street-evidence"
      data-status={evidence.status}
    >
      <summary className={"min-h-11 cursor-pointer py-3 font-black " + tokens.cls.focus}>
        おうちの人へ · {evidence.title}
      </summary>
      <div className="space-y-2 border-t border-black/10 py-3">
        <p><strong>周辺の事故記録：</strong>{evidence.detail}</p>
        {scene.priorityReason && <p className="flex items-start gap-2" style={{ color: C.primaryStrong }}>
          <MapPinned className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{scene.priorityReason}
        </p>}
        <p><strong>写真の候補：</strong>AIが挙げた{candidateCount}か所のうち、練習できるのは{sceneCount}か所です。AIには見落としや誤認があります。</p>
        <p><strong>練習の道：</strong>写真の種類・位置を手がかりに作った想像の場面です。奥行きや物陰、動きは仮定で、現地や実際の事故を再現したものではありません。</p>
        {evidence.sourceUrl
          ? <a href={evidence.sourceUrl} rel="noreferrer" target="_blank" className="inline-block py-2 underline underline-offset-2" style={{ color: C.primaryStrong }}>
              {evidence.source}<ArrowUpRight aria-hidden="true" className="ml-1 inline h-4 w-4" />
            </a>
          : <p className="text-xs">{evidence.source}</p>}
      </div>
    </details>
  )
}

export default function StreetExperience({ imageUrl, scenes, candidateCount, accident, onDone }: Props) {
  const [round, setRound] = useState(() => initialRound())
  const [photo, setPhoto] = useState(false)
  const [thumbFailed, setThumbFailed] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const reduce = useReducedMotion()
  const sound = useStreetSound()
  const { index, phase, checked, look, reconsider } = round
  const scene = scenes[index]

  useEffect(() => {
    title.current?.focus({ preventScroll: true })
    const main = title.current?.closest("main")
    if (main) main.scrollTop = 0
  }, [index, phase])

  if (!scene) return (
    <div className="space-y-4 px-5 py-4">
      <p>しゃしんから ばめんを つくれなかったよ。</p>
      <Control id="finish" onClick={onDone}>あそびかたに もどる</Control>
    </div>
  )

  function play(choice: Choice) {
    const next = stepStreet(scenes, round, choice)
    if (next === round) return
    setRound(next)
    setPhoto(false)
    if (next.reconsider) sound.cue("retry")
    else if (next.phase === "learned" || next.phase === "complete") sound.cue("complete")
    else if (choice === "stop") sound.cue("stop")
    else sound.cue(next.phase === "look" && visibleFrom(scene, next.look) ? "notice" : "look")
  }

  if (phase === "complete") return (
    <section data-testid="street-stage" data-phase={phase} className="mx-auto flex w-full max-w-md flex-col gap-4 px-5 pb-8 pt-4" style={{ color: C.ink }}>
      <div className="flex items-center gap-3">
        <Mascot size="md" mood="cheer" />
        <div>
          <p className="text-sm font-bold" style={{ color: C.primaryStrong }}>{scenes.length}ばめんを れんしゅうしたよ</p>
          <h2 ref={title} tabIndex={-1} className="mt-1 text-xl font-black">つぎは きみが せんせい！</h2>
        </div>
      </div>
      <p className="rounded-2xl p-4 text-base font-black" style={{ background: C.sunSoft }}>
        「どこで とまる？ なにを 見る？」 おうちの 人に はなしてみよう。
      </p>
      <ol className="divide-y divide-black/10 rounded-2xl bg-white px-4" style={{ boxShadow: tokens.shadow.card }}>
        {scenes.map((item) => (
          <li key={item.hazard.id} className="flex items-start gap-2.5 py-3.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" style={{ color: C.primaryStrong }} aria-hidden="true" />
            <div>
              <p className="font-black"><RubyText text={item.title} /></p>
              <p className="mt-1 text-sm font-bold leading-relaxed"><RubyText text={item.action} /></p>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-sm font-bold">ほかの きけんも あるよ。ほんとうの みちでは おとなと たしかめてね。</p>
      <Control id="restart" tone="gold" onClick={() => play("restart")}><RotateCcw aria-hidden="true" className="h-5 w-5" />さいしょから もういちど</Control>
      <Control id="finish" onClick={onDone}>あそびかたに もどる</Control>
    </section>
  )

  const overhead = phase === "reveal" || phase === "learned"
  const actorVisible = overhead || visibleFrom(scene, look)
  const ready = canReveal(scene, round)
  const checks = directions(scene)
  const answer = responses[scene.kind]
  const options = (index + (scene.side === "right" ? 1 : 0)) % 2
    ? ["decide", "rush"] as const : ["rush", "decide"] as const
  const viewLabel = photo ? "AIが えらんだ ところ" : overhead ? "うえから 見た みち" : "こどもの めせん ・ " + labels[look]
  const sceneAlt = viewLabel + "。" + scene.title + "。" + (actorVisible ? scene.reveal : scene.hint)
  const question = phase === "approach" ? "この さき、どうする？"
    : phase === "look" ? ready ? "なにが 見えたかな？" : checks.length === 1 ? "そのばで よく 見よう" : "みぎと ひだりを 見よう"
    : phase === "reveal" ? "きみなら どうする？" : "よく たしかめたね！"
  const message = phase === "approach"
    ? reconsider ? "ちょっと まって。すすむ まえに、てまえで とまろう。" : scene.hint
    : phase === "look" ? look === "ahead" ? "とまれたね。うごかずに 見まわそう。"
      : actorVisible ? labels[look] + "に " + objects[scene.actor] + "が 見えたね。"
      : "いまは 見えなくても、もう いちど たしかめよう。"
    : phase === "reveal" ? reconsider ? answer.explain : scene.reveal : scene.action

  return (
    <section
      data-testid="street-stage"
      data-phase={phase}
      className="mx-auto flex w-full max-w-[464px] flex-col gap-3 px-3.5 pb-[max(env(safe-area-inset-bottom),24px)] pt-1 sm:px-5"
      style={{ color: C.ink }}
    >
      <div className="flex min-h-11 items-center gap-2">
        <span className="inline-flex shrink-0 items-baseline gap-1 rounded-xl px-2.5 py-1.5 text-sm font-black tabular-nums text-white" style={{ background: C.night }}>
          <span style={{ color: C.sun }}>{index + 1}</span> / {scenes.length}
        </span>
        <h2 ref={title} tabIndex={-1} className="min-w-0 flex-1 text-[17px] font-black leading-snug"><RubyText text={scene.title} /></h2>
        <button
          type="button" onClick={sound.toggle} disabled={sound.unavailable} aria-pressed={sound.enabled}
          aria-label={sound.unavailable ? "おとは つかえません" : "おと"} data-testid="street-sound"
          className={"grid h-11 w-11 shrink-0 place-items-center rounded-full border border-black/10 disabled:opacity-50 " + tokens.cls.focus}
          style={{ background: sound.enabled ? C.sun : C.card }}
        >
          {sound.enabled ? <Volume2 aria-hidden="true" className="h-5 w-5" /> : <VolumeX aria-hidden="true" className="h-5 w-5" />}
        </button>
      </div>
      <div className="overflow-hidden rounded-[21px]" style={{ background: C.night, boxShadow: tokens.shadow.card }}>
        <div className="relative aspect-[4/3] w-full overflow-hidden">
          {photo
            ? <SourcePhoto scene={scene} imageUrl={imageUrl} />
            : <div role="img" aria-label={sceneAlt} className="absolute inset-0">
                <div aria-hidden="true">
                  <StreetView key={index} scene={scene} look={look} showActor={actorVisible} overhead={overhead} reduceMotion={Boolean(reduce)} />
                </div>
              </div>}
        </div>
        <div className="flex min-h-14 items-center justify-between gap-1 px-3 py-1 text-white">
          <div className="flex min-w-0 items-center gap-1.5 text-[13px] font-black">
            {overhead && !photo ? <Layers aria-hidden="true" className="h-4 w-4 shrink-0" /> : <Eye aria-hidden="true" className="h-4 w-4 shrink-0" />}
            {viewLabel}
          </div>
          <button
            type="button" data-testid="street-photo" aria-pressed={photo} onClick={() => setPhoto(!photo)}
            className={"flex min-h-11 shrink-0 touch-manipulation items-center gap-1.5 rounded-xl px-1 text-[13px] font-black " + tokens.cls.focus}
            style={{ color: C.sun }}
          >
            {photo ? <><Layers aria-hidden="true" className="h-5 w-5" />えに もどる</> : <>
              {!thumbFailed && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl} alt="" referrerPolicy="no-referrer" onError={() => setThumbFailed(true)}
                  className="h-8 w-11 rounded-md border-2 border-white object-cover" />
              )}しゃしん
            </>}
          </button>
        </div>
      </div>
      {photo ? (
        <div className="space-y-3 rounded-2xl bg-white p-4">
          <h3 className="text-lg font-black"><RubyText text={KID_LABEL_BY_KIND[scene.kind]} /></h3>
          <p className="text-sm font-bold leading-relaxed">きいろの わくは AIの よそうだよ。ほんとうに そうかな？ しゃしんと くらべよう。</p>
          <Control id="resume" tone="gold" onClick={() => setPhoto(false)}>れんしゅうに もどる</Control>
        </div>
      ) : (
        <>
          <div aria-live="polite" aria-atomic="true" className="px-1 pt-1">
            <h3 className="text-[19px] font-black leading-snug" style={{ color: C.night }}>{question}</h3>
            <p className="mt-1.5 text-[15px] font-bold leading-relaxed" style={{ color: reconsider ? "#934205" : C.ink }}>
              <RubyText text={message} />
            </p>
          </div>
          {phase === "approach" && (
            <div className="grid grid-cols-2 gap-3">
              <Control id="stop" tone="gold" onClick={() => play("stop")}><Hand aria-hidden="true" className="h-5 w-5 shrink-0" />とまる</Control>
              <Control id="go" onClick={() => play("go")}><Footprints aria-hidden="true" className="h-5 w-5 shrink-0" />すすむ</Control>
            </div>
          )}
          {phase === "look" && (
            <>
              <div className="flex gap-3">
                {checks.map((side) => {
                  const SeenIcon = checked.includes(side) ? Check : arrows[side]
                  return (
                    <Control key={side} id={side} pressed={look === side} tone={checked.includes(side) ? "seen" : "plain"} onClick={() => play(side)}>
                      <SeenIcon className="h-5 w-5 shrink-0" aria-hidden="true" />{labels[side]}を 見る
                      {checked.includes(side) && <span className="sr-only">かくにんずみ</span>}
                    </Control>
                  )
                })}
              </div>
              <Control id="reveal" disabled={!ready} tone={ready ? "gold" : "plain"} onClick={() => play("reveal")}>
                <Layers aria-hidden="true" className="h-5 w-5 shrink-0" />うえから たしかめる
                {!ready && <span className="text-[13px]">{checked.length} / {checks.length}</span>}
              </Control>
            </>
          )}
          {phase === "reveal" && (
            <div className="flex flex-col gap-2.5">
              {options.map((choice) => (
                <Control key={choice} id={choice} onClick={() => play(choice)}><RubyText text={answer[choice]} /></Control>
              ))}
            </div>
          )}
          {phase === "learned" && (
            <div className="flex flex-col gap-2.5">
              <Control id="next" tone="gold" onClick={() => play("next")}>
                {index + 1 === scenes.length ? "ふりかえりへ" : "つぎの ばめんへ"}<ChevronRight className="h-5 w-5" aria-hidden="true" />
              </Control>
              <Control id="replay" onClick={() => play("replay")}><RotateCcw className="h-4 w-4" aria-hidden="true" />この みちを もういちど</Control>
            </div>
          )}
        </>
      )}
      <p className="px-1 pt-1 text-[13px] font-bold leading-relaxed" style={{ color: C.inkSoft }}>
        {accident?.coverage?.demo ? "れんしゅうようの れいだよ。" : "しゃしんを ヒントに した れんしゅうだよ。"}
        ほんとうの みちや じことは ちがうよ。
      </p>
      <SourceNote scene={scene} accident={accident} candidateCount={candidateCount} sceneCount={scenes.length} />
    </section>
  )
}
