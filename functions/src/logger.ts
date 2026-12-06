/**
 * Thin wrapper around `firebase-functions/logger` that respects FUNCTIONS_LOG_LEVEL.
 * Levels: debug < info < warn < error. Default is info (production and `dev:all`).
 * Tests set FUNCTIONS_LOG_LEVEL=warn so only warnings and errors print.
 */
import * as functionsLogger from 'firebase-functions/logger';

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 } as const;
type Level = keyof typeof LEVELS;

function configuredLevel(): Level {
  const raw = (process.env.FUNCTIONS_LOG_LEVEL ?? 'info').toLowerCase();
  return raw in LEVELS ? (raw as Level) : 'info';
}

function shouldLog(level: Level): boolean {
  return LEVELS[level] >= LEVELS[configuredLevel()];
}

type LogFn = typeof functionsLogger.info;

function wrap(level: Level, fn: LogFn): LogFn {
  return ((...args: Parameters<LogFn>) => {
    if (shouldLog(level)) fn(...args);
  }) as LogFn;
}

export const logger = {
  debug: wrap('debug', functionsLogger.debug),
  info: wrap('info', functionsLogger.info),
  warn: wrap('warn', functionsLogger.warn),
  error: wrap('error', functionsLogger.error),
  write: functionsLogger.write,
};
