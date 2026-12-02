# Hue Art Gallery website — notes for Claude

Bilingual (English / Mongolian) website of Hue Art Gallery, Ulaanbaatar.
React + Vite + Tailwind, hosted on **Cloudflare** (Worker with static assets).
The owner is not a developer: explain in plain words, show what changed, and test
before handing over.

## How it fits together

- **Hosting:** Cloudflare Worker `hueartgallery` (`wrangler.jsonc`), live at
  `https://hueartgallery.bayasakhenkhtsetseg.workers.dev`. Every merge to `main` deploys
  by itself (Cloudflare "Workers Builds"). No custom domain yet (planned).
- **Content:** one JSON file per item in `content/paintings/`, `content/artists/`,
  `content/exhibitions/`, plus `content/site.json` and `content/home.json` (home page
  header). `vite.config.ts` combines them into `/data/*.json`; `src/lib/data.ts` reads them.
- **Content format:** English under the field name, Mongolian under the same name + `_mn`
  (`title`, `title_mn`); photos, prices and dates once; optional fields grouped under
  `size` / `details`. If one language is empty the site shows the other. (Older
  `{ "en": {...}, "mn": {...} }` files are still read, but nothing should write them.)
- **Admin (`/admin`):** Decap CMS 3.17.3 from unpkg, config in `public/admin/config.yml`,
  login and saving through **DecapBridge** (`backend` section: don't change it). Every text
  field is an EN/MN pair. Live preview: `public/admin/preview.js` copies the site's
  card/page layouts and uses `/admin/site.css` (a copy of the site CSS made by the build).
  Phone layout and the Publish popup: CSS in `public/admin/index.html`. Installable as the
  home-screen app "Hue Admin" (`public/admin/manifest.webmanifest`, icons in
  `public/admin/icons/`). No service worker; `public/_headers` sends no-cache for `/admin/*`.
- **Hue Assistant (`/assistant/`):** staff send photos + notes; Claude drafts the item in
  EN + MN; the Worker opens a **pull request** (never writes to `main`). Page:
  `assistant/index.html` + `src/assistant/`; server: `worker/` (only runs for
  `/assistant*` and `/api/assistant/*`, see `run_worker_first`). Setup and staff list:
  `SETUP.md`. Behind **Cloudflare Access** (email PIN; team `hue-gallery.cloudflareaccess.com`,
  AUD in `wrangler.jsonc`); the Worker also verifies the Access JWT. Secrets
  `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` live only in Cloudflare. Model: `claude-sonnet-5-5`
  (`CLAUDE_MODEL`), streamed, structured JSON output, server-side fallback.
  Troubleshooting page: `/api/assistant/diagnose` (checks the key and the Claude call).
- **Unused leftovers** (safe to ignore; can be deleted): root `admin/`, root `data/`,
  `painting-details.html`, `netlify.toml`.

## Rules

- **Always work on a new branch and open a PR**; the owner merges. Never push to `main`.
- **Staff edit content on `main` all the time through `/admin`** (commits "… via
  DecapBridge"). Fetch `main` before starting, and check their content still works
  (photos exist, artists/paintings referenced exist) when a change touches content.
- Don't edit `content/` files in code PRs unless asked; test with temporary local edits
  and put them back.
- **Fields live in three places — keep them in sync:** `public/admin/config.yml` (CMS),
  `src/assistant/shared.ts` (`FIELDS`, Assistant + Worker), and `public/admin/preview.js`.
- **Claude's answer format (`worker/claude.ts`):** no nullable / `anyOf` fields. The API
  allows at most 16 union-typed parameters; "not given" is `""`, `0` or `[]` and
  `cleanValue()` turns them back into empty. Facts (artist, price, size, year, dates…)
  must quote the notes; the Worker drops unquoted ones (keeps the old value when editing).
- The **Cloudflare "Workers Builds" check fails on every branch except `main`** (known,
  not caused by PRs). Builds on `main` pass. Reproduce locally if a PR changes the Worker.
- Colours and fonts are tokens at the top of `src/index.css` (incl. `--rgb-sold`, the red
  dot); add new colours there and in `tailwind.config.js`.
- Painting cards (`src/components/Cards.tsx`) show the **whole** painting
  (`object-contain` in a fixed 4:5 frame) and a red dot for sold / reserved; the admin
  preview has a copy of the card.
- Uploads: Cloudflare serves at most **25 MB per file**; a bigger file breaks every deploy.
  Header videos should be short muted loops (15–20 s, under ~10 MB).

## Checking work

```bash
npm install --no-package-lock
```

```bash
npm run build && npm run typecheck && npm run lint
```

- Site + Worker locally like Cloudflare: `npx wrangler dev` (after `npm run build`).
- Assistant without real keys (localhost only):
  `npx wrangler dev --var DEV_ACCESS_EMAIL:you@example.com --var DEV_MOCK:1`;
  the would-be PR is at `/api/assistant/dev/last`.
- Admin locally: `npm run build`, serve with `npx wrangler dev` or `npx vite preview`, and
  run `npx decap-server` (the config has `local_backend: true`). Don't use `npm run dev`
  for the admin: it serves the old root `admin/` folder.
- unpkg.com may be blocked in cloud sessions: get `decap-cms@3.17.3` with `npm pack` and
  route the unpkg URL to it in Playwright.
- No lockfile is committed; install with `--no-package-lock`.

## Open items (as of 2026-12-02)

- Test **Submit** in the Assistant once (the GitHub token hasn't been used yet); close the
  test PR without merging.
- **Netlify leftovers:** the About page contact form still posts to Netlify Forms, so
  messages most likely reach no one (needs a new way to send, e.g. through the Worker);
  `netlify.toml`, the `og:image` URL in `index.html` and README lines still mention
  Netlify. The owner should disconnect the repo in Netlify's dashboard.
- Ideas the owner may want later: YouTube links for exhibition videos (the page only
  plays direct files now); a check that blocks uploads over 25 MB; replacing DecapBridge
  with Cloudflare Access + the Worker (decided to wait: DecapBridge works and staff use
  the Assistant for most additions).
