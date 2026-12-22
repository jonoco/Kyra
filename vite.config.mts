import { defineConfig } from 'vite'
import saveGrid from './tools/save-grid.mts'

export default defineConfig(({ mode }) => ({
  // relative paths, so the site works under a subpath such as /Kyra/
  base: './',
  plugins: [saveGrid()],
  define: {
    __DEV__: JSON.stringify(mode !== 'production'),
    __DEBUG__: JSON.stringify(mode === 'debug'),
  },
  server: { port: 3000 },
  build: {
    // keep bundles apart from the game assets copied from public/assets
    assetsDir: 'static',
    // Phaser CE alone is well over the default 500 kB warning limit
    chunkSizeWarningLimit: 2000,
  },
}))
