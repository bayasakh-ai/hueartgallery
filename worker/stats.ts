import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

/*
  Website visit statistics (shown in the admin via the Hue Assistant).

    POST /api/v1/visit              the public site reports a page view (src/lib/visit.ts)
    GET  /api/assistant/stats       the numbers, behind Cloudflare Access

  Privacy: no cookies and no IP addresses are stored. A "visitor" is a
  one-way code made from the IP address, browser and a random secret that
  changes every day, so the same person can't be followed from day to day.
  Bots are filtered out by their browser name; the admin and the assistant
  aren't counted.

  Storage: one Durable Object ("stats") with its own SQLite database, so
  there is nothing to set up in the Cloudflare dashboard.
*/

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|httpclient/i;
const PATH = /^\/(?:[\w\-~.%]+\/?)*$/;

export interface StatsSummary {
  today: { views: number; visitors: number };
  week: { views: number; visitors: number };
  month: { views: number; visitors: number };
  total: { views: number; since: string | null };
  days: { day: string; views: number; visitors: number }[];
  pages: { path: string; views: number }[];
  countries: { country: string; views: number }[];
}

/** Mongolia's date (UTC+8), as YYYY-MM-DD. */
export function mongoliaDay(offsetDays = 0, now = Date.now()): string {
  return new Date(now + 8 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** POST /api/v1/visit: count one page view. Always answers 204 (never breaks the site). */
export async function recordVisit(request: Request, env: Env): Promise<Response> {
  const done = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST' || !env.STATS) return done;
  const ua = request.headers.get('User-Agent') ?? '';
  if (!ua || BOT.test(ua)) return done;
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  if (env.VISIT_LIMIT && !(await env.VISIT_LIMIT.limit({ key: ip || 'none' })).success) return done;

  let path = '';
  try {
    const body = (await request.json()) as { path?: unknown };
    path = typeof body.path === 'string' ? body.path.split(/[?#]/)[0].slice(0, 200) : '';
  } catch {
    return done;
  }
  if (!PATH.test(path) || /^\/(admin|assistant|api)(\/|$)/.test(path)) return done;
  if (path.length > 1) path = path.replace(/\/+$/, '');

  const country = (request as Request & { cf?: { country?: string } }).cf?.country ?? '';
  const stub = env.STATS.get(env.STATS.idFromName('stats'));
  await stub.record(path, `${ip}|${ua}`, /^[A-Z]{2}$/.test(country) ? country : '');
  return done;
}

export class Stats extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS daily (day TEXT PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0, visitors INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS pages (day TEXT, path TEXT, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, path));
      CREATE TABLE IF NOT EXISTS countries (day TEXT, country TEXT, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, country));
      CREATE TABLE IF NOT EXISTS seen (day TEXT, visitor TEXT, PRIMARY KEY (day, visitor));
      CREATE TABLE IF NOT EXISTS salt (day TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
  }

  /** A new random secret every day; older ones are deleted, so codes can't be linked across days. */
  private salt(day: string): string {
    const row = this.sql.exec<{ value: string }>('SELECT value FROM salt WHERE day = ?', day).toArray()[0];
    if (row) return row.value;
    const value = crypto.randomUUID();
    this.sql.exec('INSERT INTO salt (day, value) VALUES (?, ?)', day, value);
    // Daily clean-up: old secrets and old visitor codes are no longer needed.
    this.sql.exec('DELETE FROM salt WHERE day < ?', day);
    this.sql.exec('DELETE FROM seen WHERE day < ?', mongoliaDay(-1));
    return value;
  }

  async record(path: string, who: string, country: string): Promise<void> {
    const day = mongoliaDay();
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${this.salt(day)}|${who}`));
    const visitor = btoa(String.fromCharCode(...new Uint8Array(digest).slice(0, 12)));
    const isNew = this.sql.exec('INSERT OR IGNORE INTO seen (day, visitor) VALUES (?, ?)', day, visitor).rowsWritten > 0;
    this.sql.exec(
      'INSERT INTO daily (day, views, visitors) VALUES (?, 1, ?) ON CONFLICT(day) DO UPDATE SET views = views + 1, visitors = visitors + excluded.visitors',
      day,
      isNew ? 1 : 0,
    );
    this.sql.exec('INSERT INTO pages (day, path, views) VALUES (?, ?, 1) ON CONFLICT(day, path) DO UPDATE SET views = views + 1', day, path);
    if (country) {
      this.sql.exec(
        'INSERT INTO countries (day, country, views) VALUES (?, ?, 1) ON CONFLICT(day, country) DO UPDATE SET views = views + 1',
        day,
        country,
      );
    }
  }

  async summary(): Promise<StatsSummary> {
    const today = mongoliaDay();
    const from7 = mongoliaDay(-6);
    const from30 = mongoliaDay(-29);
    const sum = (from: string) =>
      this.sql
        .exec<{ views: number; visitors: number }>(
          'SELECT COALESCE(SUM(views), 0) AS views, COALESCE(SUM(visitors), 0) AS visitors FROM daily WHERE day >= ?',
          from,
        )
        .one();
    const stored = new Map(
      this.sql
        .exec<{ day: string; views: number; visitors: number }>('SELECT day, views, visitors FROM daily WHERE day >= ?', from30)
        .toArray()
        .map((r) => [r.day, r]),
    );
    const days = Array.from({ length: 30 }, (_, i) => {
      const day = mongoliaDay(i - 29);
      return { day, views: stored.get(day)?.views ?? 0, visitors: stored.get(day)?.visitors ?? 0 };
    });
    const total = this.sql
      .exec<{ views: number; since: string | null }>('SELECT COALESCE(SUM(views), 0) AS views, MIN(day) AS since FROM daily')
      .one();
    return {
      today: sum(today),
      week: sum(from7),
      month: sum(from30),
      total,
      days,
      pages: this.sql
        .exec<{ path: string; views: number }>(
          'SELECT path, SUM(views) AS views FROM pages WHERE day >= ? GROUP BY path ORDER BY views DESC LIMIT 15',
          from30,
        )
        .toArray(),
      countries: this.sql
        .exec<{ country: string; views: number }>(
          'SELECT country, SUM(views) AS views FROM countries WHERE day >= ? GROUP BY country ORDER BY views DESC LIMIT 10',
          from30,
        )
        .toArray(),
    };
  }
}
