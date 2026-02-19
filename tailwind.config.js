/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class', // Manual dark mode toggling
  theme: {
    extend: {
      animation: {
        'pulse-slow': 'pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      colors: {
        hikari: {
          50: '#f0f9ff',
          100: '#e0f2fe',
          200: '#bae6fd',
          300: '#7dd3fc',
          400: '#38bdf8',
          500: '#0ea5e9',
          600: '#0284c7',
          700: '#0369a1',
          800: '#075985',
          900: '#0c4a6e',
          950: '#082f49',
        },
        // Cyberpunk / Modern Palette
        dark: {
          950: '#020617', // Deepest Navy (Background)
          900: '#0f172a', // Sidebar / Cards
          800: '#1e293b', // Lighter Cards
          700: '#334155', // Borders
          200: '#e2e8f0', // Text
          100: '#f1f5f9', // Headings
        },
        primary: {
          300: '#c4b5fd',
          400: '#a78bfa',
          500: '#8b5cf6', // Electric Purple
          600: '#7c3aed',
        },
        secondary: {
          400: '#fb7185',
          500: '#f43f5e', // Hot Pink
          600: '#e11d48',
        }
      },
      fontFamily: {
        sans: ['Outfit', 'Inter', 'system-ui', 'sans-serif'],
      }
    },
  },
  plugins: [
    require('tailwindcss-animate'),
  ],
}
