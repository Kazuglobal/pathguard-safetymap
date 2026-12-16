"use client"

import { useEffect, useRef, useState } from "react"

type Cue = "stop" | "look" | "notice" | "complete" | "retry"
const notes: Record<Cue, readonly number[]> = {
  stop: [392, 523], look: [494], notice: [659, 784], complete: [523, 659, 784, 1046], retry: [392, 330],
}

// Quiet, original mallet cues. Never play before a gesture; no audio files, autoplay or saved preference.
export function useStreetSound() {
  const context = useRef<AudioContext | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => () => {
    void context.current?.close().catch(() => {})
    context.current = null
  }, [])

  function cue(name: Cue) {
    const ctx = context.current
    if (!ctx || ctx.state !== "running") return
    notes[name].forEach((hz, index) => {
      const start = ctx.currentTime + index * 0.075
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      oscillator.frequency.value = hz
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.035, start + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22)
      oscillator.connect(gain).connect(ctx.destination)
      oscillator.start(start)
      oscillator.stop(start + 0.24)
    })
  }

  async function toggle() {
    if (context.current) {
      void context.current.close().catch(() => {})
      context.current = null
      setEnabled(false)
      return
    }
    try {
      const ctx = new AudioContext()
      context.current = ctx
      await ctx.resume()
      if (context.current !== ctx) return
      setEnabled(true)
      cue("stop")
    } catch {
      setEnabled(false)
      setUnavailable(true)
    }
  }
  return { enabled, unavailable, toggle, cue }
}
