import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

/** Static test-page server: `pnpm dev:pages` serves ./test-pages on :4174. */
export default defineConfig({
  root: '.',
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)),
      '@content': fileURLToPath(new URL('./src/content', import.meta.url)),
      '@sidepanel': fileURLToPath(new URL('./src/sidepanel', import.meta.url)),
    },
  },
  server: {
    port: 4174,
    strictPort: true,
    host: '0.0.0.0',
  },
})
