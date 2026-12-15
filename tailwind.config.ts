import type { Config } from 'tailwindcss';

/**
 * Design tokens for the storefront. "brand" is a deep ink used for primary
 * actions, "accent" a warm terracotta used sparingly for sale/highlight badges,
 * and "mpesa" the M-Pesa green so the payment CTA is instantly recognisable.
 */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f6f6f7',
          100: '#e2e3e6',
          200: '#c5c7cd',
          300: '#9fa2ac',
          400: '#787c88',
          500: '#5d616d',
          600: '#494c56',
          700: '#3b3d45',
          800: '#26272c',
          900: '#16171a',
        },
        accent: {
          50: '#fdf4f0',
          100: '#fae3d8',
          400: '#e07a52',
          500: '#d0603a',
          600: '#b44a28',
        },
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
