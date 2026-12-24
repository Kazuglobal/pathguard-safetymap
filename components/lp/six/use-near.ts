"use client"

import { useEffect, useState, type RefObject } from "react"

/** 画面に近づいたか。一度近づいたら true のまま(下の方にある重いものを、開いた瞬間に読まないため) */
export function useNear(ref: RefObject<Element | null>, margin = "900px 0px"): boolean {
  const [near, setNear] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!element || near) return
    if (typeof IntersectionObserver === "undefined") {
      setNear(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setNear(true) }, { rootMargin: margin })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, near, margin])
  return near
}
