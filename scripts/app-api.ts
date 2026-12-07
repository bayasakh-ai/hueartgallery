/*
  Public read API for the mobile app (and anyone else): plain JSON files
  made from content/ at build time, served at /api/v1/ next to the site.
  There is no server code: the files update whenever the site is rebuilt,
  i.e. every time staff save something in the admin.

    /api/v1/index.json         gallery info, links, when the data was built
    /api/v1/exhibitions.json   every exhibition, newest first
    /api/v1/artists.json       every artist
    /api/v1/artworks.json      every painting

  Texts come in both languages: { "en": "...", "mn": "..." }; an empty one is
  filled from the other language, as on the site. Image and video paths start
  with "/" and are relative to the site's address. Full description: API.md.

  Change the shape only by adding fields. Anything that would break an app
  already on people's phones goes in a new /api/v2/ instead.
*/
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The site's own address (custom domain on the Cloudflare Worker). */
export const SITE_URL = 'https://hueartgallery.mn';
const API_VERSION = 1;

type Raw = Record<string, unknown>;
export type Bilingual = { en: string; mn: string };
type BilingualList = { en: string[]; mn: string[] };

/** What a painting shows instead of / next to its price. */
export type PriceDisplay = 'show' | 'enquire' | 'none';

// ---------- reading content/ ----------

function readFolder(dir: string): (Raw & { id: string })[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({ ...(JSON.parse(readFileSync(join(dir, f), 'utf8')) as Raw), id: f.slice(0, -5).normalize('NFC') }));
}

function readFile(file: string): Raw {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Raw) : {};
}

const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v));
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

function num(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** Same rule as the site (src/lib/data.ts asset()). */
function asset(path: unknown): string {
  const p = str(path).normalize('NFC');
  if (!p) return '';
  if (/^(https?:)?\/\//i.test(p) || p.startsWith('/')) return p;
  return p.includes('/') ? `/${p}` : `/images/${p}`;
}

/** Groups that langs() leaves alone: their fields are read directly. */
const RAW_GROUPS = new Set(['floor_plan', 'opening_hours', 'admission']);

/**
  A CMS file's English and Mongolian fields, flat. The CMS keeps optional
  fields in folded groups ("size", "details"); those are lifted to the top.
  Mongolian is saved under name + "_mn". Older files: { en: {...}, mn: {...} }.
*/
function langs(item: Raw): { en: Raw; mn: Raw } {
  if (isObject(item.en) || isObject(item.mn)) {
    const en = isObject(item.en) ? langs(item.en).en : {};
    const mn = isObject(item.mn) ? langs(item.mn).en : {};
    return { en: { ...item, ...en }, mn: { ...item, ...mn } };
  }
  const en: Raw = {};
  const mn: Raw = {};
  for (const [k, v] of Object.entries(item)) {
    if (RAW_GROUPS.has(k)) continue; // read as they are (floorPlan(), visit info)
    if (isObject(v)) {
      const inner = langs(v);
      Object.assign(en, inner.en);
      Object.assign(mn, inner.mn);
    } else if (k.endsWith('_mn')) {
      mn[k.slice(0, -3)] = v;
    } else {
      en[k] = v;
    }
  }
  return { en, mn };
}

function reader(item: Raw) {
  const { en, mn } = langs(item);
  return {
    /** a field that is the same in both languages (image, price, date) */
    get: (k: string): unknown => en[k] ?? mn[k],
    text: (k: string): Bilingual => {
      const e = str(en[k]);
      const m = str(mn[k]);
      return { en: e || m, mn: m || e };
    },
    list: (k: string): BilingualList => {
      const e = strList(en[k]);
      const m = strList(mn[k]);
      return { en: e.length ? e : m, mn: m.length ? m : e };
    },
  };
}

/** The price a painting shows, by its status and "Price display" field. */
export function priceOf(raw: Raw): { display: PriceDisplay; amount: number | null; currency: 'MNT' } {
  const r = reader(raw);
  const status = str(r.get('status')) || 'available';
  const amount = num(r.get('price'));
  if (status !== 'available') return { display: 'none', amount: null, currency: 'MNT' };
  if (str(r.get('price_display')) === 'enquire' || !amount) return { display: 'enquire', amount: null, currency: 'MNT' };
  return { display: 'show', amount, currency: 'MNT' };
}

function youtube(link: string): { id: string; url: string; vertical: boolean } | null {
  const m = link.match(
    /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/i,
  );
  return m ? { id: m[1], url: `https://www.youtube.com/watch?v=${m[1]}`, vertical: /\/shorts\//i.test(link) } : null;
}

/**
  An exhibition's floor plan (admin: "Floor plan / Давхрын зураг", editor in
  public/admin/floorplan.js), or null. x and y are 0..1 from the picture's
  top-left corner. Pins of deleted paintings are left out.
*/
function floorPlan(raw: Raw, artworkIds: Set<string>) {
  const fp = isObject(raw.floor_plan) ? raw.floor_plan : null;
  const image = asset(fp?.image);
  if (!fp || !image) return null;
  const pins = (Array.isArray(fp.pins) ? fp.pins : [])
    .filter(isObject)
    .map((p) => ({ artwork_id: str(p.painting).normalize('NFC'), x: num(p.x), y: num(p.y) }))
    .filter((p): p is { artwork_id: string; x: number; y: number } =>
      artworkIds.has(p.artwork_id) && p.x !== null && p.y !== null && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1,
    );
  return { image, pins };
}

// ---------- visit info (Site Settings) ----------

/** The gallery's time zone. Opening times are local times there. */
export const TIMEZONE = 'Asia/Ulaanbaatar';
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
type Span = { open: string; close: string };

/** "47.9012, 106.9123" (as Google Maps copies it) -> { lat, lng }, or null. */
export function mapLocation(v: unknown): { lat: number; lng: number } | null {
  const m = str(v).match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

const hhmm = (h: string, m: string | undefined): string | null => {
  const hour = Number(h);
  const min = m ? Number(m) : 0;
  return hour <= 24 && min < 60 && !(hour === 24 && min > 0) ? `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null;
};

/** "11:00-18:00", "11 - 18", "9:30–17:00" -> { open: "11:00", close: "18:00" }; anything else -> null. */
export function timeSpan(v: unknown): Span | null {
  const m = str(v).match(/^(\d{1,2})(?::(\d{2}))?\s*[-–—]\s*(\d{1,2})(?::(\d{2}))?$/);
  if (!m) return null;
  const open = hhmm(m[1], m[2]);
  const close = hhmm(m[3], m[4]);
  return open && close && open < close ? { open, close } : null;
}

/**
  Weekly hours and special days, or null when staff haven't filled in any day
  yet (the app then shows only the text hours). In `weekly` a day is
  { open, close } or null = closed.
*/
function openingHours(raw: Raw) {
  const oh = isObject(raw.opening_hours) ? raw.opening_hours : {};
  const weekly = Object.fromEntries(DAYS.map((d) => [d, timeSpan(oh[d])])) as Record<(typeof DAYS)[number], Span | null>;
  if (!DAYS.some((d) => weekly[d])) return null;
  const special_days = (Array.isArray(raw.special_days) ? raw.special_days : [])
    .filter(isObject)
    .map((d) => {
      const r = reader(d);
      const span = timeSpan(d.hours);
      return { date: str(d.date).slice(0, 10), closed: !span, open: span?.open ?? null, close: span?.close ?? null, note: r.text('note') };
    })
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { timezone: TIMEZONE, weekly, special_days };
}

/** Entry fee, or null when not set. */
function admission(raw: Raw) {
  const a = isObject(raw.admission) ? raw.admission : null;
  if (!a) return null;
  const type = str(a.type);
  const note = reader(a).text('note');
  if (type !== 'free' && type !== 'paid' && !note.en) return null;
  const free = type === 'free' ? true : type === 'paid' ? false : null;
  return { free, price: free === false ? num(a.price) : null, currency: 'MNT' as const, note };
}

// ---------- building ----------

/** File name (under /api/v1/) -> JSON text. */
export function buildAppApi(contentDir: string): Record<string, string> {
  const rawArtists = readFolder(join(contentDir, 'artists'));
  const rawArtworks = readFolder(join(contentDir, 'paintings'));
  const rawExhibitions = readFolder(join(contentDir, 'exhibitions'));

  // Items point at each other by file name (older content: by English title / name).
  const artistId = new Map<string, string>();
  rawArtists.forEach((a) => {
    artistId.set(a.id, a.id);
    const name = reader(a).text('name').en;
    if (name && !artistId.has(name)) artistId.set(name, a.id);
  });
  const artworkId = new Map<string, string>();
  rawArtworks.forEach((p) => {
    artworkId.set(p.id, p.id);
    const title = reader(p).text('title').en;
    if (title && !artworkId.has(title)) artworkId.set(title, p.id);
  });
  const exhibitionId = new Map<string, string>(rawExhibitions.map((e) => [e.id, e.id]));
  const pick = (ids: Map<string, string>, keys: string[]) =>
    Array.from(new Set(keys.map((k) => ids.get(k.normalize('NFC'))).filter((x): x is string => !!x)));

  const artworks = rawArtworks
    .map((raw) => {
      const r = reader(raw);
      const title = r.text('title');
      if (!title.en) return null;
      const image = asset(r.get('image'));
      const status = str(r.get('status'));
      return {
        id: raw.id,
        title,
        artist_id: artistId.get(str(r.get('painter')).normalize('NFC')) ?? null,
        exhibition_ids: pick(exhibitionId, strList(r.get('exhibitions'))),
        /** main photo first */
        images: Array.from(new Set([image, ...strList(r.get('photos')).map(asset)].filter(Boolean))),
        status: ['available', 'reserved', 'sold'].includes(status) ? status : 'available',
        price: priceOf(raw),
        year: num(r.get('year')),
        width_cm: num(r.get('width_cm')),
        height_cm: num(r.get('height_cm')),
        medium: r.text('medium'),
        description: r.text('description'),
        frame: r.text('frame'),
        signature: r.text('signature'),
        authenticity: r.text('authenticity'),
        url: `/paintings/${encodeURIComponent(raw.id)}`,
        qr_url: `/p/${encodeURIComponent(raw.id)}`,
      };
    })
    .filter((x) => x !== null);

  const knownArtworks = new Set(artworks.map((a) => a.id));
  const exhibitions = rawExhibitions
    .map((raw) => {
      const r = reader(raw);
      const title = r.text('title');
      if (!title.en) return null;
      const start = str(r.get('start_date')).slice(0, 10);
      const end = str(r.get('end_date')).slice(0, 10) || start;
      const linked = pick(artworkId, strList(r.get('paintings')));
      return {
        id: raw.id,
        title,
        description: r.text('description'),
        location: r.text('location'),
        /** YYYY-MM-DD; the app decides upcoming / on now / ended from these */
        start_date: start,
        end_date: end,
        cover: asset(r.get('cover')) || null,
        photos: strList(r.get('gallery_images')).map(asset),
        youtube: youtube(str(r.get('youtube'))),
        /** an .mp4 uploaded in the admin, or null */
        video: asset(r.get('video')) || null,
        artist_ids: pick(artistId, strList(r.get('painters'))),
        // Linked on the exhibition, then the paintings that name this exhibition.
        artwork_ids: Array.from(new Set([...linked, ...artworks.filter((a) => a.exhibition_ids.includes(raw.id)).map((a) => a.id)])),
        floor_plan: floorPlan(raw, knownArtworks),
        url: `/events/${encodeURIComponent(raw.id)}`,
      };
    })
    .filter((x) => x !== null)
    .sort((a, b) => b.start_date.localeCompare(a.start_date));

  const artists = rawArtists
    .map((raw) => {
      const r = reader(raw);
      const name = r.text('name');
      if (!name.en) return null;
      return {
        id: raw.id,
        name,
        /** their own photo, else one of their paintings, else null */
        photo: (asset(r.get('photo')) || asset(r.get('portrait'))) || artworks.find((a) => a.artist_id === raw.id)?.images[0] || null,
        style: r.text('style'),
        bio: r.text('bio'),
        statement: r.text('statement'),
        education: r.list('education'),
        awards: r.list('awards'),
        url: `/painters/${encodeURIComponent(raw.id)}`,
      };
    })
    .filter((x) => x !== null);

  const siteRaw = readFile(join(contentDir, 'site.json'));
  const site = reader(siteRaw);
  const index = {
    api_version: API_VERSION,
    /** changes on every rebuild: a cheap "has anything changed?" check */
    generated_at: new Date().toISOString(),
    /** the site's address: every path in these files is relative to it */
    site_url: SITE_URL,
    gallery: {
      name: site.text('name'),
      tagline: site.text('tagline'),
      address: site.text('address'),
      hours: site.text('hours'),
      hours_note: site.text('hours_note'),
      /** { lat, lng } for a map pin, or null */
      location: mapLocation(site.get('map_location')),
      /** structured hours for "Open now", or null (then use the text `hours`) */
      opening_hours: openingHours(siteRaw),
      admission: admission(siteRaw),
      email: str(site.get('email')),
      phone: str(site.get('phone')),
      instagram: str(site.get('instagram')),
      facebook: str(site.get('facebook')),
    },
    counts: { exhibitions: exhibitions.length, artists: artists.length, artworks: artworks.length },
    files: {
      exhibitions: '/api/v1/exhibitions.json',
      artists: '/api/v1/artists.json',
      artworks: '/api/v1/artworks.json',
    },
  };

  return {
    'index.json': JSON.stringify(index),
    'exhibitions.json': JSON.stringify({ exhibitions }),
    'artists.json': JSON.stringify({ artists }),
    'artworks.json': JSON.stringify({ artworks }),
  };
}
