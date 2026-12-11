import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { crx, defineManifest } from '@crxjs/vite-plugin'

const icons = {
  16: 'icons/icon16.png',
  32: 'icons/icon32.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png',
} as const

const { VITE_AGENT_SERVER_ORIGIN = 'http://localhost:3000' } = loadEnv(
  process.env.NODE_ENV ?? 'development',
  process.cwd(),
  '',
)
const serverOrigin = new URL(VITE_AGENT_SERVER_ORIGIN)
if (!['http:', 'https:'].includes(serverOrigin.protocol)) {
  throw new Error('VITE_AGENT_SERVER_ORIGIN must use HTTP or HTTPS')
}

const manifest = defineManifest({
  manifest_version: 3,
  name: 'Sathi AI',
  version: '0.1.0',
  description: 'See every form field on the page, grouped and highlightable, in Chrome’s side panel.',
  permissions: ['sidePanel', 'tabs', 'scripting', 'webNavigation', 'storage'],
  host_permissions: ['<all_urls>', `${serverOrigin.origin}/*`],
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  content_scripts: [
    {
      matches: ['<all_urls>'],
      js: ['src/content/index.ts'],
      run_at: 'document_idle',
      all_frames: false,
    },
  ],
  side_panel: {
    default_path: 'sidepanel.html',
  },
  action: {
    default_title: 'Open Sathi AI',
    default_icon: icons,
  },
  icons,
})

export default defineConfig({
  plugins: [react(), tailwindcss(), crx({ manifest })],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)),
      '@content': fileURLToPath(new URL('./src/content', import.meta.url)),
      '@sidepanel': fileURLToPath(new URL('./src/sidepanel', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
