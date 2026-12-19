import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 5173,
    // `vite preview` rejects any Host header it does not recognise, which is
    // the right default: it stops a browser on another machine being tricked
    // into talking to this server. The end-to-end stack reaches the frontend
    // by its compose service name, so that one name has to be allowed.
    // Nothing here affects a production deployment, which serves the built
    // files from nginx and never runs Vite at all.
    allowedHosts: ['frontend-e2e'],
  },
  optimizeDeps: {
    include: ['matrix-js-sdk'],
  },
})
