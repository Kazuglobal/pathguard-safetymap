import type { HunterDangerKind } from "../kid-copy"
import { stages, type Stage } from "./stages"

export const symbols = ["ほし", "つき", "はな", "そら", "にじ", "うみ"] as const
export type Attempt = {
  id: number
  x: number
  y: number
  prediction: number
  action: number
  hint: boolean
}
export type Book = { id: string; symbol: number; pin: number | null; records: Attempt[] }
export type Shelf = { current: string; books: Book[] }
export const shelfKey = "hunter:adventure:v1"
export const newBook = (symbol: number): Book => ({
  id: crypto.randomUUID(),
  symbol,
  pin: null,
  records: [],
})

export function contains(stage: Stage, x: number, y: number) {
  const [left, top, width, height] = stage.region
  return x >= left && x <= left + width && y >= top && y <= top + height
}

export function reasonablePrediction(a: Attempt) {
  return a.prediction === 0 || (a.prediction === 1 && !!stages[a.id - 1].secondPrediction)
}

export function correct(a: Attempt) {
  return contains(stages[a.id - 1], a.x, a.y) && reasonablePrediction(a) && a.action === 0
}

// Preserve the first encounter order. A later independent answer on the original
// practice scene can also count, provided another scene was completed in between.
export function mastery(book: Book) {
  return [0, 1, 2].map((skill) => {
    const tried = new Set<number>()
    const learned = new Set<number>()
    for (const a of book.records) {
      if (stages[a.id - 1].skill !== skill) continue
      if (!a.hint && correct(a) && [...tried].some((id) => id !== a.id)) learned.add(a.id)
      tried.add(a.id)
    }
    return Math.min(2, learned.size)
  })
}

export const cards = (book: Book) => [...new Set(book.records.map((a) => a.id))]

// One record per stage for the first play, plus one for an independent success.
// Further retries cannot farm growth. A first solo success may need a second
// entry when it preceded every other scene in the same skill.
export function record(book: Book, a: Attempt): Book {
  const previous = book.records.filter((r) => r.id === a.id)
  const updated = { ...book, records: [...book.records, a] }
  const skill = stages[a.id - 1].skill
  const grew = mastery(updated)[skill] > mastery(book)[skill]
  if (previous.length && (!grew || previous.length >= 2)) return book
  if (grew && book.pin === null) updated.pin = skill
  return updated
}

export function mergeBook(target: Book, source: Book): Book {
  // Replay the stronger history for each skill. Import missing cards as
  // practice only, so separate first encounters cannot generate a new level.
  const prior = mastery(target)
  const incoming = mastery(source)
  const preferSource = (a: Attempt) => {
    const skill = stages[a.id - 1].skill
    return incoming[skill] > prior[skill]
  }
  const records = [
    ...target.records.filter((a) => !preferSource(a)),
    ...source.records.filter(preferSource),
  ]
  const ids = new Set(records.map((a) => a.id))
  for (const a of [...target.records, ...source.records]) {
    if (!ids.has(a.id)) {
      ids.add(a.id)
      records.push({ ...a, hint: true })
    }
  }
  return { ...target, records, pin: target.pin ?? source.pin }
}

export function parseBook(raw: unknown): Book | null {
  if (!raw || typeof raw !== "object") return null
  const { id, symbol, pin, records } = raw as Book
  if (
    typeof id !== "string" ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) ||
    !Number.isInteger(symbol) ||
    !symbols[symbol] ||
    !Array.isArray(records) ||
    records.length > 18
  )
    return null
  let book: Book = { id, symbol, pin: null, records: [] }
  for (const item of records) {
    if (!item || typeof item !== "object") return null
    const { id: stageId, x, y, prediction, action, hint } = item
    if (
      !Number.isInteger(stageId) ||
      !stages[stageId - 1] ||
      typeof hint !== "boolean" ||
      ![x, y].every((n) => Number.isFinite(n) && n >= 0 && n <= 100) ||
      ![prediction, action].every((n) => Number.isInteger(n) && n >= 0 && n < 3)
    )
      return null
    book = record(book, { id: stageId, x, y, prediction, action, hint })
  }
  if (pin !== null && (!Number.isInteger(pin) || !mastery(book)[pin])) return null
  return { ...book, pin }
}

export function parseShelf(raw: unknown): Shelf | null {
  if (!raw || typeof raw !== "object") return null
  const { current, books } = raw as Shelf
  if (!Array.isArray(books) || books.length < 1 || books.length > symbols.length) return null
  const parsed = books.map(parseBook).filter((b): b is Book => !!b)
  if (
    parsed.length !== books.length ||
    !parsed.some((b) => b.id === current) ||
    new Set(parsed.map((b) => b.id)).size !== parsed.length ||
    new Set(parsed.map((b) => b.symbol)).size !== parsed.length
  )
    return null
  return { current, books: parsed }
}

export function nextStage(book: Book, current?: Stage, themes: readonly number[] = [0, 1, 2]) {
  const counts = mastery(book)
  const found = cards(book)
  const pool = stages.filter((s) => themes.includes(s.skill) && s.id !== current?.id)
  const start = current?.id ?? 0
  function priority(s: Stage) {
    return (
      (found.includes(s.id) ? 100 : 0) +
      counts[s.skill] * 10 +
      ((s.id - 1 - start + stages.length) % stages.length)
    )
  }
  return pool.sort((a, b) => priority(a) - priority(b))[0] ?? stages[0]
}

/** 危険の種類ごとの、似た道の練習のテーマ(skills の番号)。似た練習が無ければ null。種類を足したら、ここも決める。 */
const themeByKind: Readonly<Record<HunterDangerKind, number | null>> = {
  blind_corner: 0,
  parked_car_shadow: 0,
  popout_spot: 0,
  turning_car: 1,
  crossing_no_signal: 1,
  driveway: 1,
  railway_crossing: 1, // 止まって、右と左を見てからわたる練習
  narrow_sidewalk: 2,
  no_sidewalk: 2,
  open_ditch: 2,
  construction: 2,
  flood_dip: null,
  falling_object: null,
  other: null,
}
const themes = new Map<string, number | null>(Object.entries(themeByKind))
export function photoThemes(hazards: readonly { kind?: string }[]) {
  return [
    ...new Set(
      hazards.flatMap((h) => {
        const skill = themes.get(h.kind ?? "") ?? null
        return skill === null ? [] : [skill]
      }),
    ),
  ].sort()
}
