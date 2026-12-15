// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://sublimrebirth.com', // keep in sync with src/config/site.ts
  // The host redirects /page -> /page/ (307), so every URL is canonical with a trailing slash.
  trailingSlash: 'always',
  vite: {
    plugins: [tailwindcss()],
    // Pre-bundle GSAP at server start so late dependency discovery never serves stale (504) chunks.
    optimizeDeps: { include: ['gsap', 'gsap/ScrollTrigger'] },
  },
  image: {
    // Sharp is bundled with Astro; outputs WebP/AVIF at build time.
  },
});
