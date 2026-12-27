import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// Two entry points: the side panel UI (HTML) and the MV3 service worker (module).
// Output names are fixed so that public/manifest.json can reference them directly.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        sidepanel: root('./sidepanel.html'),
        'service-worker': root('./src/background/service-worker.ts'),
        'content-google': root('./src/content/google-results.ts'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
