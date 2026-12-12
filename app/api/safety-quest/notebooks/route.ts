import { NextResponse } from "next/server"
import { getActor } from "@/lib/auth/actor"
import { isDemoAccountEmail } from "@/lib/auth/demo-account"
import { getDb } from "@/lib/db/client"
import { createAdventureRepo } from "@/lib/db/repos/adventure.repo"
import { parseBook } from "@/lib/hunter/adventure/progress"
import { readBoundedJsonObject } from "@/lib/read-bounded-json"
import { checkApiRateLimit, rateLimitedResponse } from "@/lib/upstash-rate-limiter"

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
}

export async function GET() {
  const actor = await getActor()
  if (actor.kind !== "user") return reply({}, 401)
  if (isDemoAccountEmail(actor.email)) return reply({}, 403)
  const { revision, books } = await createAdventureRepo(getDb()).read(actor)
  return reply({ owner: actor.id, name: actor.email || actor.id.slice(0, 8), revision, books })
}

export async function POST(request: Request) {
  const actor = await getActor()
  if (actor.kind !== "user") return reply({}, 401)
  if (isDemoAccountEmail(actor.email)) return reply({}, 403)
  if (!request.headers.get("content-type")?.startsWith("application/json")) return reply({}, 415)
  const rate = await checkApiRateLimit(`hunter-notebooks:${actor.id}`)
  if (!rate.success) return rateLimitedResponse(rate.reset)
  const parsed = await readBoundedJsonObject(request, 8192)
  if (parsed.ok === false) return reply({}, parsed.status)
  const { book, owner, revision, target, confirmed } = parsed.data
  if (owner !== actor.id || confirmed !== true) return reply({}, 403)
  const incoming = parseBook(book)
  if (
    !incoming ||
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    (target !== null && typeof target !== "string")
  )
    return reply({}, 400)
  const result = await createAdventureRepo(getDb()).save(
    actor,
    revision,
    incoming,
    typeof target === "string" ? target : null,
  )
  return result ? reply(result) : reply({}, 409)
}
