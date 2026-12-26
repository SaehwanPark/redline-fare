import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import project from './package.json' with { type: 'json' };
import { shipping } from './scripts/shipping.ts';

export default defineConfig({
  base: './',
  plugins: [preact(), shipping()],
  define: { __DRIVE_VERSION__: JSON.stringify(project.version) },
  // Archived builds under artifacts/ are inputs to compatibility tests, not dev pages.
  optimizeDeps: { entries: ['index.html', 'dev/**/*.html'] },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    // Keep Three.js/Rapier chunk warnings realistic without disabling them silently
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'vendor-three';
          if (id.includes('node_modules/@dimforge/rapier3d-compat')) return 'vendor-rapier';
          if (id.includes('node_modules/preact')) return 'vendor-ui';
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
