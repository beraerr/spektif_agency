/** Generates the simple SVG "mock posts" that the seed attaches to demo cards. */

const SIZE = 1080;
const CAPTION_LINE_LENGTH = 26;
const MAX_CAPTION_LINES = 3;
const LIGHT_TEXT = '#FFFFFF';
const DARK_TEXT = '#1A1A1A';
// Relative luminance above which dark text is easier to read than white text.
const DARK_TEXT_LUMINANCE_THRESHOLD = 0.6;

export interface MockPost {
  clientName: string;
  brandColor: string;
  caption: string;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function luminance(hexColor: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hexColor);
  if (!match) {
    throw new Error(`Brand color must be a #RRGGBB hex value, got "${hexColor}"`);
  }
  const [r, g, b] = [match[1], match[2], match[3]].map(channel => parseInt(channel, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Greedy word wrap; a word longer than the line gets a line of its own. */
function wrapCaption(caption: string): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of caption.split(/\s+/).filter(Boolean)) {
    if (current && `${current} ${word}`.length > CAPTION_LINE_LENGTH) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  if (lines.length > MAX_CAPTION_LINES) {
    throw new Error(`Caption "${caption}" needs more than ${MAX_CAPTION_LINES} lines`);
  }
  return lines;
}

/** 1080x1080 SVG: brand-colored background, client name, caption. */
export function renderMockPost(post: MockPost): string {
  const textColor = luminance(post.brandColor) > DARK_TEXT_LUMINANCE_THRESHOLD ? DARK_TEXT : LIGHT_TEXT;
  const captionLines = wrapCaption(post.caption);
  const firstCaptionY = 560 - ((captionLines.length - 1) * 60) / 2;
  const captionMarkup = captionLines
    .map((line, index) => `<text x="540" y="${firstCaptionY + index * 70}" font-size="56" text-anchor="middle">${escapeXml(line)}</text>`)
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <rect width="${SIZE}" height="${SIZE}" fill="${post.brandColor}"/>
  <rect x="60" y="60" width="${SIZE - 120}" height="${SIZE - 120}" fill="none" stroke="${textColor}" stroke-opacity="0.45" stroke-width="4"/>
  <g fill="${textColor}" font-family="Helvetica, Arial, sans-serif">
    <text x="540" y="240" font-size="68" font-weight="700" text-anchor="middle">${escapeXml(post.clientName)}</text>
    <line x1="340" y1="300" x2="740" y2="300" stroke="${textColor}" stroke-width="4"/>
    ${captionMarkup}
    <text x="540" y="960" font-size="30" text-anchor="middle" fill-opacity="0.7">Demo mock post</text>
  </g>
</svg>
`;
}
