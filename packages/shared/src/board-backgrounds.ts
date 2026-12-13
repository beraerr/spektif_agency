/**
 * Built-in board background presets. The stored value is `preset:<id>`; the web app resolves it to the
 * public file. Keep ids stable: the seed and existing boards refer to them.
 */
export const BOARD_BACKGROUND_PRESET_IDS = [
  'aurora-green',
  'indigo-night',
  'ember-dusk',
  'mint-morning',
  'landscape',
  'software',
] as const;

export type BoardBackgroundPresetId = typeof BOARD_BACKGROUND_PRESET_IDS[number];

export function isBoardBackgroundPresetId(value: unknown): value is BoardBackgroundPresetId {
  return typeof value === 'string' && (BOARD_BACKGROUND_PRESET_IDS as readonly string[]).includes(value);
}

/** Prefix of a stored board background that points at a built-in preset (not a Storage URL). */
export const BOARD_BACKGROUND_PRESET_PREFIX = 'preset:';

/** Prefix of a stored board background that points at a palette gradient. */
export const BOARD_BACKGROUND_GRADIENT_PREFIX = 'gradient:';

export function presetBackgroundValue(id: BoardBackgroundPresetId): string {
  return `${BOARD_BACKGROUND_PRESET_PREFIX}${id}`;
}

export function parsePresetBackground(value: string): BoardBackgroundPresetId | null {
  if (!value.startsWith(BOARD_BACKGROUND_PRESET_PREFIX)) return null;
  const id = value.slice(BOARD_BACKGROUND_PRESET_PREFIX.length);
  return isBoardBackgroundPresetId(id) ? id : null;
}

/** The eight palette gradient ids a board may use as a cover (same ids as the web palette). */
export const BOARD_BACKGROUND_GRADIENT_IDS = [
  'mint', 'ice', 'amber', 'rose', 'indigo', 'plum', 'ocean', 'ember',
] as const;

export type BoardBackgroundGradientId = typeof BOARD_BACKGROUND_GRADIENT_IDS[number];

export function isBoardBackgroundGradientId(value: unknown): value is BoardBackgroundGradientId {
  return typeof value === 'string' && (BOARD_BACKGROUND_GRADIENT_IDS as readonly string[]).includes(value);
}

export function gradientBackgroundValue(id: BoardBackgroundGradientId): string {
  return `${BOARD_BACKGROUND_GRADIENT_PREFIX}${id}`;
}

export function parseGradientBackground(value: string): BoardBackgroundGradientId | null {
  if (!value.startsWith(BOARD_BACKGROUND_GRADIENT_PREFIX)) return null;
  const id = value.slice(BOARD_BACKGROUND_GRADIENT_PREFIX.length);
  return isBoardBackgroundGradientId(id) ? id : null;
}

/**
 * Accepts the values `updateBoardBackground` stores: null (cleared), a preset, a palette gradient,
 * or an https URL of an uploaded image. Rejects empty strings and other shapes.
 */
export function isValidBoardBackgroundValue(value: unknown): value is string | null {
  if (value === null) return true;
  if (typeof value !== 'string' || value === '') return false;
  if (parsePresetBackground(value)) return true;
  if (parseGradientBackground(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}
