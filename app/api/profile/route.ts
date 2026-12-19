import { NextResponse } from 'next/server'

import { getActor } from '@/lib/auth/actor'
import { AuthzError } from '@/lib/db/authz'
import { getProfile, upsertOwnProfile } from '@/lib/db/repos/profiles.repo'
import { toProfileJson } from '@/lib/profile-api'
import type { LocationPrecision } from '@/lib/route-privacy'

export const runtime = 'nodejs'

function optionalNullableString(body: Record<string, unknown>, key: string): string | null | undefined {
  const value = body[key]
  if (typeof value === 'string') return value
  if (value === null) return null
  return undefined
}

export async function GET() {
  const actor = await getActor()
  if (actor.kind !== 'user') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const profile = await getProfile(actor, actor.id)
    return NextResponse.json({
      profile: toProfileJson(profile, actor.email),
      viewer: { id: actor.id, isAdmin: actor.isAdmin },
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof AuthzError) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    return NextResponse.json({ error: 'Failed to load profile' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const actor = await getActor()
  if (actor.kind !== 'user') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await request.json() as Record<string, unknown>
    // 氏名(full_name)は預からないので、送られてきても読まない(UIUX改装 項目55)
    const profile = await upsertOwnProfile(actor, actor.email ?? '', {
      displayName: optionalNullableString(body, 'display_name'),
      ...(body.location_precision !== undefined ? { locationPrecision: body.location_precision as LocationPrecision } : {}),
    })
    return NextResponse.json({ profile: toProfileJson(profile, actor.email) })
  } catch (error) {
    if (error instanceof AuthzError) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    if (error instanceof RangeError || error instanceof SyntaxError) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
  }
}
