import type { Config } from 'tailwindcss';
import colors from 'tailwindcss/colors';

/**
 * Identité « Dépannage Express » : pétrole profond (confiance), corail signalisation (action),
 * neutres sable chauds — volontairement éloignée des bleus/jaunes habituels du secteur.
 */
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { 50: '#eef6f5', 100: '#d3e8e6', 200: '#a9d1cd', 300: '#74b1ab', 400: '#3f8c86', 500: '#1f6f6a', 600: '#145954', 700: '#104744', 800: '#0d3836', 900: '#0b2b2a', 950: '#061a19' },
        accent: { 50: '#fff2ee', 100: '#ffe0d6', 200: '#ffc0ad', 300: '#ff9b7d', 400: '#ff7651', 500: '#ff5a36', 600: '#e8431f', 700: '#c13417' },
        sand: { 50: '#fbf8f3', 100: '#f5efe5', 200: '#eadfcf', 300: '#dccbb2', 400: '#c4ac8a', 500: '#a88d68' },
        // Gris chauds partout (au lieu des gris bleutés par défaut)
        slate: colors.stone,
      },
      fontFamily: {
        sans: ['"DM Sans Variable"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Bricolage Grotesque Variable"', '"DM Sans Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: { '4xl': '2rem' },
      boxShadow: {
        card: '0 1px 0 rgba(11,43,42,0.04), 0 8px 24px -12px rgba(11,43,42,0.18)',
        pop: '0 6px 0 0 #0b2b2a',
      },
    },
  },
  plugins: [],
} satisfies Config;
