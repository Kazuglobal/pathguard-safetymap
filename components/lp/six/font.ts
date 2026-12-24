import localFont from "next/font/local"

// 見出しの明朝(Shippori Mincho B1・SIL OFL)。使う文字だけを抜き出してある(scripts/lp/subset-mincho.py)
export const lpMincho = localFont({
  src: "../../../app/lp/fonts/shippori-mincho-b1-lp.woff2",
  weight: "700",
  display: "swap",
  variable: "--font-lp-mincho",
  fallback: ["Hiragino Mincho ProN", "Yu Mincho", "serif"],
})
