import type React from "react"
import localFont from "next/font/local"
import "./lp.css"

// 見出しの明朝(Shippori Mincho B1・SIL OFL)。使う文字だけを抜き出してある(scripts/lp/subset-mincho.py)
const mincho = localFont({
  src: "./fonts/shippori-mincho-b1-lp.woff2",
  weight: "700",
  display: "swap",
  variable: "--font-lp-mincho",
  fallback: ["Hiragino Mincho ProN", "Yu Mincho", "serif"],
})

export default function LpLayout({ children }: { children: React.ReactNode }) {
  return <div className={`lp-root ${mincho.variable}`}>{children}</div>
}
