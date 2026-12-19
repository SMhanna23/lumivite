import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    rolldownOptions: {
      output: {
        // Keeps React/Firebase in their own stable, long-term-cacheable
        // chunks (separate from app code), so a deploy that only touches app
        // logic doesn't force every returning visitor to re-download the
        // whole vendor bundle too.
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('firebase')) return 'firebase-vendor'
            if (id.includes('react-router')) return 'react-router-vendor'
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('scheduler')) return 'react-vendor'
            if (id.includes('framer-motion')) return 'framer-motion-vendor'
          }
        }
      }
    }
  }
})