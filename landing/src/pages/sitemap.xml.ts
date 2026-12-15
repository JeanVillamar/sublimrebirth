import type { APIRoute } from 'astro';
import { site } from '../config/site';

/** Indexable pages only. /gracias/ is transactional (noindex) and intentionally absent. */
const paths = ['/', '/descargar/', '/terminos/', '/licencia/', '/privacidad/', '/reembolsos/'];

export const GET: APIRoute = ({ site: astroSite }) => {
  const origin = astroSite ?? new URL(site.url);
  const urls = paths.map((p) => `  <url><loc>${new URL(p, origin).toString()}</loc></url>`).join('\n');
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
