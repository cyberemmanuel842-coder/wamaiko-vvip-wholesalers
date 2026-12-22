import type { Config } from 'tailwindcss';

/**
 * Design tokens taken from the Wamaiko VVIP logo: "brand" is the logo's navy
 * (WAMAIKO lettering) used for text and primary actions, "accent" the violet of
 * the "VVIP WHOLESALERS" tagline for highlights, "gold" the pen nib, and
 * "mpesa" the M-Pesa green so the payment CTA is instantly recognisable.
 */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f4f6fb',
          100: '#e6eaf4',
          200: '#cbd3e7',
          300: '#a3b0d2',
          400: '#7385b5',
          500: '#52659b',
          600: '#3e5085',
          700: '#33436f',
          800: '#24325a',
          900: '#18223f',
        },
        accent: {
          50: '#f5f2ff',
          100: '#ebe4fe',
          400: '#9b7cf2',
          500: '#7f5ae6',
          600: '#6a45cf',
        },
        gold: { 50: '#faf6ee', 400: '#c9ab6d', 500: '#b6995e', 600: '#977b44' },
        mpesa: { 500: '#3aa335', 600: '#2f8a2b', 700: '#256f22' },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Playfair Display"', 'Georgia', 'serif'],
      },
      boxShadow: { card: '0 1px 2px rgb(0 0 0 / 0.04), 0 4px 16px rgb(0 0 0 / 0.06)' },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
        pulseRing: { '0%': { transform: 'scale(.9)', opacity: '.8' }, '100%': { transform: 'scale(1.6)', opacity: '0' } },
      },
      animation: {
        'fade-in': 'fade-in .25s ease-out both',
        'pulse-ring': 'pulseRing 1.6s cubic-bezier(.2,.6,.4,1) infinite',
      },
      spacing: { safe: 'env(safe-area-inset-bottom)' },
    },
  },
  plugins: [],
};

export default config;
