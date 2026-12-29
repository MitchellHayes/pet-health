import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { serviceWorker } from './sw-plugin.ts'

export default defineConfig({
  plugins: [react(), serviceWorker()],
  build: {
    // The oldest browsers with light-dark(). For older ones the build would rewrite it in a way
    // that ignores a color-scheme set on part of a page.
    cssTarget: ['chrome123', 'firefox120', 'safari17.5'],
  },
  server: {
    host: 'localhost',
    port: 5173,
    // APP_ORIGIN names this port, so fail rather than move to another one.
    strictPort: true,
    // The object form leaves changeOrigin off. The string form turns it on.
    proxy: { '/api': { target: 'http://127.0.0.1:8000' } },
  },
})
