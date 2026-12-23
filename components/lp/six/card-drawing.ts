// 「うちの約束カード」を1枚の画像に描く。画面で見せるものと、保存・共有するものを同じ絵にする

export const CARD_WIDTH = 1080
export const CARD_HEIGHT = 1440

export interface PromiseCard {
  /** 例: 1年生の目の高さ */
  eyeLabel: string
  eyeCm: number
  /** 例: 町田市で、歩いている人の事故が多い時間 */
  peakLabel: string
  peak: string
  /** 数字の出典・期間・大人も含むこと。画像だけが残っても分かるように、カードの中に書く */
  source: string
  promises: readonly string[]
  question: string
  title: string
  footer: string
}

export interface CardArt {
  lupe: CanvasImageSource | null
  qr: CanvasImageSource | null
  /** 見出しの明朝の書体名(使う文字しか入っていないので、決まった文にだけ使う) */
  mincho: string
}

const INK = "#1b2420"
const SOFT = "#56615b"
const RED = "#cf2129"
const HEDGE = "#143523"
const SANS = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", "Meiryo", sans-serif'
const LEFT = 84
const RIGHT = CARD_WIDTH - 84

/** 1行に入らない文を折り返す。行の頭に句読点や閉じかっこを置かない */
export function wrapText(text: string, fits: (line: string) => boolean): string[] {
  const lines: string[] = []
  let line = ""
  for (const char of text) {
    if (line && !fits(line + char)) {
      if ("、。」』)！？ー".includes(char)) {
        lines.push(line + char)
        line = ""
        continue
      }
      lines.push(line)
      line = char
      continue
    }
    line += char
  }
  return line ? [...lines, line] : lines
}

export function drawPromiseCard(context: CanvasRenderingContext2D, card: PromiseCard, art: CardArt): void {
  const text = (value: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = "left") => {
    context.font = font
    context.fillStyle = color
    context.textAlign = align
    context.fillText(value, x, y)
  }
  /** 1行に収まるまで文字を小さくして書く */
  const fitted = (value: string, y: number, weight: number, size: number, color: string) => {
    context.font = `${weight} ${size}px ${SANS}`
    const scale = Math.min(1, (RIGHT - LEFT) / Math.max(1, context.measureText(value).width))
    text(value, LEFT, y, `${weight} ${Math.floor(size * scale)}px ${SANS}`, color)
  }
  const line = (y: number) => {
    context.strokeStyle = "#d9dedb"
    context.lineWidth = 3
    context.beginPath()
    context.moveTo(LEFT, y)
    context.lineTo(RIGHT, y)
    context.stroke()
  }

  context.textBaseline = "alphabetic"
  context.fillStyle = "#fffdf7"
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)
  context.fillStyle = HEDGE
  context.fillRect(0, 0, CARD_WIDTH, 218)
  text(card.title, LEFT, 142, `700 76px ${art.mincho}, serif`, "#fff")
  if (art.lupe) context.drawImage(art.lupe, CARD_WIDTH - 292, 34, 232, 232)

  // 目の高さと、町の時間
  text(card.eyeLabel, LEFT, 306, `700 34px ${SANS}`, SOFT)
  text(`約${card.eyeCm}cm`, LEFT, 396, `800 82px ${SANS}`, INK)
  line(436)
  fitted(card.peakLabel, 500, 700, 34, SOFT)
  fitted(card.peak, 586, 800, 82, RED)
  text(card.source, LEFT, 636, `500 26px ${SANS}`, SOFT)
  line(664)

  // 角の約束
  card.promises.forEach((promise, index) => {
    const y = 758 + index * 106
    context.fillStyle = RED
    context.beginPath()
    context.arc(LEFT + 36, y - 20, 36, 0, Math.PI * 2)
    context.fill()
    text(String(index + 1), LEFT + 36, y - 4, `800 44px ${SANS}`, "#fff", "center")
    text(promise, LEFT + 100, y, `700 58px ${art.mincho}, serif`, INK)
  })

  // 今夜の質問
  context.fillStyle = "#f8dbe0"
  context.beginPath()
  context.roundRect?.(LEFT - 24, 1026, RIGHT - LEFT + 48, 196, 28)
  context.fill()
  text("今夜、ひとつだけ聞く", LEFT + 12, 1080, `700 30px ${SANS}`, SOFT)
  context.font = `700 44px ${SANS}`
  wrapText(card.question, (value) => context.measureText(value).width <= RIGHT - LEFT - 24)
    .slice(0, 2)
    .forEach((value, index) => text(value, LEFT + 12, 1138 + index * 58, `700 44px ${SANS}`, INK))

  if (art.qr) context.drawImage(art.qr, RIGHT - 148, 1256, 148, 148)
  text("PathGuardian", LEFT, 1330, `800 44px ${SANS}`, INK)
  text(card.footer, LEFT, 1384, `500 28px ${SANS}`, SOFT)
}
