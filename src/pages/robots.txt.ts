import type { APIRoute } from 'astro';
import { abs } from '../lib/site';

export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${abs('sitemap.xml')}\n`, { headers: { 'Content-Type': 'text/plain' } });
