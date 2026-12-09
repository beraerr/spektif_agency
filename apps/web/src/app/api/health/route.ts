import { NextResponse } from 'next/server'

// Liveness probe for the Docker healthcheck and uptime monitors: no auth, no secrets, no backend calls.
export const dynamic = 'force-dynamic'

export function GET() {
  return NextResponse.json({ ok: true })
}
