# Hue Art Gallery website

React + Vite + Tailwind site. All content comes from JSON files that the CMS edits:

    content/paintings/*.json     content/artists/*.json
    content/exhibitions/*.json   content/site.json (gallery info, About/Home text)
    content/home.json            home page header photos (CMS: Home Page Header)
    public/images/               uploaded photos
    public/admin/                Decap CMS (login via DecapBridge) -> <site>/admin/
    public/admin/floorplan.js    exhibition floor plan editor (drag paintings onto the plan)

Each file has both languages: English under the field name, Mongolian under
the same name + `_mn` (`title`, `title_mn`). The build combines them into
/data/*.json (see vite.config.ts); `src/lib/data.ts` reads them.
The editor's live preview is `public/admin/preview.js`: it copies the site's
layout, so update it too when a page's design changes.

Hue Assistant (`/assistant/`): staff send photos + notes from their phone, Claude drafts the
item in English and Mongolian, and it arrives as a pull request. Page: `assistant/` and
`src/assistant/`; server: `worker/` (Cloudflare Worker). Setup: [SETUP.md](SETUP.md).

Mobile app data: read-only JSON at `/api/v1/` (built by `scripts/app-api.ts`), described in
[API.md](API.md). Short QR links `/p/<painting>` open the painting's page.

Colors and fonts: top of `src/index.css` (the DESIGN TOKENS block).
Contact form: Netlify Forms (declared in `index.html`, sent from `src/pages/AboutPage.tsx`).

    npm install
    npm run dev      # local preview
    npm run build    # what Netlify runs (see netlify.toml)
