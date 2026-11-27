import { defineConfig } from 'vite';

export default defineConfig({
  // Use relative base path so it deploys seamlessly to GitHub Pages, Vercel, and Cloudflare Pages
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false
  }
});
