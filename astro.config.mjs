// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://sublimrebirth.example', // TODO: replace with the production domain (see src/config/site.ts)
  vite: {
    plugins: [tailwindcss()],
  },
  image: {
    // Sharp is bundled with Astro; outputs WebP/AVIF at build time.
  },
});
