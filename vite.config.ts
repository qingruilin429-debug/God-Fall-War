import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    host: true,
    allowedHosts: true,
    watch: {
      ignored: ['**/public/models/**'],
    },
  },
  build: {
    target: 'es2022',
  },
});
