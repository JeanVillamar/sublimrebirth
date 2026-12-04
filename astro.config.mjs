// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://sublimrebirth.example', // TODO: replace with the production domain (see src/config/site.ts)
  vite: {
    plugins: [tailwindcss()],
    // Pre-bundle GSAP at server start so late dependency discovery never serves stale (504) chunks.
    optimizeDeps: { include: ['gsap', 'gsap/ScrollTrigger'] },
  },
  image: {
    // Sharp is bundled with Astro; outputs WebP/AVIF at build time.
  },
});
