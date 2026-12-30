import { useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import type { T, UiLang } from './ui';
import type { ItemSummary } from './shared';

/*
  Website visits (counted by worker/stats.ts): totals, the last 30 days as
  bars, the most visited pages (by name) and the visitors' countries.
*/

interface Summary {
  today: { views: number; visitors: number };
  week: { views: number; visitors: number };
  month: { views: number; visitors: number };
  total: { views: number; since: string | null };
  days: { day: string; views: number; visitors: number }[];
  pages: { path: string; views: number }[];
  countries: { country: string; views: number }[];
}

async function get<R>(path: string): Promise<R> {
  const res = await fetch(`/api/assistant/${path}`, { credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Error ${res.status}`);
  return data as R;
}

const n = (x: number, lang: UiLang) => x.toLocaleString(lang === 'mn' ? 'mn-MN' : 'en-US');

export default function Stats({ t, uiLang }: { t: T; uiLang: UiLang }) {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    setError('');
    get<Summary>('stats')
      .then(setData)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  // Page names for the "most visited" list.
  useEffect(() => {
    const kinds: [string, string][] = [['painting', 'paintings'], ['artist', 'painters'], ['event', 'events']];
    Promise.all(kinds.map(([kind]) => get<{ items: ItemSummary[] }>(`items?kind=${kind}`).catch(() => ({ items: [] }))))
      .then((lists) => {
        const out: Record<string, string> = {};
        lists.forEach((l, i) =>
          l.items.forEach((item) => {
            out[`/${kinds[i][1]}/${item.id}`] = (uiLang === 'mn' ? item.title_mn || item.title : item.title || item.title_mn) || item.id;
          }),
        );
        setNames(out);
      });
  }, [uiLang]);

  const pageName = (path: string) => {
    const fixed: Record<string, string> = {
      '/': t('statsHome'),
      '/paintings': t('paintings'),
      '/painters': t('artists'),
      '/events': t('events'),
      '/about': t('statsAbout'),
      '/c': t('statsCertificate'),
    };
    return fixed[path] ?? names[decodeURIComponent(path)] ?? names[path] ?? decodeURIComponent(path);
  };

  const countryName = useMemo(() => {
    try {
      const d = new Intl.DisplayNames([uiLang === 'mn' ? 'mn' : 'en'], { type: 'region' });
      return (c: string) => d.of(c) ?? c;
    } catch {
      return (c: string) => c;
    }
  }, [uiLang]);

  if (loading && !data) return <Loader2 className="animate-spin mx-auto mt-10 text-ink-muted" />;
  if (error && !data) {
    return (
      <div className="border border-accent/40 bg-accent/10 text-accent px-4 py-3 text-sm">
        {error}
        <button onClick={load} className="block mt-2 underline">{t('tryAgain')}</button>
      </div>
    );
  }
  if (!data) return null;

  const max = Math.max(1, ...data.days.map((d) => d.views));
  const cards: [string, number, number | null][] = [
    [t('statsToday'), data.today.views, data.today.visitors],
    [t('stats7'), data.week.views, data.week.visitors],
    [t('stats30'), data.month.views, data.month.visitors],
    [t('statsAll'), data.total.views, null],
  ];
  const fmtDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

  return (
    <div>
      <div className="flex items-baseline justify-between mb-1">
        <h1 className="font-serif-display text-3xl">{t('statsTitle')}</h1>
        <button onClick={load} aria-label={t('statsRefresh')} className="p-2 text-ink-muted">
          <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>
      <p className="text-xs text-ink-muted mb-6">
        {data.total.since ? t('statsSince', { day: data.total.since }) : t('statsNone')} · {t('statsPrivacy')}
      </p>

      <div className="grid grid-cols-2 gap-3 mb-8">
        {cards.map(([label, views, visitors]) => (
          <div key={label} className="bg-white border border-line p-4">
            <p className="text-[11px] tracking-[0.15em] uppercase text-ink-muted font-body mb-2">{label}</p>
            <p className="font-serif-display text-3xl leading-none">{n(views, uiLang)}</p>
            <p className="text-xs text-ink-soft mt-1">{t('statsViews')}</p>
            {visitors !== null && (
              <p className="text-sm text-ink mt-2">
                {n(visitors, uiLang)} <span className="text-xs text-ink-soft">{t('statsVisitors')}</span>
              </p>
            )}
          </div>
        ))}
      </div>

      <h2 className="text-xs tracking-[0.2em] uppercase text-ink-muted font-body mb-3">{t('stats30')}</h2>
      <div className="bg-white border border-line p-4 mb-2">
        <div className="flex items-end gap-[3px] h-40" role="img" aria-label={t('statsChartLabel')}>
          {data.days.map((d) => (
            <div
              key={d.day}
              className="relative flex-1 h-full flex items-end"
              title={`${d.day}: ${n(d.views, uiLang)} ${t('statsViews')}, ${n(d.visitors, uiLang)} ${t('statsVisitors')}`}
            >
              <div className="absolute bottom-0 inset-x-0 bg-copper/30" style={{ height: `${(d.views / max) * 100}%` }} />
              <div className="absolute bottom-0 inset-x-0 bg-accent" style={{ height: `${(d.visitors / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="flex justify-between text-[10px] text-ink-muted mt-2">
          <span>{fmtDay(data.days[0].day)}</span>
          <span>{fmtDay(data.days[14].day)}</span>
          <span>{fmtDay(data.days[29].day)}</span>
        </div>
      </div>
      <div className="flex gap-4 text-xs text-ink-soft mb-8">
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 bg-copper/30 inline-block" /> {t('statsViews')}</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 bg-accent inline-block" /> {t('statsVisitors')}</span>
      </div>

      <h2 className="text-xs tracking-[0.2em] uppercase text-ink-muted font-body mb-3">{t('statsPages')}</h2>
      <ul className="bg-white border border-line divide-y divide-line mb-8">
        {data.pages.length === 0 && <li className="p-3 text-sm text-ink-muted">{t('statsNone')}</li>}
        {data.pages.map((p) => (
          <li key={p.path} className="flex items-baseline justify-between gap-3 p-3">
            <span className="min-w-0 truncate text-sm" title={decodeURIComponent(p.path)}>{pageName(p.path)}</span>
            <span className="shrink-0 text-sm text-ink-soft">{n(p.views, uiLang)}</span>
          </li>
        ))}
      </ul>

      <h2 className="text-xs tracking-[0.2em] uppercase text-ink-muted font-body mb-3">{t('statsCountries')}</h2>
      <ul className="bg-white border border-line divide-y divide-line">
        {data.countries.length === 0 && <li className="p-3 text-sm text-ink-muted">{t('statsNone')}</li>}
        {data.countries.map((c) => (
          <li key={c.country} className="flex items-baseline justify-between gap-3 p-3">
            <span className="text-sm">{countryName(c.country)}</span>
            <span className="text-sm text-ink-soft">{n(c.views, uiLang)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
