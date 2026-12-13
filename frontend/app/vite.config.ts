import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

// One self-contained HTML file: scripts, styles and the font are inlined, so the preview
// runs anywhere with no outside requests (and no CDN, which cloud sessions block).
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: {
    alias: {
      // The same fictional world as the public site. Nothing in it is real.
      '@mock': fileURLToPath(new URL('../web/site/mock.js', import.meta.url)),
    },
  },
  build: { assetsInlineLimit: 100_000_000, cssCodeSplit: false },
});
