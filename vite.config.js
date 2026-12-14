import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  build: {
    chunkSizeWarningLimit: 1500, // Three.js is a large library
    rollupOptions: { output: { manualChunks: { three: ['three'] } } }
  }
});
