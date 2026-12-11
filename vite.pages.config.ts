import { defineConfig } from 'vite'

/** Static test-page server: `pnpm dev:pages` serves ./test-pages on :4174. */
export default defineConfig({
  root: '.',
  server: {
    port: 4174,
    strictPort: true,
    host: '0.0.0.0',
  },
})
