import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// Build just this document and the modules it imports, never the Next app or public/.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: false,
  envDir: false,
  resolve: { alias: { '@': fileURLToPath(new URL('../..', import.meta.url)) } },
  css: { postcss: { plugins: [] } },
  esbuild: { jsx: 'automatic' },
})
