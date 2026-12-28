import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    host: 'localhost',
    port: 5173,
    // APP_ORIGIN names this port, so fail rather than move to another one.
    strictPort: true,
    // The object form leaves changeOrigin off. The string form turns it on.
    proxy: { '/api': { target: 'http://127.0.0.1:8000' } },
  },
})
