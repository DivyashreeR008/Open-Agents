/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Black and charcoal carry the interface; red is the only hue and is
        // spent on primary actions, active states and the hovered row.
        surface: {
          DEFAULT: '#0A0A0A',
          card: '#141414',
          input: '#1A1A1A',
          hover: '#1F1F1F',
        },
        // White text on `accent` is 4.9:1. Red text on dark surfaces must use
        // `accent-ink`, which stays above 5:1 where the solid red does not.
        accent: {
          DEFAULT: '#DB1420',
          hover: '#B80F1A',
          ink: '#FF5C60',
          muted: 'rgba(219, 20, 32, 0.14)',
        },
        // Kept as a second neutral so existing markup still resolves.
        ember: {
          DEFAULT: '#A3A3A3',
          muted: 'rgba(163, 163, 163, 0.10)',
        },
        border: {
          DEFAULT: '#262626',
          light: '#3A3A3A',
        },
        text: {
          primary: '#FAFAFA',
          secondary: '#B4B4B4',
          // Muted metadata stays above 4.5:1 on every dark surface.
          muted: '#949494',
        },
        // Semantic states stay neutral; callsites pair them with icons and
        // explicit labels so a failure is never confused with a red action.
        success: '#A3A3A3',
        error: '#FAFAFA',
        warning: '#D4D4D4',
      },
      fontFamily: {
        display: ['Inter Tight Variable', 'Inter Variable', 'system-ui', 'sans-serif'],
        sans: ['Inter Variable', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono Variable', 'Fira Code', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        // Square everything. Structure comes from rules, not from radii.
        none: '0px',
        DEFAULT: '0px',
        sm: '0px',
        md: '0px',
        lg: '0px',
        xl: '0px',
        '2xl': '0px',
        '3xl': '0px',
      },
      boxShadow: {
        // No glow. Elevation is a hairline plus a luminance step.
        panel: '0 1px 0 0 rgba(255, 255, 255, 0.04) inset',
        pop: '0 24px 48px -24px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(255, 255, 255, 0.06)',
      },
    },
  },
  plugins: [],
}
