import { defineConfig } from 'vite';

// Builds the canvas renderer as an installable ES module in lib/.
// The game page keeps using vite.config.ts.
export default defineConfig({
  build: {
    outDir: 'lib',
    emptyOutDir: true,
    lib: {
      entry: 'src/renderer/index.ts',
      formats: ['es'],
      fileName: 'index',
    },
    rollupOptions: {
      external: [/^@openuidev\/lang-core/, 'zod'],
    },
  },
});
