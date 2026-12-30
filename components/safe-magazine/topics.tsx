"use client"

import { useState, type ReactNode } from "react"

interface MagazineTopicsProps {
  topics: { id: string; label: string; icon: ReactNode }[]
  cards: { id: string; topic: string; article: ReactNode }[]
}

/** 初期表示には全記事のリンクを含める。絞り込みのために記事本文をブラウザへ配信しない。 */
export function MagazineTopics({ topics, cards }: MagazineTopicsProps) {
  const [selected, setSelected] = useState("")
  const visible = selected ? cards.filter(card => card.topic === selected) : cards
  const options = [{ id: "", label: "すべて", icon: null }, ...topics]

  return (
    <>
      <div role="group" aria-label="特集のテーマ" className="flex gap-2 overflow-x-auto pb-4 scrollbar-hide">
        {options.map(({ id, label, icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === selected}
            onClick={() => setSelected(id)}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:border-gray-300 aria-pressed:border-gray-900 aria-pressed:bg-gray-900 aria-pressed:text-white"
          >
            {icon}
            {label}
          </button>
        ))}
      </div>
      <p role="status" className="sr-only">{visible.length}件の特集記事</p>
      <div className="space-y-4">
        {visible.map(({ id, article }) => <div key={id}>{article}</div>)}
      </div>
    </>
  )
}
