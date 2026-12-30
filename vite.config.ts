import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { join } from 'node:path';
import { buildAppApi, SITE_URL } from './scripts/app-api';

/*
  The CMS (public/admin) saves one JSON file per item in content/:
    content/paintings/*.json, content/artists/*.json, content/exhibitions/*.json,
    content/site.json, content/home.json (home page header)
  Each file holds { "en": {...}, "mn": {...} }. This plugin combines them into
  the files the site loads: /data/paintings.json, /data/painters.json,
  /data/events.json, /data/site.json, /data/home.json (served live in dev, written on build).
  The mobile app's API (/api/v1/*.json, see scripts/app-api.ts and API.md)
  is made the same way.
*/
const CONTENT = fileURLToPath(new URL('./content', import.meta.url));
const LISTS: Record<string, { folder: string; key: string }> = {
  'paintings.json': { folder: 'paintings', key: 'paintings' },
  'painters.json': { folder: 'artists', key: 'painters' },
  'events.json': { folder: 'exhibitions', key: 'events' },
};

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** "Price display: Enquire for price": the price stays in the CMS file but is left out of the public data. */
function hidePrice<T extends object>(item: T): T {
  const p = item as { price_display?: unknown; price?: unknown };
  if (p.price_display !== 'enquire' || p.price == null) return item;
  const copy = { ...p };
  delete copy.price;
  return copy as T;
}

function buildData(name: string): string | null {
  if (name === 'site.json' || name === 'home.json') {
    const file = join(CONTENT, name);
    return existsSync(file) ? JSON.stringify(readJson(file)) : null;
  }
  const list = LISTS[name];
  if (!list) return null;
  const dir = join(CONTENT, list.folder);
  const items = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .map((f) => ({ id: f.slice(0, -5).normalize('NFC'), ...(readJson(join(dir, f)) as object) }))
        .map(hidePrice)
    : [];
  return JSON.stringify({ [list.key]: items });
}

/*
  The CMS preview (public/admin/preview.js) draws pages with the site's own
  stylesheet. Vite gives the built CSS a changing name, so a copy is also
  saved at /admin/site.css (and served there in dev).
*/
/*
  Photos and file sizes in the published site (dist/), after every build:

  1. Web-sized photos. Staff upload camera originals through the admin; the
     site gets a copy resized to at most 2400 px on the long side (JPEG/WebP,
     quality 82, camera rotation applied). Photos already that small and
     under 1.5 MB, PNGs (logos, transparency) and videos are left as they
     are. The originals in public/images/ are never changed.
  2. Cloudflare refuses to publish when any one file is over 25 MiB, which
     would stop every later change from going live. Such a file (e.g. a
     camera video) is left out of the site instead, with a warning in the
     build log.
*/
const MAX_PHOTO_PX = 2400;
const RESIZE_OVER_BYTES = 1.5 * 1024 * 1024;
const MAX_ASSET_BYTES = 25 * 1024 * 1024;

function optimizeSiteFiles(): Plugin {
  return {
    name: 'optimize-site-files',
    apply: 'build',
    async closeBundle() {
      const out = fileURLToPath(new URL('./dist', import.meta.url));
      if (!existsSync(out)) return;
      const walk = (dir: string): string[] =>
        readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

      // 1. Web-sized photos
      const images = join(out, 'images');
      const photos = existsSync(images) ? walk(images).filter((f) => /\.(jpe?g|webp)$/i.test(f)) : [];
      let resized = 0;
      let before = 0;
      let after = 0;
      const shrink = async (file: string) => {
        try {
          const size = statSync(file).size;
          const meta = await sharp(file).metadata();
          if (Math.max(meta.width ?? 0, meta.height ?? 0) <= MAX_PHOTO_PX && size <= RESIZE_OVER_BYTES) return;
          let pipeline = sharp(file, { failOn: 'none' })
            .rotate()
            .resize({ width: MAX_PHOTO_PX, height: MAX_PHOTO_PX, fit: 'inside', withoutEnlargement: true });
          pipeline = /\.webp$/i.test(file) ? pipeline.webp({ quality: 82 }) : pipeline.jpeg({ quality: 82, mozjpeg: true });
          const data = await pipeline.toBuffer();
          if (data.length >= size) return; // never make a file bigger
          writeFileSync(file, data);
          resized++;
          before += size;
          after += data.length;
        } catch (err) {
          this.warn(`Could not resize ${file.slice(out.length + 1)} (published as it is): ${(err as Error).message}`);
        }
      };
      for (let i = 0; i < photos.length; i += 4) await Promise.all(photos.slice(i, i + 4).map(shrink));
      if (resized) {
        console.log(`Photos: ${resized} resized for the web, ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB`);
      }

      // 2. Nothing over Cloudflare's 25 MB limit
      for (const file of walk(out)) {
        const size = statSync(file).size;
        if (size < MAX_ASSET_BYTES) continue;
        unlinkSync(file);
        this.warn(
          `${file.slice(out.length + 1)} is ${(size / 1048576).toFixed(1)} MB, over Cloudflare's 25 MB limit: ` +
            'left out of the site. Replace it with a smaller file in the admin.',
        );
      }
    },
  };
}

function previewStyles(): Plugin {
  return {
    name: 'preview-styles',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split('?')[0] !== '/admin/site.css') return next();
        try {
          const css = await server.transformRequest('/src/index.css?direct');
          res.setHeader('Content-Type', 'text/css; charset=utf-8');
          res.end(css?.code ?? '');
        } catch (err) {
          next(err);
        }
      });
    },
    generateBundle(_options, bundle) {
      // The main site's stylesheet (the build also has the assistant page's).
      const site = Object.values(bundle).find((f) => f.type === 'chunk' && f.isEntry && f.facadeModuleId?.endsWith('src/main.tsx'));
      const cssName = site?.type === 'chunk' ? [...(site.viteMetadata?.importedCss ?? [])][0] : undefined;
      const css = cssName ? bundle[cssName] : Object.values(bundle).find((f) => f.type === 'asset' && f.fileName.endsWith('.css'));
      if (css && css.type === 'asset') this.emitFile({ type: 'asset', fileName: 'admin/site.css', source: css.source });
    },
  };
}

/** sitemap.xml: the fixed pages plus each painting, painter and exhibition page (their `url` in the app API). */
function sitemap(api: Record<string, string>): string {
  const paths = ['/', '/paintings', '/painters', '/events', '/about'];
  for (const [file, key] of [['artworks.json', 'artworks'], ['artists.json', 'artists'], ['exhibitions.json', 'exhibitions']]) {
    const items = (JSON.parse(api[file] ?? '{}')[key] ?? []) as { url?: string }[];
    for (const item of items) if (item.url) paths.push(item.url);
  }
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const urls = paths.map((p) => `  <url><loc>${esc(SITE_URL + p)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function contentData(): Plugin {
  return {
    name: 'content-data',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0] ?? '';
        const data = path.match(/^\/data\/([\w-]+\.json)$/);
        const api = path.match(/^\/api\/v1\/([\w-]+\.json)$/);
        const body = data ? buildData(data[1]) : api ? buildAppApi(CONTENT)[api[1]] : null;
        if (!body) return next();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(body);
      });
    },
    generateBundle() {
      for (const name of ['site.json', 'home.json', ...Object.keys(LISTS)]) {
        const source = buildData(name);
        if (source) this.emitFile({ type: 'asset', fileName: `data/${name}`, source });
      }
      // The mobile app's API (scripts/app-api.ts, API.md)
      const api = buildAppApi(CONTENT);
      for (const [name, source] of Object.entries(api)) {
        this.emitFile({ type: 'asset', fileName: `api/v1/${name}`, source });
      }
      // For search engines: every page on the main domain, and where to find the list.
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap(api) });
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nDisallow: /admin/\nDisallow: /assistant/\nDisallow: /api/\nDisallow: /c/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`,
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), contentData(), previewStyles(), optimizeSiteFiles()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    rollupOptions: {
      // The site, the Hue Assistant page (/assistant/, see SETUP.md), and the
      // certificates page of the admin (the admin itself is in public/admin).
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        assistant: fileURLToPath(new URL('./assistant/index.html', import.meta.url)),
        certificates: fileURLToPath(new URL('./admin/certificates/index.html', import.meta.url)),
      },
    },
  },
});
