/*
  Price enquiries and contact messages (POST /api/v1/enquiry, see API.md).

  The website's contact form (About page, also opened by "Inquire about this
  work" on a painting) and the mobile app post here. The Worker emails the
  message to the gallery inbox (GALLERY_INBOX, a Cloudflare secret holding an
  Email Routing *destination address*) through the EMAIL binding, from
  noreply@hueartgallery.mn, with Reply-To set to the visitor so staff can
  simply press Reply.

  Spam: a hidden "website" field that people leave empty (bots fill it in),
  and at most ENQUIRY_LIMIT messages a minute from one IP address.
*/
import { EmailMessage } from 'cloudflare:email';
import { isLocal } from './access';
import type { Env } from './env';

const FROM = 'noreply@hueartgallery.mn';
const FROM_NAME = 'Hue Art Gallery website';
const SITE_URL = 'https://hueartgallery.mn';

const MAX = { name: 100, email: 200, phone: 40, message: 5000 };
const EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

export interface EnquiryRequest {
  name: string;
  email: string;
  phone?: string;
  message: string;
  /** Artwork id (artworks.json `id`), for a price enquiry. */
  artwork_id?: string;
  /** Language the visitor used: "en" or "mn". */
  lang?: string;
  /** "web" or "app". */
  source?: string;
  /** Honeypot: must be empty. */
  website?: string;
}

type ErrorCode = 'invalid' | 'rate_limited' | 'unavailable' | 'send_failed';

function reply(status: number, body: object): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
const fail = (status: number, error: ErrorCode, message: string) => reply(status, { ok: false, error, message });

export async function enquiry(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return fail(405, 'invalid', 'Use POST.');

  let raw: unknown;
  try {
    const type = request.headers.get('Content-Type') ?? '';
    raw = type.includes('application/json')
      ? await request.json()
      : Object.fromEntries((await request.formData()) as unknown as Iterable<[string, string]>);
  } catch {
    return fail(400, 'invalid', 'The request body is not valid JSON or form data.');
  }
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const s = (k: string, max: number) => (typeof body[k] === 'string' ? (body[k] as string).trim().slice(0, max) : '');

  const req: EnquiryRequest = {
    name: s('name', MAX.name).replace(/[\r\n]+/g, ' '),
    email: s('email', MAX.email),
    phone: s('phone', MAX.phone).replace(/[\r\n]+/g, ' '),
    message: s('message', MAX.message),
    artwork_id: s('artwork_id', 200),
    lang: s('lang', 5) === 'mn' ? 'mn' : 'en',
    source: s('source', 10) === 'app' ? 'app' : 'web',
    website: s('website', 200),
  };

  // A bot filled in the hidden field: pretend it worked, send nothing.
  if (req.website) return reply(200, { ok: true });

  if (!req.name || !req.email || !req.message) return fail(400, 'invalid', 'Name, email and message are required.');
  if (!EMAIL_RE.test(req.email)) return fail(400, 'invalid', 'The email address does not look right.');

  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (env.ENQUIRY_LIMIT) {
    const { success } = await env.ENQUIRY_LIMIT.limit({ key: ip });
    if (!success) return fail(429, 'rate_limited', 'Too many messages. Please wait a minute and try again.');
  }

  const artwork = req.artwork_id ? await findArtwork(request, env, req.artwork_id) : null;
  const subject = artwork
    ? `Price enquiry / Үнийн лавлагаа: ${artwork.title}`
    : `Website message / Вэб сайтын захидал: ${req.name}`;
  const text = mailText(req, artwork);

  const local = isLocal(new URL(request.url));
  if (local && env.DEV_MOCK) {
    console.log(`[enquiry mock] To: ${env.GALLERY_INBOX || '(GALLERY_INBOX not set)'}\nReply-To: ${req.email}\nSubject: ${subject}\n\n${text}`);
    return reply(200, { ok: true });
  }
  if (!env.EMAIL || !env.GALLERY_INBOX) {
    console.error('Enquiry not sent: the EMAIL binding or the GALLERY_INBOX secret is missing (SETUP.md, "Enquiry emails").');
    return fail(503, 'unavailable', 'Messages cannot be sent right now. Please email the gallery instead.');
  }

  try {
    const mime = buildMime({ to: env.GALLERY_INBOX, replyTo: { name: req.name, email: req.email }, subject, text });
    await env.EMAIL.send(new EmailMessage(FROM, env.GALLERY_INBOX, mime));
  } catch (err) {
    console.error('Enquiry email failed:', err);
    return fail(502, 'send_failed', 'The message could not be sent. Please try again or email the gallery.');
  }
  return reply(200, { ok: true });
}

interface ArtworkInfo {
  id: string;
  title: string;
  title_mn: string;
  status: string;
  price: string;
}

/** Looks the artwork up in the built app API, so the email shows its real title and price. */
async function findArtwork(request: Request, env: Env, id: string): Promise<ArtworkInfo | null> {
  try {
    const res = await env.ASSETS.fetch(new Request(new URL('/api/v1/artworks.json', request.url)));
    if (!res.ok) return null;
    const data = (await res.json()) as { artworks?: Array<Record<string, unknown>> };
    const a = data.artworks?.find((x) => x.id === id);
    if (!a) return null;
    const title = (a.title ?? {}) as { en?: string; mn?: string };
    const price = (a.price ?? {}) as { display?: string; amount?: number | null };
    return {
      id,
      title: title.en || title.mn || id,
      title_mn: title.mn || '',
      status: String(a.status ?? ''),
      price:
        price.display === 'show' && price.amount
          ? `${price.amount.toLocaleString('en-US')} ₮ (shown on the site)`
          : price.display === 'enquire'
            ? 'Enquire for price (not shown on the site)'
            : 'not for sale',
    };
  } catch {
    return null;
  }
}

function mailText(req: EnquiryRequest, artwork: ArtworkInfo | null): string {
  const lines = [
    artwork ? 'A visitor asked about a painting.' : 'A visitor sent a message from the website.',
    '',
    `Name:    ${req.name}`,
    `Email:   ${req.email}`,
  ];
  if (req.phone) lines.push(`Phone:   ${req.phone}`);
  if (artwork) {
    lines.push(
      `Artwork: ${artwork.title}${artwork.title_mn && artwork.title_mn !== artwork.title ? ` / ${artwork.title_mn}` : ''}`,
      `Status:  ${artwork.status}`,
      `Price:   ${artwork.price}`,
      `Page:    ${SITE_URL}/paintings/${encodeURIComponent(artwork.id)}`,
    );
  }
  lines.push(
    `From:    ${req.source === 'app' ? 'mobile app' : 'website'}, ${req.lang === 'mn' ? 'Mongolian' : 'English'}`,
    '',
    '--- Message ---',
    req.message,
    '',
    '---',
    'Press Reply to answer the visitor directly.',
    'Хариу бичихдээ Reply дарвал зочин руу шууд очно.',
  );
  return lines.join('\n');
}

// --- Raw email -------------------------------------------------------------

function b64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** A header value with non-ASCII text, encoded per RFC 2047. */
function encodeWord(text: string): string {
  return /^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${b64(text)}?=`;
}

function address(name: string, email: string): string {
  const safe = name.replace(/["\\\r\n]/g, '');
  return /^[\x20-\x7e]*$/.test(safe) ? `"${safe}" <${email}>` : `${encodeWord(safe)} <${email}>`;
}

export function buildMime(m: { to: string; replyTo: { name: string; email: string }; subject: string; text: string }): string {
  const body = b64(m.text.replace(/\r?\n/g, '\r\n')).replace(/.{1,76}/g, '$&\r\n');
  return [
    `From: ${address(FROM_NAME, FROM)}`,
    `To: ${m.to}`,
    `Reply-To: ${address(m.replyTo.name, m.replyTo.email)}`,
    `Subject: ${encodeWord(m.subject.replace(/[\r\n]+/g, ' '))}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@hueartgallery.mn>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}
