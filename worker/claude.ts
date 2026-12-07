import Anthropic from '@anthropic-ai/sdk';
import type { Env } from './env';
import {
  FIELDS,
  fieldIds,
  slugify,
  type Answer,
  type FieldDef,
  type Fields,
  type FieldValue,
  type Kind,
  type NewArtist,
  type PhotoRole,
  type PrepareRequest,
  type PrepareResponse,
  type Question,
} from '../src/assistant/shared';

export interface ArtistRef {
  id: string;
  name: string;
  name_mn: string;
}

export interface ExhibitionRef {
  id: string;
  title: string;
  title_mn: string;
  start_date: string;
}

export interface PrepareContext {
  artists: ArtistRef[];
  exhibitions: ExhibitionRef[];
  /** Current values of the item being edited (field ids), or null for a new item. */
  current: Fields | null;
}

/** What Claude returns (the JSON schema below). */
export interface ClaudeResult {
  status: 'ready' | 'needs_info';
  questions: Question[];
  fields: Fields;
  evidence: { field: string; quote: string }[];
  artist: { decision: 'existing' | 'new' | 'unclear' | 'not_mentioned'; slug: string | null; name_in_notes: string | null };
  photo_roles: PhotoRole[];
}

export class UserFacingError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------- schema

/*
  No nullable ("anyOf null") fields: the API allows at most 16 of those in
  one schema, and a painting has more. "Not given" is "" for text, 0 for
  numbers and [] for lists instead; cleanValue() turns those back into null.
*/
function fieldSchema(d: FieldDef): object {
  switch (d.type) {
    case 'int':
      return { type: 'integer', description: '0 when not given' };
    case 'date':
      return { type: 'string', description: 'YYYY-MM-DD, or "" when not given' };
    case 'status':
      return { type: 'string', enum: ['available', 'reserved', 'sold'] };
    case 'artists':
    case 'exhibitions':
    case 'list':
      return { type: 'array', items: { type: 'string' } };
    default:
      return { type: 'string', description: '"" when not given' };
  }
}

/** Facts that need a quote from the notes. (A Mongolian name is a fact of its own.) */
export function factIds(kind: Kind): string[] {
  const ids = FIELDS[kind].filter((d) => d.fact).map((d) => d.id);
  return kind === 'artist' ? [...ids, 'name_mn'] : ids;
}

export function outputSchema(kind: Kind): Record<string, unknown> {
  const properties: Record<string, object> = {};
  for (const d of FIELDS[kind]) {
    properties[d.id] = fieldSchema(d);
    if (d.mn) properties[d.mn] = fieldSchema(d);
  }
  return {
    type: 'object',
    additionalProperties: false,
    required: ['status', 'questions', 'fields', 'evidence', 'artist', 'photo_roles'],
    properties: {
      status: { type: 'string', enum: ['ready', 'needs_info'] },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'question_en', 'question_mn', 'options'],
          properties: {
            id: { type: 'string' },
            question_en: { type: 'string' },
            question_mn: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
          },
        },
      },
      fields: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties },
      evidence: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['field', 'quote'],
          properties: { field: { type: 'string', enum: factIds(kind) }, quote: { type: 'string' } },
        },
      },
      artist: {
        type: 'object',
        additionalProperties: false,
        required: ['decision', 'slug', 'name_in_notes'],
        properties: {
          decision: { type: 'string', enum: ['existing', 'new', 'unclear', 'not_mentioned'] },
          slug: { type: 'string', description: 'artist id for "existing", otherwise ""' },
          name_in_notes: { type: 'string', description: 'the name as written in the notes, or ""' },
        },
      },
      photo_roles: { type: 'array', items: { type: 'string', enum: ['main', 'extra', 'ignore'] } },
    },
  };
}

// ---------------------------------------------------------------- prompt

const SYSTEM = `You help the staff of Hue Art Gallery (Ulaanbaatar, Mongolia) add items to the gallery's bilingual website. A staff member sends photos and short notes, in Mongolian or English, about a painting, an artist or an exhibition. You turn them into the website's fields, in English and Mongolian. A person reviews everything before it is published.

Facts come only from the staff member's notes and answers. Facts are: artist, price, year, height and width, medium, frame, signature, authenticity, sale status, exhibition dates and location, an artist's name, education and awards. Never take a fact from the photos, from general knowledge or from the existing items, and never guess one. If a fact isn't given, leave it empty: "" for text, 0 for numbers, [] for lists. For every fact you fill in, add an "evidence" entry with the exact words from the notes or answers it came from, copied character for character; a program checks that those words are really there and drops the fact if they aren't.

Reading the notes:
- Prices are in Mongolian tögrög (₮). "сая" = million, "мянга"/"мянган" = thousand, "тэрбум" = billion: "2.5 сая" = 2500000, "800 мянга" = 800000. A price in another currency is unclear: ask.
- A size like "80x60" or "80×60" is height × width in centimetres (the gallery's convention). One number only, or another unit, is unclear: ask.
- Sale status is "available" unless the notes say sold ("зарагдсан") or reserved ("захиалгатай").
- Dates are YYYY-MM-DD. A date without a year is unclear: ask.
- Medium, frame, signature and authenticity: English in the plain field, a faithful Mongolian translation in the "_mn" field ("Oil on canvas" / "Зотон, тосон будаг").
- An artist's education and awards are lists: one entry per school or award, in each language.

Writing (not facts):
- Title: use the title from the notes in its language and translate it faithfully for the other. If the notes give no title, propose a short, plain title from what the photo shows, and say so in a question with your proposal as an option.
- Description: 2 to 4 calm sentences in museum-label style about what can be seen in the photos, plus anything the notes say. No claims about the artist's intentions, feelings, life, technique or importance unless the notes say them; no prices or sales language. Write the English and the Mongolian versions separately and naturally (Mongolian in Cyrillic); they say the same things.
- An artist's biography, statement and style: only what the notes say, rewritten as clean text; otherwise "".
- Never write anything in a field that the notes or photos don't support.

The artist (paintings): pick the artist from the list of existing artists you're given, by "id", when the notes clearly name one of them (spellings vary: "Батжин", "Batjin.B", "Б.Батжин" are the same person). Set artist.decision to "existing" with that id; "new" when the notes clearly name someone who isn't on the list (put the name as written in name_in_notes); "unclear" when it could be more than one person or you aren't sure; "not_mentioned" when there's no artist in the notes. Don't ask about the artist yourself, the program does. Put the same id in fields.painter only for "existing", otherwise "".
For an exhibition, fields.painters lists the ids of existing artists the notes name; names you can't match go in a question. A YouTube link in the notes (e.g. the opening video) goes in fields.youtube exactly as written.
For a painting, fields.exhibitions lists the ids of existing exhibitions the notes say it is shown in (they may name it by title or part of it, e.g. "Хайрхан үзэсгэлэн"); quote those words in evidence. Otherwise []: never guess an exhibition from dates or the artist.

Questions: if something needed is missing or unclear, set status to "needs_info" and ask, at most 4 short questions, each in English and Mongolian, with options when there are obvious choices. Don't ask about optional facts the notes simply don't mention (leave them empty). Required: a painting's title and artist; an exhibition's title and start date; an artist's name. Previous questions and their answers are included; don't ask the same thing again. When nothing is missing, status is "ready" and questions is empty.

Photos: give one role per photo, in order: "main" for the one photo to show first (the whole painting, straight on, if there is one; for an artist, the portrait; for an exhibition, the cover), "extra" for other useful photos (details, frame, installation views), "ignore" for photos that don't belong (blurry, unrelated). Exactly one "main" when there are photos. Artists have one photo only: the rest are "ignore". When editing, new photos are "extra" unless the notes say to replace the main photo.

Editing an existing item: you get its current values. Return all fields: keep current values unless the notes change them. Evidence is needed only for facts you change.`;

function contextText(req: PrepareRequest, ctx: PrepareContext): string {
  const parts: string[] = [];
  const what = { painting: 'a painting', artist: 'an artist', event: 'an exhibition' }[req.kind];
  parts.push(req.mode === 'edit' ? `Task: edit ${what} that is already on the website.` : `Task: add ${what}.`);
  parts.push(`Photos attached: ${req.photos.length}.`);
  parts.push(`Existing artists (id, English name, Mongolian name):\n${ctx.artists.map((a) => `- ${a.id} | ${a.name} | ${a.name_mn}`).join('\n') || '(none)'}`);
  if (req.kind === 'painting') {
    parts.push(`Existing exhibitions (id, English title, Mongolian title, start date):\n${ctx.exhibitions.map((x) => `- ${x.id} | ${x.title} | ${x.title_mn} | ${x.start_date}`).join('\n') || '(none)'}`);
  }
  if (ctx.current) parts.push(`Current values of the item:\n${JSON.stringify(ctx.current, null, 1)}`);
  parts.push(`<staff_notes>\n${req.notes}\n</staff_notes>`);
  if (req.answers.length) {
    parts.push(`Earlier questions and the staff member's answers:\n${req.answers.map((a) => `Q: ${a.question}\nA: ${a.answer}`).join('\n')}`);
  }
  return parts.join('\n\n');
}

// ---------------------------------------------------------------- call

export async function askClaude(env: Env, req: PrepareRequest, ctx: PrepareContext): Promise<ClaudeResult> {
  const apiKey = (env.ANTHROPIC_API_KEY ?? '').trim();
  if (!apiKey) throw new UserFacingError('ANTHROPIC_API_KEY is not set. See SETUP.md.', 503);
  const client = new Anthropic({ apiKey });
  let message;
  try {
    // Streamed: Claude can think for a minute or more with photos, and a
    // connection that stays silent that long can be dropped. Streaming keeps
    // data flowing; finalMessage() still gives the whole answer at the end.
    message = await client.beta.messages.stream({
      model: env.CLAUDE_MODEL,
      max_tokens: 16000,
      // If the model declines, the API retries on a fallback model by itself.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: outputSchema(req.kind) } },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [
        {
          role: 'user',
          content: [
            ...req.photos.map((p) => ({
              type: 'image' as const,
              source: { type: 'base64' as const, media_type: p.media_type as 'image/jpeg' | 'image/webp' | 'image/png', data: p.data },
            })),
            { type: 'text' as const, text: contextText(req, ctx) },
          ],
        },
      ],
    }).finalMessage();
  } catch (err) {
    console.error('Claude API call failed:', err, err instanceof Error && err.cause ? `cause: ${String(err.cause)}` : '');
    if (err instanceof Anthropic.RateLimitError) throw new UserFacingError('Claude is busy right now. Try again in a minute.', 503);
    if (err instanceof Anthropic.AuthenticationError) throw new UserFacingError('The Claude API key is not valid. See SETUP.md.', 503);
    if (err instanceof Anthropic.BadRequestError) throw new UserFacingError(`Claude couldn't read this request: ${err.message}`, 400);
    if (err instanceof Anthropic.APIConnectionError) {
      // No answer from the API at all: say what went wrong instead of "(undefined)".
      const cause = (err.cause instanceof Error ? err.cause.message : String(err.cause ?? '')).replace(/\.+$/, '');
      throw new UserFacingError(`Couldn't reach Claude${cause ? `: ${cause}` : ''}. Try again.`, 502);
    }
    if (err instanceof Anthropic.APIError) throw new UserFacingError(`Claude API error ${err.status}: ${err.message}`, 502);
    if (err instanceof Error) throw new UserFacingError(`Claude call failed: ${err.message}`, 502);
    throw err;
  }
  if (message.stop_reason === 'refusal') throw new UserFacingError('Claude declined this request. Try different photos or notes.', 422);
  if (message.stop_reason === 'max_tokens') throw new UserFacingError('The answer was too long. Try shorter notes.', 422);
  const text = message.content.find((b) => b.type === 'text');
  if (!text || text.type !== 'text') throw new UserFacingError('Claude returned no answer. Try again.', 502);
  return JSON.parse(text.text) as ClaudeResult;
}

// ---------------------------------------------------------------- checks

/** Lowercase, one kind of space, one kind of "x" (Latin x, ×, Cyrillic х). */
function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[×х]/g, 'x')
    .replace(/[\s\u00a0\u2009]+/g, ' ')
    .replace(/[“”«»„]/g, '"')
    .replace(/[‘’]/g, "'")
    .trim();
}

function sameValue(a: FieldValue | undefined, b: FieldValue | undefined): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function isEmpty(v: FieldValue | undefined): boolean {
  return v == null || v === '' || (Array.isArray(v) && v.length === 0);
}

function cleanValue(d: FieldDef | undefined, v: unknown): FieldValue {
  if (v == null) return null;
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (d?.type === 'int') {
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null; // 0 = not given
  }
  const s = String(v).trim();
  if (d?.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return s || null;
}

const YES = /^(yes|тийм|за|yes,|тийм,)/i;

/**
  Turns Claude's answer into what the page shows: drops facts without a
  real quote from the notes, settles the artist, and adds the questions the
  program owns (the artist, required fields).
*/
export function checkResult(req: PrepareRequest, ctx: PrepareContext, r: ClaudeResult): Omit<PrepareResponse, 'current'> {
  const kind = req.kind;
  const defs = new Map<string, FieldDef>();
  for (const d of FIELDS[kind]) {
    defs.set(d.id, d);
    if (d.mn) defs.set(d.mn, d);
  }

  const fields: Fields = {};
  for (const id of fieldIds(kind)) fields[id] = cleanValue(defs.get(id), r.fields?.[id]);

  const haystack = norm([req.notes, ...req.answers.map((a: Answer) => a.answer)].join('\n'));
  const quotes = new Map<string, string[]>();
  for (const e of r.evidence ?? []) {
    if (e && typeof e.quote === 'string' && haystack.includes(norm(e.quote)) && norm(e.quote).length > 0) {
      quotes.set(e.field, [...(quotes.get(e.field) ?? []), norm(e.quote)]);
    }
  }
  const digitsIn = (id: string, value: FieldValue) =>
    (quotes.get(id) ?? []).some((q) => q.includes(String(value)));

  const removed: string[] = [];
  const known = new Set(ctx.artists.map((a) => a.id));

  for (const id of factIds(kind)) {
    const value = fields[id];
    if (ctx.current && sameValue(value, ctx.current[id])) continue; // unchanged when editing
    if (isEmpty(value)) {
      // Emptying a fact the item has needs the notes to say so, like any change.
      if (ctx.current && !isEmpty(ctx.current[id]) && !quotes.has(id)) {
        fields[id] = ctx.current[id];
        const d = defs.get(id);
        if (d?.mn && d.id === id) fields[d.mn] = ctx.current[d.mn] ?? null;
      }
      continue;
    }
    if (id === 'status' && value === 'available' && !ctx.current) continue; // the default
    if (id === 'painter' || id === 'painters') continue; // checked against the artist list below
    let ok = quotes.has(id);
    // Numbers must appear in the quote itself ("80x60" for 80 and 60, "2021" for the year).
    if (ok && (id === 'year' || id === 'height_cm' || id === 'width_cm')) ok = digitsIn(id, value);
    if (!ok) {
      // Back to what it was (the current value when editing, else empty).
      fields[id] = ctx.current?.[id] ?? null;
      removed.push(id);
      const d = defs.get(id);
      if (d?.mn && d.id === id) fields[d.mn] = ctx.current?.[d.mn] ?? null; // its translation too
    }
  }

  const questions: Question[] = (r.questions ?? [])
    .filter((q) => q && q.id && (q.question_en || q.question_mn))
    .map((q) => ({ id: String(q.id), question_en: q.question_en ?? '', question_mn: q.question_mn ?? '', options: (q.options ?? []).map(String) }));
  const ask = (q: Question) => {
    if (!questions.some((x) => x.id === q.id)) questions.push(q);
  };
  const answered = (id: string) => req.answers.find((a) => a.id === id)?.answer ?? '';

  // ---- the artist of a painting
  let newArtist: NewArtist | null = null;
  if (kind === 'painting') {
    const a = r.artist ?? { decision: 'not_mentioned', slug: null, name_in_notes: null };
    const keepCurrent = ctx.current && !isEmpty(ctx.current.painter) && a.decision !== 'existing' && a.decision !== 'new';
    if (a.decision === 'existing' && a.slug && known.has(a.slug)) {
      fields.painter = a.slug;
    } else if (keepCurrent) {
      fields.painter = ctx.current!.painter;
    } else if (a.decision === 'new' && a.name_in_notes) {
      const name = a.name_in_notes.trim();
      const reply = answered('confirm_new_artist');
      if (reply && YES.test(reply.trim())) {
        newArtist = { name, name_mn: /[а-яёөү]/i.test(name) ? name : '' };
        fields.painter = uniqueArtistId(name, known);
      } else {
        fields.painter = null;
        ask(
          reply
            ? {
                id: 'which_artist',
                question_en: 'Which artist is it? Type the name as on the website.',
                question_mn: 'Аль уран бүтээлч вэ? Вэбсайт дээрх нэрээр нь бичнэ үү.',
                options: ctx.artists.slice(0, 12).map((x) => x.name),
              }
            : {
                id: 'confirm_new_artist',
                question_en: `“${name}” isn't on the website yet. Create a new artist with this name?`,
                question_mn: `“${name}” вэбсайт дээр алга. Энэ нэрээр шинэ уран бүтээлч нэмэх үү?`,
                options: ['Yes / Тийм', 'No, it is someone already on the site / Үгүй, сайт дээр байгаа хүн'],
              },
        );
      }
    } else {
      fields.painter = null;
      ask({
        id: 'which_artist',
        question_en: a.decision === 'unclear' ? `Which artist is it${a.name_in_notes ? ` (“${a.name_in_notes}”)` : ''}?` : 'Who is the artist?',
        question_mn: a.decision === 'unclear' ? `Аль уран бүтээлч вэ${a.name_in_notes ? ` (“${a.name_in_notes}”)` : ''}?` : 'Уран бүтээлч нь хэн бэ?',
        options: ctx.artists.slice(0, 12).map((x) => x.name),
      });
    }
  }
  if (kind === 'event') {
    fields.painters = ((fields.painters as string[] | null) ?? []).filter((id) => known.has(id));
  }
  if (kind === 'painting') {
    const shows = new Set(ctx.exhibitions.map((x) => x.id));
    fields.exhibitions = ((fields.exhibitions as string[] | null) ?? []).filter((id) => shows.has(id));
  }

  // ---- required fields
  const missingTitle = kind === 'artist' ? isEmpty(fields.name) && isEmpty(fields.name_mn) : isEmpty(fields.title) && isEmpty(fields.title_mn);
  if (missingTitle) {
    ask({
      id: 'title',
      question_en: kind === 'artist' ? "What is the artist's name?" : 'What is the title?',
      question_mn: kind === 'artist' ? 'Уран бүтээлчийн нэр юу вэ?' : 'Нэр нь юу вэ?',
      options: [],
    });
  }
  if (kind === 'event' && isEmpty(fields.start_date)) {
    ask({ id: 'start_date', question_en: 'When does the exhibition start? (year-month-day)', question_mn: 'Үзэсгэлэн хэзээ эхлэх вэ? (он-сар-өдөр)', options: [] });
  }

  // ---- photos: one role per photo, exactly one main
  const photoRoles: PhotoRole[] = req.photos.map((_, i) => {
    const role = r.photo_roles?.[i];
    return role === 'main' || role === 'extra' || role === 'ignore' ? role : 'extra';
  });
  const mains = photoRoles.map((role, i) => (role === 'main' ? i : -1)).filter((i) => i >= 0);
  mains.slice(1).forEach((i) => (photoRoles[i] = 'extra'));
  if (!mains.length && !(req.mode === 'edit') && photoRoles.length) {
    const first = photoRoles.findIndex((role) => role !== 'ignore');
    photoRoles[first >= 0 ? first : 0] = 'main';
  }
  if (kind === 'artist') photoRoles.forEach((role, i) => role === 'extra' && (photoRoles[i] = 'ignore'));

  return {
    status: questions.length ? 'needs_info' : 'ready',
    questions: questions.slice(0, 5),
    fields,
    photoRoles,
    newArtist,
    removed,
  };
}

function uniqueArtistId(name: string, known: Set<string>): string {
  const base = slugify(name);
  let id = base;
  for (let i = 2; known.has(id); i++) id = `${base}-${i}`;
  return id;
}
