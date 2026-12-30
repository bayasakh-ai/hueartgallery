/*
  Hue Assistant (see SETUP.md). The Worker runs only for /assistant* and
  /api/assistant/* (wrangler.jsonc "run_worker_first"); the public site and
  /admin are served straight from the built files as before.

    GET  /assistant/...            the page (after the Access check)
    GET  /api/assistant/me          who is signed in
    GET  /api/assistant/items       paintings / artists / exhibitions, for "Edit"
    GET  /api/assistant/diagnose    checks the connection to the Claude API (troubleshooting)
    POST /api/assistant/prepare     photos + notes -> Claude -> fields or questions
    POST /api/assistant/submit      reviewed fields + photos -> branch + pull request

  It also runs for POST /api/v1/enquiry (worker/enquiry.ts): price enquiries
  and contact messages from the website and the app, emailed to the gallery;
  and for POST /api/v1/visit (worker/stats.ts): the site's visit counter,
  whose numbers GET /api/assistant/stats returns (Cloudflare Access), and
  GET /api/v1/stats for the admin panel (its DecapBridge login, see
  worker/admin-auth.ts); and for certificates (worker/certificates.ts):
  /api/v1/certificate* for buyers; for staff /api/v1/certificates* (admin
  login) and /api/assistant/certificates* (Cloudflare Access).
*/
import { AccessError, isLocal, staffEmail } from './access';
import { askClaude, checkResult, UserFacingError, type ArtistRef, type ExhibitionRef, type PrepareContext } from './claude';
import { GitHub, type NewFile } from './github';
import { mockClaude, MockGitHub } from './mocks';
import { diagnose } from './diagnose';
import { enquiry } from './enquiry';
import { recordVisit } from './stats';
import { adminEmail, certificateAdmin } from './admin-auth';
import { certificatePublic, certificateStaff } from './certificates';
import { CERT_LIMITS } from '../src/assistant/certificates-shared';

export { Stats } from './stats';
export { Certificates } from './certificates';
import type { Env } from './env';
import {
  FIELDS,
  FOLDER,
  LIMITS,
  PHOTO_FIELDS,
  fieldIds,
  pathOf,
  slugify,
  type Answer,
  type FieldDef,
  type Fields,
  type FieldValue,
  type ItemSummary,
  type Kind,
  type PrepareRequest,
  type SubmitRequest,
  type SubmitResponse,
} from '../src/assistant/shared';

const KINDS: Kind[] = ['painting', 'artist', 'event'];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/api/v1/enquiry') return await enquiry(request, env);
      if (url.pathname === '/api/v1/visit') return await recordVisit(request, env);
      if (url.pathname === '/api/v1/stats') return await adminStats(request, env);
      if (/^\/api\/v1\/certificates(\/|$)/.test(url.pathname)) return await adminCertificates(request, env, url);
      if (url.pathname === '/api/v1/certificate' || url.pathname.startsWith('/api/v1/certificate/')) return await certificatePublic(request, env, url);
      if (url.pathname === '/assistant') return Response.redirect(`${url.origin}/assistant/`, 308);
      if (url.pathname.startsWith('/assistant/')) return await page(request, env);
      if (url.pathname.startsWith('/api/assistant/')) return await api(request, env, url);
      return env.ASSETS.fetch(request);
    } catch (err) {
      if (err instanceof AccessError) {
        return url.pathname.startsWith('/api/')
          ? json({ error: err.message }, 403)
          : new Response(`403 – ${err.message}`, { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      if (err instanceof UserFacingError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: 'Something went wrong on the server. Nothing was published; try again.' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

/** GET /api/v1/stats: the visit statistics for the admin panel (DecapBridge login). */
async function adminStats(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Not found' }, 404);
  await adminEmail(request, env);
  if (!env.STATS) throw new UserFacingError('The visit counter is not set up on this deployment.', 503);
  return json(await env.STATS.get(env.STATS.idFromName('stats')).summary());
}

/** /api/v1/certificates*: certificates for the admin panel (DecapBridge login, and on the staff list). */
async function adminCertificates(request: Request, env: Env, url: URL): Promise<Response> {
  const email = await certificateAdmin(request, env);
  const route = url.pathname.slice('/api/v1/certificates'.length);
  if (request.method === 'GET') return json(await certificateStaff(env, email, route, null));
  if (request.method !== 'POST') return json({ error: 'Not found' }, 404);
  return json(await certificateStaff(env, email, route, (await jsonBody(request, url, CERT_LIMITS.requestBytes)) ?? {}));
}

/** The JSON a page of this site posted. */
async function jsonBody(request: Request, url: URL, maxBytes: number) {
  // Only this site may post here (blocks forms on other sites riding on the Access cookie).
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) throw new UserFacingError('Wrong origin.', 403);
  if (!(request.headers.get('Content-Type') ?? '').startsWith('application/json')) throw new UserFacingError('Expected JSON.', 415);
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > maxBytes) throw new UserFacingError('Too much data: use fewer or smaller photos.', 413);
  const raw = await request.text();
  if (raw.length > maxBytes) throw new UserFacingError('Too much data: use fewer or smaller photos.', 413);
  return JSON.parse(raw);
}

async function page(request: Request, env: Env): Promise<Response> {
  await staffEmail(request, env);
  const res = await env.ASSETS.fetch(request);
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', 'no-cache');
  out.headers.set('X-Robots-Tag', 'noindex');
  return out;
}

async function api(request: Request, env: Env, url: URL): Promise<Response> {
  const email = await staffEmail(request, env);
  const route = url.pathname.slice('/api/assistant/'.length);

  if (request.method === 'GET' && route === 'me') return json({ email });
  if (request.method === 'GET' && route === 'stats') {
    if (!env.STATS) throw new UserFacingError('The visit counter is not set up on this deployment.', 503);
    return json(await env.STATS.get(env.STATS.idFromName('stats')).summary());
  }
  const certificates = /^certificates(\/.*)?$/.exec(route);
  if (request.method === 'GET' && certificates) return json(await certificateStaff(env, email, certificates[1] ?? '', null));
  if (request.method === 'GET' && route === 'items') {
    const kind = url.searchParams.get('kind') as Kind;
    if (!KINDS.includes(kind)) throw new UserFacingError('Unknown kind.');
    return json({ items: await itemList(env, request, kind) });
  }
  if (request.method === 'GET' && route === 'diagnose') {
    const { success } = await env.PREPARE_LIMIT.limit({ key: email });
    if (!success) throw new UserFacingError('Too many requests: wait a minute and try again.', 429);
    return diagnose(env);
  }
  if (request.method === 'GET' && route === 'dev/last' && isLocal(url) && env.DEV_MOCK) {
    return json(MockGitHub.last);
  }

  if (request.method !== 'POST') return json({ error: 'Not found' }, 404);
  const body = await jsonBody(request, url, certificates ? CERT_LIMITS.requestBytes : LIMITS.requestBytes);

  if (certificates) return json(await certificateStaff(env, email, certificates[1] ?? '', body ?? {}));
  if (route === 'prepare') {
    const { success } = await env.PREPARE_LIMIT.limit({ key: email });
    if (!success) throw new UserFacingError('Too many requests: wait a minute and try again.', 429);
    return json(await prepare(env, request, parsePrepare(body)));
  }
  if (route === 'submit') {
    const { success } = await env.SUBMIT_LIMIT.limit({ key: email });
    if (!success) throw new UserFacingError('Too many submissions: wait a minute and try again.', 429);
    return json(await submit(env, request, email, parseSubmit(body)));
  }
  return json({ error: 'Not found' }, 404);
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

const mocked = (env: Env, request: Request) => !!env.DEV_MOCK && isLocal(new URL(request.url));

// ---------------------------------------------------------------- site data

type RawItem = Record<string, unknown> & { id: string };

async function siteData(env: Env, request: Request, kind: Kind): Promise<RawItem[]> {
  const file = { painting: 'paintings', artist: 'painters', event: 'events' }[kind];
  const res = await env.ASSETS.fetch(new Request(new URL(`/data/${file}.json`, request.url)));
  if (!res.ok) return [];
  const data = (await res.json()) as Record<string, RawItem[]>;
  return data[file] ?? [];
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

async function itemList(env: Env, request: Request, kind: Kind): Promise<ItemSummary[]> {
  const main = PHOTO_FIELDS[kind].main;
  return (await siteData(env, request, kind))
    .map((item) => ({
      id: item.id,
      title: str(item.title) || str(item.name),
      title_mn: str(item.title_mn) || str(item.name_mn),
      image: str(item[main]),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

async function exhibitionList(env: Env, request: Request): Promise<ExhibitionRef[]> {
  return (await siteData(env, request, 'event')).map((x) => ({
    id: x.id,
    title: str(x.title),
    title_mn: str(x.title_mn),
    start_date: str(x.start_date).slice(0, 10),
  }));
}

async function artistList(env: Env, request: Request): Promise<ArtistRef[]> {
  return (await siteData(env, request, 'artist')).map((a) => ({ id: a.id, name: str(a.name), name_mn: str(a.name_mn) }));
}

function getPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);
}

function setPath(obj: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split('.');
  let o = obj;
  for (const k of keys.slice(0, -1)) {
    if (!o[k] || typeof o[k] !== 'object' || Array.isArray(o[k])) o[k] = {};
    o = o[k] as Record<string, unknown>;
  }
  const last = keys[keys.length - 1];
  if (value === undefined) delete o[last];
  else o[last] = value;
}

/** A content file's values as field ids. */
function fieldsOf(kind: Kind, file: Record<string, unknown>): Fields {
  const out: Fields = {};
  for (const id of fieldIds(kind)) {
    const v = getPath(file, pathOf(kind, id)!);
    out[id] = Array.isArray(v) ? v.map(String) : typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? v : null;
  }
  return out;
}

async function currentFile(env: Env, request: Request, kind: Kind, id: string): Promise<Record<string, unknown>> {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new UserFacingError('Unknown item.');
  let file: Record<string, unknown> | null;
  if (mocked(env, request)) {
    const found = (await siteData(env, request, kind)).find((i) => i.id === id);
    if (found) {
      const { id: _id, ...rest } = found; // eslint-disable-line @typescript-eslint/no-unused-vars
      file = rest;
    } else {
      file = null;
    }
  } else {
    file = await new GitHub(env).readJson(`content/${FOLDER[kind]}/${id}.json`);
  }
  if (!file) throw new UserFacingError('That item was not found on the website.', 404);
  return file;
}

// ---------------------------------------------------------------- input checks

function parseKindMode(body: Record<string, unknown>) {
  const kind = body.kind as Kind;
  if (!KINDS.includes(kind)) throw new UserFacingError('Unknown kind.');
  const mode = body.mode === 'edit' ? 'edit' : 'new';
  const existingId = mode === 'edit' ? str(body.existingId) : undefined;
  if (mode === 'edit' && !existingId) throw new UserFacingError('Choose the item to edit.');
  return { kind, mode, existingId } as const;
}

function parseNotes(body: Record<string, unknown>): { notes: string; answers: Answer[] } {
  const notes = str(body.notes);
  if (notes.length > LIMITS.notesChars) throw new UserFacingError(`Notes are too long (max ${LIMITS.notesChars} characters).`);
  const answers = (Array.isArray(body.answers) ? body.answers : []).slice(0, LIMITS.answers).map((a: Record<string, unknown>) => ({
    id: str(a?.id).slice(0, 60),
    question: str(a?.question).slice(0, 500),
    answer: str(a?.answer).slice(0, 1000),
  }));
  return { notes, answers };
}

const MEDIA = new Set(['image/jpeg', 'image/webp', 'image/png']);

function parsePhotos(list: unknown, withRole: boolean) {
  const photos = Array.isArray(list) ? list : [];
  if (photos.length > LIMITS.photos) throw new UserFacingError(`At most ${LIMITS.photos} photos.`);
  return photos.map((p: Record<string, unknown>, i: number) => {
    const media_type = str(p?.media_type);
    const data = str(p?.data);
    if (!MEDIA.has(media_type) || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new UserFacingError(`Photo ${i + 1} is not a JPEG, WebP or PNG image.`);
    if ((data.length * 3) / 4 > LIMITS.photoBytes) throw new UserFacingError(`Photo ${i + 1} is too large.`);
    // The bytes must really be the image type they claim to be.
    const head = atob(data.slice(0, 24));
    const ok =
      (media_type === 'image/jpeg' && head.startsWith('\xff\xd8\xff')) ||
      (media_type === 'image/png' && head.startsWith('\x89PNG')) ||
      (media_type === 'image/webp' && head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP');
    if (!ok) throw new UserFacingError(`Photo ${i + 1} is not a valid image.`);
    const role = withRole ? (['main', 'extra', 'ignore'].includes(str(p?.role)) ? str(p.role) : 'extra') : undefined;
    return { media_type, data, ...(withRole ? { role } : {}) };
  });
}

function parsePrepare(body: Record<string, unknown>): PrepareRequest {
  const km = parseKindMode(body);
  const { notes, answers } = parseNotes(body);
  const photos = parsePhotos(body.photos, false);
  if (!notes && !photos.length) throw new UserFacingError('Add photos or notes first.');
  return { ...km, notes, answers, photos } as PrepareRequest;
}

function cleanField(d: FieldDef, v: unknown): FieldValue {
  if (v == null || v === '') return null;
  switch (d.type) {
    case 'int': {
      const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
      if (!Number.isFinite(n) || n < 0 || n > 1e12) throw new UserFacingError(`${d.label.en}: not a valid number.`);
      return Math.round(n);
    }
    case 'date': {
      const s = str(v);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new UserFacingError(`${d.label.en}: use year-month-day, e.g. 2026-05-01.`);
      return s;
    }
    case 'status':
      if (!['available', 'reserved', 'sold'].includes(str(v))) throw new UserFacingError('Unknown status.');
      return str(v);
    case 'artists':
    case 'exhibitions':
    case 'list':
      return (Array.isArray(v) ? v : String(v).split('\n')).map((x) => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 50);
    default:
      return str(v).slice(0, d.type === 'text' ? 6000 : 300) || null;
  }
}

function parseSubmit(body: Record<string, unknown>): SubmitRequest {
  const km = parseKindMode(body);
  const { notes, answers } = parseNotes(body);
  const raw = (body.fields ?? {}) as Record<string, unknown>;
  const fields: Fields = {};
  for (const d of FIELDS[km.kind]) {
    fields[d.id] = cleanField(d, raw[d.id]);
    if (d.mn) fields[d.mn] = cleanField(d, raw[d.mn]);
  }
  const na = body.newArtist as Record<string, unknown> | null;
  const newArtist = na && str(na.name) ? { name: str(na.name).slice(0, 120), name_mn: str(na.name_mn).slice(0, 120) } : null;
  return { ...km, notes, answers, fields, newArtist, photos: parsePhotos(body.photos, true) } as SubmitRequest;
}

// ---------------------------------------------------------------- prepare

async function prepare(env: Env, request: Request, req: PrepareRequest) {
  const ctx: PrepareContext = {
    artists: await artistList(env, request),
    exhibitions: req.kind === 'painting' ? await exhibitionList(env, request) : [],
    current: req.mode === 'edit' ? fieldsOf(req.kind, await currentFile(env, request, req.kind, req.existingId!)) : null,
  };
  const result = mocked(env, request) ? mockClaude(req, ctx) : await askClaude(env, req, ctx);
  return { ...checkResult(req, ctx, result), current: ctx.current };
}

// ---------------------------------------------------------------- submit

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' };

async function submit(env: Env, request: Request, email: string, req: SubmitRequest): Promise<SubmitResponse> {
  const gh = mocked(env, request) ? new MockGitHub(env, request) : new GitHub(env);
  const kind = req.kind;
  const folder = FOLDER[kind];
  const title = str(req.fields[kind === 'artist' ? 'name' : 'title']) || str(req.fields[kind === 'artist' ? 'name_mn' : 'title_mn']);
  if (!title) throw new UserFacingError(kind === 'artist' ? 'The name is empty.' : 'The title is empty.');

  // Which file: the edited one, or a new, unused name.
  let id: string;
  let file: Record<string, unknown>;
  if (req.mode === 'edit') {
    id = req.existingId!;
    file = await currentFile(env, request, kind, id);
  } else {
    const taken = await gh.listNames(`content/${folder}`);
    const base = slugify(title);
    id = base;
    for (let i = 2; taken.has(`${id}.json`); i++) id = `${base}-${i}`;
    file = {};
  }

  // Artist(s) must exist on the site (or be the new artist in this same PR).
  const artists = new Set((await artistList(env, request)).map((a) => a.id));
  const files: NewFile[] = [];
  let newArtistId: string | null = null;
  if (kind === 'painting' && req.newArtist) {
    const taken = await gh.listNames('content/artists');
    const base = slugify(req.newArtist.name);
    newArtistId = base;
    for (let i = 2; taken.has(`${newArtistId}.json`); i++) newArtistId = `${base}-${i}`;
    req.fields.painter = newArtistId;
    const artistFile: Record<string, unknown> = { name: req.newArtist.name };
    if (req.newArtist.name_mn) artistFile.name_mn = req.newArtist.name_mn;
    files.push({ path: `content/artists/${newArtistId}.json`, content: JSON.stringify(artistFile, null, 2) + '\n', encoding: 'utf-8' });
  }
  if (kind === 'painting' && req.fields.painter && !artists.has(String(req.fields.painter)) && req.fields.painter !== newArtistId) {
    throw new UserFacingError('Choose an artist from the list.');
  }
  if (kind === 'event') req.fields.painters = ((req.fields.painters as string[]) ?? []).filter((a) => artists.has(a));
  if (kind === 'painting') {
    const shows = new Set((await exhibitionList(env, request)).map((x) => x.id));
    req.fields.exhibitions = ((req.fields.exhibitions as string[]) ?? []).filter((x) => shows.has(x));
  }

  // Fields -> content file (empty fields are left out).
  for (const fid of fieldIds(kind)) {
    const v = req.fields[fid];
    const empty = v == null || v === '' || (Array.isArray(v) && !v.length);
    setPath(file, pathOf(kind, fid)!, empty ? undefined : v);
  }
  for (const group of ['size', 'details']) {
    const g = file[group];
    if (g && typeof g === 'object' && !Object.keys(g).length) delete file[group];
  }

  // Photos -> public/images/<id>-1.webp ...
  const used = await gh.listNames('public/images');
  let n = 1;
  const nextName = (ext: string) => {
    while (used.has(`${id}-${n}.${ext}`)) n++;
    const name = `${id}-${n}.${ext}`;
    used.add(name);
    return name;
  };
  const { main, extra } = PHOTO_FIELDS[kind];
  const extras: string[] = [];
  const photoLines: string[] = [];
  for (const p of req.photos) {
    if (p.role === 'ignore') continue;
    const name = nextName(EXT[p.media_type]);
    files.push({ path: `public/images/${name}`, content: p.data, encoding: 'base64' });
    const url = `/images/${name}`;
    photoLines.push(`- \`${url}\` (${p.role === 'main' ? 'main photo' : 'extra photo'})`);
    if (p.role === 'main' || !extra) file[main] = url;
    else extras.push(url);
  }
  if (extra && extras.length) file[extra] = [...((file[extra] as string[]) ?? []), ...extras];
  if (kind === 'painting' && !file.image) throw new UserFacingError('A painting needs a main photo.');

  const path = `content/${folder}/${id}.json`;
  files.push({ path, content: JSON.stringify(file, null, 2) + '\n', encoding: 'utf-8' });

  const noun = { painting: 'painting', artist: 'artist', event: 'event' }[kind];
  const prTitle = `${req.mode === 'edit' ? 'Edit' : 'New'} ${noun}: ${title} (by ${email})`;
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const branch = `assistant/${noun}-${id}-${stamp}`.slice(0, 120);
  const pr = await gh.openPullRequest({
    branch,
    files,
    title: prTitle,
    commitMessage: `${prTitle.replace(/ \(by .*\)$/, '')}\n\nSent with Hue Assistant by ${email}.`,
    body: prBody(req, email, files, photoLines, newArtistId),
  });
  const template = env.PREVIEW_URL_TEMPLATE ?? '';
  const previewUrl = template ? template.replace('{pr}', String(pr.number)).replace('{branch}', branch.replace(/[^a-z0-9]+/g, '-')) : null;
  return { prUrl: pr.url, prNumber: pr.number, previewUrl };
}

function prBody(req: SubmitRequest, email: string, files: NewFile[], photoLines: string[], newArtistId: string | null): string {
  const lines = [
    `Sent with **Hue Assistant** by **${email}**. Claude (model in the Worker settings) drafted the fields from the photos and notes below; the staff member reviewed them before sending.`,
    '',
    '**Before merging:** check the facts (artist, price, size, year, dates) against the notes, and the English and Mongolian texts.',
    '',
    '### Staff notes',
    '',
    req.notes ? req.notes.split('\n').map((l) => `> ${l}`).join('\n') : '_(none)_',
  ];
  if (req.answers.length) {
    lines.push('', '### Questions and answers', '', ...req.answers.map((a) => `- **${a.question}** ${a.answer}`));
  }
  if (newArtistId) lines.push('', `### New artist`, '', `Also adds a new artist: \`content/artists/${newArtistId}.json\` (name only; fill in the rest in the admin).`);
  lines.push('', '### Files', '', ...files.map((f) => `- \`${f.path}\``));
  if (photoLines.length) lines.push('', '### Photos', '', ...photoLines);
  return lines.join('\n');
}
