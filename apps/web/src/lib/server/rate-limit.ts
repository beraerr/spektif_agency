/**
 * A small in-memory sliding-window rate limiter. The state lives in the memory of one Node.js process, which is
 * enough for the single container this app is deployed as. With several instances every instance would count
 * on its own (the effective limit becomes `limit x instances`); move the counters to a shared store then.
 */
export interface RateLimiter {
  /** Records one attempt of `key`. `allowed` is false once the key used up its attempts inside the window. */
  hit(key: string): { allowed: boolean; retryAfterSeconds: number }
}

export function createRateLimiter(options: {
  limit: number
  windowMs: number
  now?: () => number
}): RateLimiter {
  const { limit, windowMs } = options
  const now = options.now ?? Date.now
  const attempts = new Map<string, number[]>()

  /** Drops expired timestamps of every key so abandoned keys do not pile up. */
  function sweep(current: number): void {
    for (const [key, timestamps] of attempts) {
      const live = timestamps.filter((timestamp) => current - timestamp < windowMs)
      if (live.length === 0) attempts.delete(key)
      else attempts.set(key, live)
    }
  }

  return {
    hit(key) {
      const current = now()
      sweep(current)
      const timestamps = attempts.get(key) ?? []
      if (timestamps.length >= limit) {
        const retryAfterMs = timestamps[0] + windowMs - current
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) }
      }
      timestamps.push(current)
      attempts.set(key, timestamps)
      return { allowed: true, retryAfterSeconds: 0 }
    },
  }
}

/**
 * The caller's IP as seen by the reverse proxy. The proxy (Caddy) sets `X-Forwarded-For`; the first entry is the
 * client. When the app is reachable without a proxy the header can be forged, so the limit then only slows down
 * honest clients: keep the container behind the proxy (see DEPLOY.md).
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  if (forwarded) return forwarded
  return headers.get('x-real-ip')?.trim() || 'unknown'
}
