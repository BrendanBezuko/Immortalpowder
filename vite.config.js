import { defineConfig } from 'vite'

// GitHub Pages cannot set response headers, so the production page carries its own policy.
// The dev server is left alone because Vite's hot reload needs inline scripts and a websocket.
export const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self' blob: https://archive.org https://*.archive.org",
  "connect-src 'self' https://tile.opentopomap.org https://s3.amazonaws.com/elevation-tiles-prod/",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

// Dev + preview bind to localhost only (not exposed to the LAN).
export default defineConfig({
  base: './', // relative paths so GitHub Pages project sites work
  server: { host: 'localhost', port: 5173 },
  preview: { host: 'localhost', port: 4173 },
  plugins: [{
    name: 'production-content-security-policy',
    apply: 'build',
    transformIndexHtml(html) {
      const charset = '<meta charset="UTF-8" />'
      if (!html.includes(charset)) throw new Error('Cannot find the charset tag to add the Content Security Policy')
      const policy = contentSecurityPolicy.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
      return html.replace(charset, charset + '\n    <meta http-equiv="Content-Security-Policy" content="' + policy + '" />')
    },
  }],
  // the long tests ride whole parks: a few seconds each, more on a busy machine
  test: { environment: 'node', testTimeout: 20000 },
})
