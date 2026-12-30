import { defineConfig } from 'vite'

// Dev + preview bind to localhost only (not exposed to the LAN).
export default defineConfig({
  base: './', // relative paths so GitHub Pages project sites work
  server: { host: 'localhost', port: 5173 },
  preview: { host: 'localhost', port: 4173 },
  // the long tests ride whole parks: a few seconds each, more on a busy machine
  test: { environment: 'node', testTimeout: 20000 },
})
