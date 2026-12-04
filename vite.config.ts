import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

/*
  The CMS (public/admin) saves one JSON file per item in content/:
    content/paintings/*.json, content/artists/*.json, content/exhibitions/*.json,
    content/site.json, content/home.json (home page header)
  Each file holds { "en": {...}, "mn": {...} }. This plugin combines them into
  the files the site loads: /data/paintings.json, /data/painters.json,
  /data/events.json, /data/site.json, /data/home.json (served live in dev, written on build).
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
    : [];
  return JSON.stringify({ [list.key]: items });
}

/*
  The CMS preview (public/admin/preview.js) draws pages with the site's own
  stylesheet. Vite gives the built CSS a changing name, so a copy is also
  saved at /admin/site.css (and served there in dev).
*/
/*
  Cloudflare refuses to publish when any one file is over 25 MiB, which
  would stop every later change from going live. Such a file (e.g. a camera
  video uploaded in the admin) is left out of the build instead, with a
  warning in the build log; the admin also refuses uploads over 20 MB.
*/
const MAX_ASSET_BYTES = 25 * 1024 * 1024;

function skipOversizeFiles(): Plugin {
  return {
    name: 'skip-oversize-files',
    apply: 'build',
    closeBundle() {
      const out = fileURLToPath(new URL('./dist', import.meta.url));
      const walk = (dir: string): string[] =>
        readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
      for (const file of existsSync(out) ? walk(out) : []) {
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

function contentData(): Plugin {
  return {
    name: 'content-data',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = req.url?.match(/^\/data\/([\w-]+\.json)(\?|$)/);
        const body = m && buildData(m[1]);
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
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), contentData(), previewStyles(), skipOversizeFiles()],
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
      // The site, and the Hue Assistant page (/assistant/, see SETUP.md).
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        assistant: fileURLToPath(new URL('./assistant/index.html', import.meta.url)),
      },
    },
  },
});
