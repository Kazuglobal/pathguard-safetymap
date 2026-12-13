"use client"

import Image from "next/image"
import { useRef, useState, type MouseEvent } from "react"
import { Play, RotateCcw } from "lucide-react"
import styles from "./lp-street.module.css"

export function LpCrossing() {
  const video = useRef<HTMLVideoElement>(null)
  const [hint, setHint] = useState(false)
  const [answered, setAnswered] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [still, setStill] = useState(false)
  const [before, setBefore] = useState(false)

  function reveal() {
    setAnswered(true)
    setBefore(false)
    const clip = video.current
    if (unavailable || !clip || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setStill(true)
      return
    }
    setStill(false)
    clip.currentTime = 0
    void clip.play().catch(error => {
      if (error.name !== "AbortError") setUnavailable(true)
    })
  }

  function guess(event: MouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    if (event.detail && (x < 0.69 || y < 0.31 || y > 0.64)) {
      setHint(true)
      return
    }
    reveal()
  }

  const showStill = still || unavailable
  const showAnswer = answered && !before

  return (
    <div className={styles.experience} id="crossing">
      <p className={styles.kicker}>親子で危険さがし</p>
      <h2 className={styles.title}>次の車は、どこから<br />曲がってくるかな？</h2>
      <div className={styles.film}>
        <Image src="/images/lp/street/corner-before.webp" alt={showAnswer ? "" : "高架下の交差点。手前に横断歩道があります。"} fill unoptimized />
        <video ref={video} playsInline muted preload="none" aria-label="右から赤い車が曲がり、横断歩道を通る様子"
          className={showAnswer && !showStill ? styles.shown : styles.hidden}
          poster="/images/lp/street/corner-before.webp" onError={() => setUnavailable(true)}
          src="/videos/lp/corner-detail.mp4" />
        {showStill && showAnswer && <Image src="/images/lp/street/corner-after.webp" alt="右から曲がってきた赤い車" fill unoptimized />}
        {!answered && (
          <button type="button" onClick={guess} className={styles.target} aria-label="写真の中で車が曲がってくる方向を選ぶ" />
        )}
        {hint && !answered && <span className={styles.hint} aria-hidden="true" />}
      </div>
      <div className={styles.actions}>
        <p aria-live="polite">{showAnswer ? "右から曲がる車が、横断歩道を通るね。" :
          hint ? "高架の右側に注目してみよう。" : "車が来そうなところをタップしてね。"}</p>
        {!answered ? <button type="button" onClick={reveal}><Play size={18} />答えを見る</button> :
          <>
            <button type="button" onClick={() => showStill ? setBefore(!before) : reveal()}>
              <RotateCcw size={18} />{showStill ? before ? "答えを見る" : "車が出る前を見る" : "もう一度見る"}
            </button>
            <button className={styles.reset} type="button" onClick={() => {
              if (video.current && !video.current.paused) video.current.pause()
              setAnswered(false)
              setHint(false)
              setBefore(false)
            }}>もう一度さがす</button>
          </>}
      </div>
    </div>
  )
}
