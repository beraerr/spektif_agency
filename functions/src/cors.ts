/**
 * CORS policy of the HTTP functions. In production only the origins listed in the `ALLOWED_WEB_ORIGINS`
 * param may call them from a browser; the Firebase emulators additionally accept any localhost origin.
 * Requests without an `Origin` header (curl, server to server) are not a CORS matter and pass through;
 * they are authenticated by the ID token like every other request.
 */
import { logger } from './logger';

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** `https://Example.com/` and `https://example.com` are the same origin. */
export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '').toLowerCase();
}

/** Splits the comma separated `ALLOWED_WEB_ORIGINS` value; blank entries are ignored. */
export function parseOriginList(raw: string): string[] {
  return raw.split(',').map(origin => origin.trim()).filter(origin => origin !== '');
}

export function isOriginAllowed(origin: string, allowedOrigins: readonly string[], allowLocal: boolean): boolean {
  const normalized = normalizeOrigin(origin);
  if (allowedOrigins.some(allowed => normalizeOrigin(allowed) === normalized)) return true;
  return allowLocal && LOCAL_ORIGIN.test(normalized);
}

type OriginCallback = (error: Error | null, allow?: boolean) => void;

/** Options for the `cors` package. `allowedOrigins` is read per request, because params resolve at runtime. */
export function corsOptions(allowedOrigins: () => readonly string[], allowLocal: boolean) {
  return {
    origin: (origin: string | undefined, callback: OriginCallback) => {
      if (!origin || isOriginAllowed(origin, allowedOrigins(), allowLocal)) {
        callback(null, true);
        return;
      }
      logger.warn('CORS: origin is not in ALLOWED_WEB_ORIGINS', { origin });
      callback(null, false);
    },
    maxAge: 3600
  };
}
