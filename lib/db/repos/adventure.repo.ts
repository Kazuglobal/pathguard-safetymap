import { and, eq } from "drizzle-orm"
import { assertCan, type Actor } from "../authz"
import type { AppDb } from "../client"
import { adventureShelves } from "../schema"
import { mergeBook, symbols, type Book } from "@/lib/hunter/adventure/progress"

type Owner = Extract<Actor, { kind: "user" }>

// A revision belongs to a whole shelf. Checking it in the UPDATE, rather than
// just in JavaScript, prevents two browsers overwriting each other's transfers.
export function createAdventureRepo(db: AppDb) {
  async function read(actor: Owner) {
    assertCan(actor, "select", "adventure_shelves", { ownerId: actor.id })
    const [row] = await db.select().from(adventureShelves).where(eq(adventureShelves.userId, actor.id))
    return row ?? { revision: 0, books: [] as Book[] }
  }

  async function save(actor: Owner, revision: number, incoming: Book, target: string | null) {
    const current = await read(actor)
    if (current.revision !== revision) return null
    const prior = current.books.find((b) => b.id === target)
    if (target !== null && !prior) return null
    if (current.books.some((b) => b.id === incoming.id && b.id !== target)) return null
    let next = incoming
    if (prior) {
      next = mergeBook(prior, incoming)
      if (incoming.id === prior.id) next = { ...next, pin: incoming.pin }
    } else {
      if (current.books.length >= symbols.length) return null
      if (current.books.some((b) => b.symbol === incoming.symbol)) {
        next = {
          ...incoming,
          symbol: symbols.findIndex((_, i) => !current.books.some((b) => b.symbol === i)),
        }
      }
    }
    const books = prior ? current.books.map((b) => (b.id === target ? next : b)) : [...current.books, next]
    const value = { books, revision: revision + 1 }
    assertCan(actor, revision ? "update" : "insert", "adventure_shelves", { ownerId: actor.id })
    const result = revision
      ? await db
          .update(adventureShelves)
          .set(value)
          .where(and(eq(adventureShelves.userId, actor.id), eq(adventureShelves.revision, revision)))
          .returning()
      : await db
          .insert(adventureShelves)
          .values({ userId: actor.id, ...value })
          .onConflictDoNothing()
          .returning()
    return result.length ? { ...value, saved: next } : null
  }
  return { read, save }
}
