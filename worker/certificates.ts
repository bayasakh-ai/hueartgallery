import { DurableObject } from 'cloudflare:workers';
import { UserFacingError } from './claude';
import type { Env } from './env';
import {
  CERT_LIMITS,
  FIELD_KEYS,
  normalizeNumber,
  type CertificateFields,
  type SaveRequest,
  type StaffCertificate,
  type StaffList,
  type VerifyResponse,
} from '../src/assistant/certificates-shared';

/*
  Certificates of authenticity.

  Buyers (public):
    /c/<code>                              the page the printed QR code opens (part of the site)
    POST /api/v1/certificate               { code, number } -> the certificate, if both match
    GET  /api/v1/certificate/photo/<key>   a photo; the key is only given out with the certificate

  Staff (called from worker/index.ts; the same under /api/v1/certificates for
  the admin's login instead of Cloudflare Access):
    GET  /api/assistant/certificates               the list
    POST /api/assistant/certificates               create
    POST /api/assistant/certificates/<id>          save changes
    POST /api/assistant/certificates/<id>/cancel   it no longer verifies
    POST /api/assistant/certificates/<id>/reissue  cancel it and make a copy with a new number and QR code

  The number (HUE-2026-0147) is easy to guess, so it is never enough: each QR
  code has its own random code (96 bits) and both must match. After 5 wrong
  numbers a QR code is locked for 15 minutes.

  Storage: one Durable Object with its own SQLite database, photos included.
  This repository is public, so nothing about buyers may be saved in it.
*/

const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: HEADERS });

const CODE = /^[\w-]{16}$/;
const PHOTO_PATH = '/api/v1/certificate/photo/';
const MEDIA = ['image/jpeg', 'image/webp', 'image/png'];

interface PhotoData {
  type: string;
  bytes: ArrayBuffer;
}
/** The key of a photo that is already saved, or a new photo. */
type PhotoItem = string | PhotoData;

function store(env: Env) {
  if (!env.CERTIFICATES) throw new UserFacingError('Certificates are not set up on this deployment.', 503);
  return env.CERTIFICATES.get(env.CERTIFICATES.idFromName('certificates'));
}

// ---------------------------------------------------------------- buyers

export async function certificatePublic(request: Request, env: Env, url: URL): Promise<Response> {
  if (url.pathname.startsWith(PHOTO_PATH)) {
    const key = url.pathname.slice(PHOTO_PATH.length);
    const photo = request.method === 'GET' && CODE.test(key) ? await store(env).photo(key) : null;
    if (!photo) return json({ error: 'Not found' }, 404);
    return new Response(photo.bytes, {
      headers: {
        'Content-Type': photo.type,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex',
      },
    });
  }

  if (url.pathname !== '/api/v1/certificate' || request.method !== 'POST') return json({ error: 'Not found' }, 404);
  if (env.CERTIFICATE_LIMIT) {
    const { success } = await env.CERTIFICATE_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
    if (!success) return json({ result: 'locked', minutes: 1 } satisfies VerifyResponse, 429);
  }
  const body = (await request.json().catch(() => null)) as { code?: unknown; number?: unknown } | null;
  const code = typeof body?.code === 'string' ? body.code : '';
  const number = typeof body?.number === 'string' ? normalizeNumber(body.number.slice(0, 40)) : '';
  if (!CODE.test(code)) return json({ result: 'unknown' } satisfies VerifyResponse);
  return json(await store(env).verify(code, number));
}

// ---------------------------------------------------------------- staff

/** `route` is the part after .../certificates; `body` is null for GET. */
export async function certificateStaff(env: Env, email: string, route: string, body: unknown): Promise<unknown> {
  const db = store(env);
  if (body === null) {
    if (route === '') return { certificates: await db.list() } satisfies StaffList;
    throw new UserFacingError('Not found', 404);
  }
  if (route === '') {
    const { fields, photos } = parseSave(body);
    return db.create(fields, photos, email);
  }
  const m = /^\/(\d{1,9})(?:\/(cancel|reissue))?$/.exec(route);
  if (!m) throw new UserFacingError('Not found', 404);
  const id = Number(m[1]);
  let saved: StaffCertificate | null;
  if (m[2] === 'cancel') saved = await db.cancel(id, email);
  else if (m[2] === 'reissue') saved = await db.reissue(id, email);
  else {
    const { fields, photos } = parseSave(body);
    saved = await db.update(id, fields, photos, email);
  }
  if (!saved) throw new UserFacingError('This certificate was not found or is already cancelled. / Сертификат олдсонгүй эсвэл аль хэдийн хүчингүй болсон.', 409);
  return saved;
}

function parseSave(body: unknown): { fields: CertificateFields; photos: PhotoItem[] } {
  const b = (body && typeof body === 'object' ? body : {}) as Partial<SaveRequest>;
  const raw = (b.fields ?? {}) as unknown as Record<string, unknown>;
  const fields = {} as CertificateFields;
  for (const k of FIELD_KEYS) {
    const v = raw[k];
    fields[k] = (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, CERT_LIMITS.fieldChars);
  }
  if (!fields.title && !fields.title_mn) throw new UserFacingError('Enter the artwork title. / Бүтээлийн нэрийг оруулна уу.');
  if (!fields.artist && !fields.artist_mn) throw new UserFacingError('Enter the artist. / Уран бүтээлчийн нэрийг оруулна уу.');
  if (!fields.buyer) throw new UserFacingError('Enter the buyer’s name. / Худалдан авагчийн нэрийг оруулна уу.');
  const date = new Date(`${fields.issued}T00:00:00Z`);
  if (!/^20\d\d-\d\d-\d\d$/.test(fields.issued) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== fields.issued) {
    throw new UserFacingError('Enter the date. / Огноог оруулна уу.');
  }

  const list = (Array.isArray(b.photos) ? b.photos : []) as unknown as Record<string, unknown>[];
  if (list.length < CERT_LIMITS.minPhotos || list.length > CERT_LIMITS.maxPhotos) {
    throw new UserFacingError(`Add ${CERT_LIMITS.minPhotos} to ${CERT_LIMITS.maxPhotos} photos. / ${CERT_LIMITS.minPhotos}-${CERT_LIMITS.maxPhotos} зураг оруулна уу.`);
  }
  const photos = list.map((p, i): PhotoItem => {
    if (typeof p?.url === 'string') {
      const key = p.url.startsWith(PHOTO_PATH) ? p.url.slice(PHOTO_PATH.length) : '';
      if (!CODE.test(key)) throw new UserFacingError(`Photo ${i + 1} is not valid.`);
      return key;
    }
    const type = String(p?.media_type);
    const data = typeof p?.data === 'string' ? p.data : '';
    if (!MEDIA.includes(type) || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new UserFacingError(`Photo ${i + 1} is not a JPEG, WebP or PNG image.`);
    if ((data.length * 3) / 4 > CERT_LIMITS.photoBytes + 3) throw new UserFacingError(`Photo ${i + 1} is too large.`);
    const bin = atob(data);
    const real = bin.startsWith('\xff\xd8\xff')
      ? 'image/jpeg'
      : bin.startsWith('\x89PNG')
        ? 'image/png'
        : bin.startsWith('RIFF') && bin.slice(8, 12) === 'WEBP'
          ? 'image/webp'
          : '';
    if (real !== type) throw new UserFacingError(`Photo ${i + 1} is not a valid image.`);
    const bytes = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
    return { type, bytes: bytes.buffer };
  });
  return { fields, photos };
}

// ---------------------------------------------------------------- database

/** 96 random bits as 16 letters, digits, "-" and "_". */
function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
}

type Row = {
  id: number;
  number: string;
  code: string;
  fields: string;
  cancelled: number;
  replaced_by: string;
  checks: number;
  last_check: string;
  fails: number;
  locked_until: number;
  created_by: string;
};

export class Certificates extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS certificates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        number TEXT NOT NULL UNIQUE,
        code TEXT NOT NULL UNIQUE,
        fields TEXT NOT NULL,
        cancelled INTEGER NOT NULL DEFAULT 0,
        replaced_by TEXT NOT NULL DEFAULT '',
        checks INTEGER NOT NULL DEFAULT 0,
        last_check TEXT NOT NULL DEFAULT '',
        fails INTEGER NOT NULL DEFAULT 0,
        locked_until INTEGER NOT NULL DEFAULT 0,
        created_by TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS photos (key TEXT PRIMARY KEY, certificate INTEGER NOT NULL, position INTEGER NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL);
      CREATE INDEX IF NOT EXISTS photos_certificate ON photos (certificate, position);
      CREATE TABLE IF NOT EXISTS counters (year TEXT PRIMARY KEY, last INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS history (at TEXT NOT NULL, email TEXT NOT NULL, action TEXT NOT NULL, number TEXT NOT NULL, before TEXT NOT NULL DEFAULT '');
    `);
  }

  private row(where: 'id' | 'code', value: string | number): Row | undefined {
    return this.sql.exec<Row>(`SELECT * FROM certificates WHERE ${where} = ?`, value).toArray()[0];
  }

  private photoUrls(id: number): string[] {
    return this.sql
      .exec<{ key: string }>('SELECT key FROM photos WHERE certificate = ? ORDER BY position', id)
      .toArray()
      .map((p) => PHOTO_PATH + p.key);
  }

  private staffView(r: Row): StaffCertificate {
    return {
      ...(JSON.parse(r.fields) as CertificateFields),
      id: r.id,
      number: r.number,
      code: r.code,
      cancelled: !!r.cancelled,
      replaced_by: r.replaced_by,
      checks: r.checks,
      last_check: r.last_check,
      created_by: r.created_by,
      photos: this.photoUrls(r.id),
    };
  }

  private log(email: string, action: string, number: string, before = '') {
    this.sql.exec('INSERT INTO history (at, email, action, number, before) VALUES (?, ?, ?, ?, ?)', new Date().toISOString(), email, action, number, before);
  }

  /** Next number of the year. Numbers are never used twice, also after a cancellation. */
  private nextNumber(year: string): string {
    const { last } = this.sql
      .exec<{ last: number }>('INSERT INTO counters (year, last) VALUES (?, 1) ON CONFLICT(year) DO UPDATE SET last = last + 1 RETURNING last', year)
      .one();
    return `HUE-${year}-${String(last).padStart(4, '0')}`;
  }

  private insert(fields: CertificateFields, email: string): Row {
    const number = this.nextNumber(fields.issued.slice(0, 4));
    this.sql.exec('INSERT INTO certificates (number, code, fields, created_by) VALUES (?, ?, ?, ?)', number, randomCode(), JSON.stringify(fields), email);
    return this.sql.exec<Row>('SELECT * FROM certificates WHERE number = ?', number).one();
  }

  private addPhoto(id: number, position: number, photo: PhotoData) {
    this.sql.exec('INSERT INTO photos (key, certificate, position, type, data) VALUES (?, ?, ?, ?, ?)', randomCode(), id, position, photo.type, photo.bytes);
  }

  // ---- buyers

  verify(code: string, number: string): VerifyResponse {
    const r = this.row('code', code);
    if (!r) return { result: 'unknown' };
    const now = Date.now();
    if (r.locked_until > now) return { result: 'locked', minutes: Math.ceil((r.locked_until - now) / 60_000) };

    if (r.number !== number) {
      const fails = r.fails + 1;
      if (fails >= CERT_LIMITS.tries) {
        this.sql.exec('UPDATE certificates SET fails = 0, locked_until = ? WHERE id = ?', now + CERT_LIMITS.lockMinutes * 60_000, r.id);
        return { result: 'locked', minutes: CERT_LIMITS.lockMinutes };
      }
      this.sql.exec('UPDATE certificates SET fails = ? WHERE id = ?', fails, r.id);
      return { result: 'wrong', left: CERT_LIMITS.tries - fails };
    }

    this.sql.exec('UPDATE certificates SET fails = 0, checks = checks + 1, last_check = ? WHERE id = ?', new Date(now).toISOString(), r.id);
    if (r.cancelled) return { result: 'cancelled', number: r.number };
    return {
      result: 'valid',
      certificate: { ...(JSON.parse(r.fields) as CertificateFields), number: r.number, photos: this.photoUrls(r.id) },
    };
  }

  photo(key: string): PhotoData | null {
    const p = this.sql.exec<{ type: string; data: ArrayBuffer }>('SELECT type, data FROM photos WHERE key = ?', key).toArray()[0];
    return p ? { type: p.type, bytes: p.data } : null;
  }

  // ---- staff

  list(): StaffCertificate[] {
    return this.sql
      .exec<Row>('SELECT * FROM certificates ORDER BY id DESC')
      .toArray()
      .map((r) => this.staffView(r));
  }

  create(fields: CertificateFields, photos: PhotoItem[], email: string): StaffCertificate {
    return this.ctx.storage.transactionSync(() => {
      const r = this.insert(fields, email);
      photos.forEach((p, i) => typeof p !== 'string' && this.addPhoto(r.id, i, p));
      this.log(email, 'create', r.number);
      return this.staffView(r);
    });
  }

  /** The number and QR code stay the same: they are already printed. */
  update(id: number, fields: CertificateFields, photos: PhotoItem[], email: string): StaffCertificate | null {
    return this.ctx.storage.transactionSync(() => {
      const r = this.row('id', id);
      if (!r || r.cancelled) return null;
      this.sql.exec('UPDATE certificates SET fields = ? WHERE id = ?', JSON.stringify(fields), id);
      const keep = new Set(photos.filter((p): p is string => typeof p === 'string'));
      for (const { key } of this.sql.exec<{ key: string }>('SELECT key FROM photos WHERE certificate = ?', id).toArray()) {
        if (!keep.has(key)) this.sql.exec('DELETE FROM photos WHERE key = ?', key);
      }
      photos.forEach((p, i) => {
        if (typeof p === 'string') this.sql.exec('UPDATE photos SET position = ? WHERE key = ? AND certificate = ?', i, p, id);
        else this.addPhoto(id, i, p);
      });
      this.log(email, 'edit', r.number, r.fields);
      return this.staffView(this.row('id', id)!);
    });
  }

  cancel(id: number, email: string): StaffCertificate | null {
    const r = this.row('id', id);
    if (!r || r.cancelled) return null;
    this.sql.exec('UPDATE certificates SET cancelled = 1 WHERE id = ?', id);
    this.log(email, 'cancel', r.number);
    return this.staffView(this.row('id', id)!);
  }

  reissue(id: number, email: string): StaffCertificate | null {
    return this.ctx.storage.transactionSync(() => {
      const old = this.row('id', id);
      if (!old || old.cancelled) return null;
      const r = this.insert(JSON.parse(old.fields) as CertificateFields, email);
      for (const { key } of this.sql.exec<{ key: string }>('SELECT key FROM photos WHERE certificate = ?', id).toArray()) {
        this.sql.exec('INSERT INTO photos (key, certificate, position, type, data) SELECT ?, ?, position, type, data FROM photos WHERE key = ?', randomCode(), r.id, key);
      }
      this.sql.exec('UPDATE certificates SET cancelled = 1, replaced_by = ? WHERE id = ?', r.number, id);
      this.log(email, 'reissue', old.number, r.number);
      return this.staffView(r);
    });
  }
}
