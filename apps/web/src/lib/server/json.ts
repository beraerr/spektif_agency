/** Reads one property of an untrusted JSON body without asserting its shape. */
export function readField(body: unknown, key: string): unknown {
  if (typeof body !== 'object' || body === null) return undefined
  return Reflect.get(body, key)
}
