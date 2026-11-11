/*
 * Tailwind is pointed at KyroNET's tokens and nothing else.
 *
 * `theme` (not `theme.extend`) is overridden for colour, spacing, radius, type,
 * weight and motion, so a class outside the system generates no CSS. The
 * kyronet-guard plugin in vite.config.ts then fails the build on any such
 * class, which is what keeps off-scale values from slipping in.
 *
 * Naming is utility + token name, one to one with design/kyronet/tokens.json:
 *   bg-bg, bg-bg-raised, bg-bg-inset, bg-bg-hover, bg-bg-selected
 *   border-border (hairline), border-border-strong (control edge)
 *   text-text, text-text-muted, text-text-subtle
 *   bg-accent, hover:bg-accent-hover, text-accent-text, bg-accent-subtle, text-on-accent
 *   text-success | warning | danger | info, bg-danger, text-on-danger
 *   p-4 = --space-4, rounded-md = --radius-md, h-control-md, h-row, w-sidebar
 *   text-h1 | h2 | h3 | lead | body | small | label | data | code
 */

const token = (name) => `var(--${name})`;

const colors = {
  transparent: 'transparent',
  current: 'currentColor',
  inherit: 'inherit',
  bg: token('bg'),
  'bg-raised': token('bg-raised'),
  'bg-inset': token('bg-inset'),
  'bg-hover': token('bg-hover'),
  'bg-selected': token('bg-selected'),
  border: token('border'),
  'border-strong': token('border-strong'),
  text: token('text'),
  'text-muted': token('text-muted'),
  'text-subtle': token('text-subtle'),
  accent: token('accent'),
  'accent-hover': token('accent-hover'),
  'accent-text': token('accent-text'),
  'accent-subtle': token('accent-subtle'),
  'on-accent': token('on-accent'),
  focus: token('focus'),
  success: token('success'),
  warning: token('warning'),
  danger: token('danger'),
  'danger-hover': token('danger-hover'),
  'on-danger': token('on-danger'),
  info: token('info'),
  // The scrim under dialogs and the drawer: bg at 70%, no blur.
  scrim: 'color-mix(in srgb, var(--bg) 70%, transparent)',
};

// The 4px grid. 0.5 (2px) and px exist for optical alignment only, as in
// kyronet.css (chip padding, toggle thumb, icon baselines).
const spacing = {
  0: '0',
  px: '1px',
  0.5: '2px',
  1: token('space-1'),
  2: token('space-2'),
  3: token('space-3'),
  4: token('space-4'),
  6: token('space-6'),
  8: token('space-8'),
  12: token('space-12'),
  16: token('space-16'),
  24: token('space-24'),
};

// Named sizes from the system, available to h-, w-, min-h-, min-w-, size-.
const sizes = {
  'control-sm': token('control-sm'),
  'control-md': token('control-md'),
  'control-lg': token('control-lg'),
  row: token('row'),
  icon: token('icon'),
  sidebar: token('sidebar'),
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  corePlugins: {
    // The system has no shadows, rings, blur or gradients.
    boxShadow: false,
    boxShadowColor: false,
    dropShadow: false,
    ringWidth: false,
    ringColor: false,
    ringOpacity: false,
    ringOffsetWidth: false,
    ringOffsetColor: false,
    blur: false,
    backdropBlur: false,
    backdropFilter: false,
    gradientColorStops: false,
    backgroundImage: false,
  },
  theme: {
    colors,
    spacing,
    borderRadius: {
      none: token('radius-none'),
      sm: token('radius-sm'),
      md: token('radius-md'),
      lg: token('radius-lg'),
      full: token('radius-full'),
    },
    borderWidth: {
      DEFAULT: token('stroke'),
      0: '0',
      2: token('stroke-strong'),
    },
    fontFamily: {
      sans: [token('font-sans')],
      mono: [token('font-mono')],
    },
    // KyroNET text styles. Heading sizes carry their weight and tracking.
    fontSize: {
      h1: ['40px', { lineHeight: '44px', letterSpacing: '-0.03em', fontWeight: '600' }],
      'h1-sm': ['32px', { lineHeight: '36px', letterSpacing: '-0.03em', fontWeight: '600' }],
      h2: ['24px', { lineHeight: '30px', letterSpacing: '-0.02em', fontWeight: '600' }],
      h3: ['16px', { lineHeight: '22px', letterSpacing: '-0.01em', fontWeight: '600' }],
      lead: ['16px', { lineHeight: '24px' }],
      body: ['14px', { lineHeight: '20px' }],
      small: ['13px', { lineHeight: '18px' }],
      label: ['11px', { lineHeight: '16px', letterSpacing: '0.08em', fontWeight: '500' }],
      data: ['13px', { lineHeight: '18px' }],
      code: ['13px', { lineHeight: '20px' }],
      'code-input': ['20px', { lineHeight: '24px', letterSpacing: '0.3em', fontWeight: '500' }],
    },
    fontWeight: {
      normal: '400',
      medium: '500',
      semibold: '600',
    },
    letterSpacing: {
      normal: '0',
    },
    transitionDuration: {
      DEFAULT: '80ms',
      80: '80ms',
      120: '120ms',
    },
    transitionTimingFunction: {
      DEFAULT: 'cubic-bezier(0.2, 0, 0, 1)',
    },
    // Enter only, once, 120ms. Nothing loops.
    keyframes: {
      enter: {
        from: { opacity: '0', transform: 'translateY(4px)' },
        to: { opacity: '1', transform: 'translateY(0)' },
      },
      fade: {
        from: { opacity: '0' },
        to: { opacity: '1' },
      },
      drawer: {
        from: { transform: 'translateX(-100%)' },
        to: { transform: 'translateX(0)' },
      },
    },
    animation: {
      enter: 'enter 120ms cubic-bezier(0.2, 0, 0, 1)',
      fade: 'fade 120ms cubic-bezier(0.2, 0, 0, 1)',
      drawer: 'drawer 120ms cubic-bezier(0.2, 0, 0, 1)',
    },
    maxWidth: {
      none: 'none',
      full: '100%',
      content: token('content'),
      measure: token('measure'),
      // Component widths taken from kyronet.css.
      dialog: '480px',
      'dialog-lg': '640px',
      auth: '400px',
      toast: '360px',
    },
    extend: {
      // Room for a trailing action inside an input (kn-input-wrap).
      padding: { 'control-lg': token('control-lg') },
      height: sizes,
      minHeight: { ...spacing, ...sizes },
      width: sizes,
      minWidth: { ...spacing, ...sizes },
      size: sizes,
    },
  },
  plugins: [],
};
