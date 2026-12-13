/** @type {import('tailwindcss').Config} */
const plugin = require("tailwindcss/plugin")

/**
 * Typographic scale. Named `type-*` (not `text-*`) so tailwind-merge never mistakes a size for a colour.
 * Page titles use Archivo Expanded (display), UI text Instrument Sans, long text IBM Plex Sans.
 */
const typeScale = plugin(function ({ addUtilities }) {
  const display = "var(--font-display), var(--font-body), ui-sans-serif, system-ui, sans-serif"
  const ui = "var(--font-ui), var(--font-body), ui-sans-serif, system-ui, sans-serif"
  const body = "var(--font-body), ui-sans-serif, system-ui, sans-serif"
  const displayFace = { fontFamily: display, fontStretch: "125%", fontWeight: "700" }
  addUtilities({
    ".type-display": { ...displayFace, fontSize: "clamp(2.25rem, 1.6rem + 2.4vw, 3.5rem)", lineHeight: "1.1", letterSpacing: "-0.01em" },
    ".type-h1": { ...displayFace, fontSize: "clamp(1.5rem, 1.2rem + 1vw, 2rem)", lineHeight: "1.12", letterSpacing: "-0.01em" },
    ".type-title": { ...displayFace, fontSize: "1.0625rem", lineHeight: "1.3", letterSpacing: "-0.01em", fontWeight: "700" },
    ".type-h2": { fontFamily: ui, fontSize: "1.25rem", lineHeight: "1.3", letterSpacing: "-0.01em", fontWeight: "600" },
    ".type-h3": { fontFamily: ui, fontSize: "1rem", lineHeight: "1.4", fontWeight: "600" },
    ".type-body": { fontFamily: body, fontSize: "0.9375rem", lineHeight: "1.6", fontWeight: "400" },
    ".type-small": { fontFamily: body, fontSize: "0.8125rem", lineHeight: "1.5", fontWeight: "400" },
    ".type-eyebrow": { fontFamily: ui, fontSize: "0.6875rem", lineHeight: "1.2", letterSpacing: "0.24em", fontWeight: "500", textTransform: "uppercase" },
    ".type-stat": { ...displayFace, fontSize: "clamp(1.75rem, 1.4rem + 1vw, 2.25rem)", lineHeight: "1", letterSpacing: "-0.01em", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  })
})

module.exports = {
  darkMode: ["class"],
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        body: ["var(--font-body)", "ui-sans-serif", "system-ui", "sans-serif"],
        ui: ["var(--font-ui)", "var(--font-body)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-body)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        brand: {
          primary: "hsl(var(--brand-primary) / <alpha-value>)",
          secondary: "rgb(var(--brand-secondary-rgb) / <alpha-value>)",
          accent: "hsl(var(--brand-accent) / <alpha-value>)",
          success: "hsl(var(--brand-success) / <alpha-value>)",
          warning: "hsl(var(--brand-warning) / <alpha-value>)",
          error: "hsl(var(--brand-error) / <alpha-value>)",
          indigo: "hsl(var(--brand-indigo) / <alpha-value>)",
          ice: "hsl(var(--brand-ice) / <alpha-value>)",
          teal: "hsl(var(--brand-teal) / <alpha-value>)",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring) / <alpha-value>)",
        background: "hsl(var(--background) / <alpha-value>)",
        foreground: "hsl(var(--foreground) / <alpha-value>)",
        "foreground-2": "hsl(var(--foreground-2) / <alpha-value>)",
        "foreground-3": "hsl(var(--foreground-3) / <alpha-value>)",
        "surface-raised": "hsl(var(--surface-raised) / <alpha-value>)",
        "surface-sunk": "hsl(var(--surface-sunk) / <alpha-value>)",
        primary: {
          DEFAULT: "hsl(var(--primary) / <alpha-value>)",
          foreground: "hsl(var(--primary-foreground) / <alpha-value>)",
          hover: "hsl(var(--primary-hover) / <alpha-value>)",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary) / <alpha-value>)",
          foreground: "hsl(var(--secondary-foreground) / <alpha-value>)",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive) / <alpha-value>)",
          foreground: "hsl(var(--destructive-foreground) / <alpha-value>)",
        },
        muted: {
          DEFAULT: "hsl(var(--muted) / <alpha-value>)",
          foreground: "hsl(var(--muted-foreground) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "hsl(var(--accent) / <alpha-value>)",
          foreground: "hsl(var(--accent-foreground) / <alpha-value>)",
          text: "hsl(var(--accent-text) / <alpha-value>)",
          glow: "var(--accent-glow)",
        },
        popover: {
          DEFAULT: "hsl(var(--popover) / <alpha-value>)",
          foreground: "hsl(var(--popover-foreground) / <alpha-value>)",
        },
        card: {
          DEFAULT: "hsl(var(--card) / <alpha-value>)",
          foreground: "hsl(var(--card-foreground) / <alpha-value>)",
        },
        hairline: "var(--hairline)",
        glass: {
          fill: "var(--glass-fill)",
          ring: "var(--glass-ring)",
          edge: "var(--glass-edge)",
          hover: "var(--glass-hover)",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 4px)",
        sm: "calc(var(--radius) - 8px)",
        card: "var(--radius)",
        inner: "14px",
      },
      backgroundImage: {
        "gradient-brand": "var(--gradient-brand)",
        "gradient-cool": "var(--gradient-cool)",
        "gradient-warm": "var(--gradient-warm)",
        "gradient-danger": "var(--gradient-danger)",
      },
      boxShadow: {
        brand: "var(--brand-shadow)",
        card: "var(--card-shadow)",
        layered: "var(--card-shadow-layered)",
        raised: "var(--card-shadow-raised)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: 0 },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: 0 },
        },
        "grid-drift": {
          "0%": { transform: "translate3d(0, 0, 0)" },
          "50%": { transform: "translate3d(-1.5%, -1%, 0)" },
          "100%": { transform: "translate3d(0, 0, 0)" },
        },
        "fade-rise": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "hero-enter": {
          "0%": { opacity: "0", transform: "scale(0.98) translateY(8px)" },
          "100%": { opacity: "1", transform: "scale(1) translateY(0)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "grid-drift": "grid-drift 28s ease-in-out infinite",
        "fade-rise": "fade-rise 360ms cubic-bezier(0.22, 1, 0.36, 1) both",
        "hero-enter": "hero-enter 700ms cubic-bezier(0.22, 1, 0.36, 1) both",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), typeScale],
}
