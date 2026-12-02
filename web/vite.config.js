import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Im Dev-Betrieb läuft die API auf :8787, Vite auf :5173 und reicht /api durch.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8787',
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})