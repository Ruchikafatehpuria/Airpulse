import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// Built into ../server/web_dist, which Flask serves. In development, `npm run dev`
// proxies the API to the Flask server on port 5050.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: '../server/web_dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('recharts') || id.includes('d3-')) return 'charts'
          if (id.includes('leaflet')) return 'map'
          if (id.includes('motion')) return 'motion'
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:5050', '/static': 'http://localhost:5050', '/m': 'http://localhost:5050', '/admin': 'http://localhost:5050' },
  },
})
