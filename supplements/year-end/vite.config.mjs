import { fileURLToPath } from 'node:url'

// This article companion has its own document and only loads its own assets.
// Never copy the product's public directory, app providers or build environment.
export default {
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: '/special/year-end/',
  publicDir: false,
  envDir: false,
  css: { postcss: { plugins: [] } },
  esbuild: { jsx: 'automatic' },
  build: {
    outDir: fileURLToPath(new URL('../../public/special/year-end/', import.meta.url)),
    emptyOutDir: false,
  },
}
