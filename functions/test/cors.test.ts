import { describe, expect, it } from 'vitest';
import { corsOptions, isOriginAllowed, normalizeOrigin, parseOriginList } from '../src/cors';
import { functionsUrl } from './helpers';

describe('isOriginAllowed', () => {
  const allowed = ['https://spektif.example.com', 'https://www.example.com/'];

  it('accepts only the configured origins (ignoring case and a trailing slash)', () => {
    expect(isOriginAllowed('https://spektif.example.com', allowed, false)).toBe(true);
    expect(isOriginAllowed('https://WWW.example.com', allowed, false)).toBe(true);
    expect(isOriginAllowed('https://evil.example.com', allowed, false)).toBe(false);
    expect(isOriginAllowed('http://spektif.example.com', allowed, false)).toBe(false);
    expect(isOriginAllowed('https://spektif.example.com.evil.test', allowed, false)).toBe(false);
  });

  it('allows localhost only when asked to (the emulators)', () => {
    expect(isOriginAllowed('http://localhost:3000', [], false)).toBe(false);
    expect(isOriginAllowed('http://localhost:3000', [], true)).toBe(true);
    expect(isOriginAllowed('http://127.0.0.1:3100', [], true)).toBe(true);
    expect(isOriginAllowed('http://localhost.evil.test', [], true)).toBe(false);
  });

  it('allows nothing when no origin is configured', () => {
    expect(isOriginAllowed('https://spektif.example.com', [], false)).toBe(false);
  });

  it('parses the comma separated param', () => {
    expect(parseOriginList('')).toEqual([]);
    expect(parseOriginList(' https://a.example.com , ,https://b.example.com')).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('normalizes origins', () => {
    expect(normalizeOrigin(' https://A.example.com/ ')).toBe('https://a.example.com');
  });
});

describe('corsOptions', () => {
  function decide(options: ReturnType<typeof corsOptions>, origin: string | undefined) {
    let answer: boolean | undefined;
    options.origin(origin, (error, allow) => {
      expect(error).toBeNull();
      answer = allow;
    });
    return answer;
  }

  it('production: only the configured origins, read per request', () => {
    let configured = ['https://spektif.example.com'];
    const options = corsOptions(() => configured, false);
    expect(decide(options, 'https://spektif.example.com')).toBe(true);
    expect(decide(options, 'https://evil.example.com')).toBe(false);
    expect(decide(options, 'http://localhost:3000')).toBe(false);
    configured = ['https://other.example.com'];
    expect(decide(options, 'https://spektif.example.com')).toBe(false);
  });

  it('emulator: localhost as well', () => {
    const options = corsOptions(() => [], true);
    expect(decide(options, 'http://localhost:3000')).toBe(true);
    expect(decide(options, 'https://evil.example.com')).toBe(false);
  });

  it('lets requests without an Origin through (they are not a browser CORS matter)', () => {
    expect(decide(corsOptions(() => [], false), undefined)).toBe(true);
  });
});

// The Functions emulator adds its own CORS headers (it answers preflights and reflects origins), so the
// emulator cannot show what production sends; it can show that the middleware keeps requests working.
describe('HTTP functions', () => {
  it('answer requests without an Origin and with the localhost origin', async () => {
    expect((await fetch(`${functionsUrl}/health`)).status).toBe(200);
    expect((await fetch(`${functionsUrl}/health`, { headers: { Origin: 'http://localhost:3000' } })).status).toBe(200);
  });
});
