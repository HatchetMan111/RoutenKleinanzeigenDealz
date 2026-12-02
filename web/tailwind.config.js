/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Marke: dunkle Fläche + Limetten-Akzent (wie die anderen LichtValley-Apps)
        ink: { 950: '#0b0f0c', 900: '#111713', 850: '#151d18', 800: '#1a241d', 700: '#243128' },
        lime: { 400: '#c6f24e', 500: '#b4e63a', 600: '#9ccc2b' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 10px 30px -12px rgba(0,0,0,.45)',
      },
    },
  },
  plugins: [],
}