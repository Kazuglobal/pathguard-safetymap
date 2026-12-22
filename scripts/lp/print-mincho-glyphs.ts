/** 紹介HPの見出しで使う文字を、重複なしで並べて出す(app/lp/fonts/glyphs.txt の中身) */
import { LP_MINCHO_TEXTS } from "../../lib/lp-experience"

const kana = Array.from({ length: 0x3096 - 0x3041 + 1 }, (_, i) => String.fromCharCode(0x3041 + i)).join("")
console.info([...new Set([...LP_MINCHO_TEXTS.join(""), ...kana])].filter((c) => c.trim()).sort().join(""))
