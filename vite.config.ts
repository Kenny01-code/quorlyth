import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:8787' } },
  build: {
    manifest: 'offline-manifest.json',
    rollupOptions: {
      output: {
        manualChunks(id) {
          const moduleId = id.replaceAll('\\\\', '/')
          if (moduleId.includes('/node_modules/three/')) return 'three'
          if (moduleId.includes('/node_modules/@supabase/')) return 'supabase'
          if (
            moduleId.includes('/node_modules/react-router/')
            || moduleId.includes('/node_modules/react-router-dom/')
            || moduleId.includes('/node_modules/@remix-run/router/')
          ) return 'router'
          if (
            moduleId.includes('/node_modules/react/')
            || moduleId.includes('/node_modules/react-dom/')
            || moduleId.includes('/node_modules/scheduler/')
          ) return 'react'
        },
      },
    },
  },
})
