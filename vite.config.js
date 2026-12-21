import { defineConfig } from 'vite'

// Dev + preview bind to localhost only (not exposed to the LAN).
export default defineConfig({
  server: { host: 'localhost', port: 5173 },
  preview: { host: 'localhost', port: 4173 },
  test: { environment: 'node' },
})
