"use client"

import { useEffect, useState, type RefObject } from "react"

/** 画面に入っているか。IntersectionObserver が無い環境では、いつも入っていることにする */
export function useInView(ref: RefObject<Element | null>, threshold = 0): boolean {
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    if (typeof IntersectionObserver === "undefined") {
      setInView(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting && entry.intersectionRatio >= threshold), { threshold: [0, threshold] })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, threshold])
  return inView
}
