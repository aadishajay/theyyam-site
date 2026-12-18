import { defineConfig } from 'astro/config';
import remarkDirective from 'remark-directive';
import remarkBlocks from './src/plugins/remark-blocks.mjs';
import { site, base } from './src/lib/env.mjs';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, renameSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// build.format 'file' writes /theyyams as theyyams.html; the live URLs (/theyyams/, /de/ ...) need <dir>/index.html.
const dirIndex = (dirs) => ({
  name: 'dir-index',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const out = fileURLToPath(dir);
      for (const d of dirs) {
        const f = join(out, `${d}.html`);
        if (!existsSync(f)) continue;
        mkdirSync(join(out, d), { recursive: true });
        renameSync(f, join(out, d, 'index.html'));
      }
      // group trips: /trip/<slug>/ (file format writes trip/<slug>.html)
      const trip = join(out, 'trip');
      if (existsSync(trip)) for (const f of readdirSync(trip)) {
        if (!f.endsWith('.html')) continue;
        const slug = f.slice(0, -5);
        mkdirSync(join(trip, slug), { recursive: true });
        renameSync(join(trip, f), join(trip, slug, 'index.html'));
      }
    },
  },
});

// SITE and BASE come from the environment so the same build serves the review URL and the launch domain:
//   review (GitHub Pages):  SITE=https://aadishajay.github.io BASE=/theyyam-site   (defaults)
//   launch (own domain):    SITE=https://your-domain.com    BASE=/

export default defineConfig({
  site,
  base,
  trailingSlash: 'ignore',
  build: { format: 'file', inlineStylesheets: 'always' },
  integrations: [dirIndex(['theyyams', 'de', 'fr', 'es'])],
  markdown: { remarkPlugins: [remarkDirective, remarkBlocks] },
});
