/*
  Local testing without real keys (DEV_MOCK in .dev.vars, localhost only;
  see index.ts). Stand-ins for Claude and GitHub that behave like the real
  ones closely enough to click through the page: the fake Claude reads a
  few things from the notes with simple patterns, and also returns one
  invented fact with a made-up quote, which the fact check must remove.
*/
import type { Env } from './env';
import type { ClaudeResult, PrepareContext } from './claude';
import type { NewFile } from './github';
import { FIELDS, FOLDER, fieldIds, type Fields, type PrepareRequest } from '../src/assistant/shared';

export function mockClaude(req: PrepareRequest, ctx: PrepareContext): ClaudeResult {
  const text = [req.notes, ...req.answers.map((a) => a.answer)].join('\n');
  const fields: Fields = Object.fromEntries(fieldIds(req.kind).map((id) => [id, ctx.current?.[id] ?? null]));
  for (const d of FIELDS[req.kind]) if (d.type === 'list' || d.type === 'artists' || d.type === 'exhibitions') fields[d.id] = (ctx.current?.[d.id] as string[]) ?? [];
  const evidence: ClaudeResult['evidence'] = [];
  const questions: ClaudeResult['questions'] = [];
  const find = (re: RegExp) => text.match(re);

  if (req.kind === 'painting') {
    const size = find(/(\d{2,4})\s*[x×х]\s*(\d{2,4})/i);
    if (size) {
      fields.height_cm = Number(size[1]);
      fields.width_cm = Number(size[2]);
      evidence.push({ field: 'height_cm', quote: size[0] }, { field: 'width_cm', quote: size[0] });
    }
    const price = find(/(\d+(?:[.,]\d+)?)\s*сая/);
    if (price) {
      fields.price = Math.round(Number(price[1].replace(',', '.')) * 1_000_000);
      evidence.push({ field: 'price', quote: price[0] });
    }
    const year = find(/\b(19|20)\d{2}\b/);
    if (year) {
      fields.year = Number(year[0]);
      evidence.push({ field: 'year', quote: year[0] });
    }
    if (/oil on canvas|тосон/i.test(text)) {
      fields.medium = 'Oil on canvas';
      fields.medium_mn = 'Зотон, тосон будаг';
      evidence.push({ field: 'medium', quote: find(/oil on canvas|тосон[^,\n]*/i)![0] });
    }
    // Invented on purpose: not in the notes, so the check must drop it.
    fields.frame = 'Gold frame';
    fields.frame_mn = 'Алтан хүрээ';
    evidence.push({ field: 'frame', quote: 'gold frame' });

    const title = text.split(/[,\n]/).map((s) => s.trim()).find((s) => /[а-яё]/i.test(s) && !/сая|тосон/.test(s));
    if (title && !ctx.current) {
      fields.title_mn = title;
      fields.title = '(English title by Claude)';
    }
    fields.description = 'A landscape at sunset. (Sample text from the local test stand-in.)';
    fields.description_mn = 'Нар жаргах үеийн байгалийн зураг. (Туршилтын текст.)';
  }
  if (req.kind === 'artist' && !ctx.current) {
    const name = text.split(/[,\n]/)[0].trim();
    fields.name = name;
    evidence.push({ field: 'name', quote: name });
  }
  if (req.kind === 'event') {
    const date = find(/\d{4}-\d{2}-\d{2}/);
    if (date) {
      fields.start_date = date[0];
      evidence.push({ field: 'start_date', quote: date[0] });
    }
    if (!ctx.current) fields.title = text.split(/[,\n]/)[0].trim();
  }

  // The artist, by any word of the notes that starts an artist's name.
  let artist: ClaudeResult['artist'] = { decision: 'not_mentioned', slug: null, name_in_notes: null };
  if (req.kind === 'painting') {
    const first = text.split(/[,\n]/)[0].trim();
    const match = ctx.artists.find((a) => {
      const stem = a.name.toLowerCase().split(/[.\s]/)[0];
      return stem.length > 2 && first.toLowerCase().includes(stem);
    });
    if (match) {
      artist = { decision: 'existing', slug: match.id, name_in_notes: first };
      fields.painter = match.id;
      evidence.push({ field: 'painter', quote: first });
    } else if (first && !ctx.current) {
      artist = { decision: 'new', slug: null, name_in_notes: first };
    }
  }
  return {
    status: questions.length ? 'needs_info' : 'ready',
    questions,
    fields,
    evidence,
    artist,
    photo_roles: req.photos.map((_, i) => (i === 0 && !ctx.current ? 'main' : 'extra')),
  };
}

/** Records the pull request instead of creating it (GET /api/assistant/dev/last shows it). */
export class MockGitHub {
  static last: unknown = null;

  constructor(
    private env: Env,
    private request: Request,
  ) {}

  async listNames(folder: string): Promise<Set<string>> {
    const kind = Object.entries(FOLDER).find(([, f]) => `content/${f}` === folder)?.[0];
    if (!kind) return new Set();
    const file = { painting: 'paintings', artist: 'painters', event: 'events' }[kind]!;
    const res = await this.env.ASSETS.fetch(new Request(new URL(`/data/${file}.json`, this.request.url)));
    const data = (await res.json()) as Record<string, { id: string }[]>;
    return new Set((data[file] ?? []).map((i) => `${i.id}.json`));
  }

  async openPullRequest(opts: { branch: string; files: NewFile[]; commitMessage: string; title: string; body: string }) {
    if (!/^assistant\//.test(opts.branch)) throw new Error('bad branch');
    MockGitHub.last = {
      ...opts,
      files: opts.files.map((f) => ({ path: f.path, encoding: f.encoding, content: f.encoding === 'base64' ? `(${Math.round((f.content.length * 3) / 4 / 1024)} KB image)` : f.content })),
    };
    return { number: 999, url: 'https://github.com/example/test/pull/999' };
  }
}
