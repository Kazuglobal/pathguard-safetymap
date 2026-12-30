"use client"

import { Printer } from "lucide-react"

export function PrintSheet() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-forest-strong bg-paper-card px-4 py-2 font-bold text-forest-strong hover:bg-forest-soft focus-visible:ring-2 focus-visible:ring-forest-strong focus-visible:ring-offset-2 [@media(scripting:none)]:hidden"
    >
      <Printer aria-hidden="true" size={20} />
      A4の点検シートを印刷
    </button>
  )
}
