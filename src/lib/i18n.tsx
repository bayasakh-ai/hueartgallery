import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import defaults from './labels-default.json';
import edited from '../../content/labels.json';

export type Lang = 'en' | 'mn';

/*
  UI strings in both languages. The built-in text is in labels-default.json,
  grouped as the admin shows it; staff can change any of it in the admin
  (Site Settings > "Site labels / Сайтын бичвэр", saved to content/labels.json).
  An empty box there falls back to the built-in text.

  To add a string: add it to a group in labels-default.json, run
  `npm run sync:labels`, then read it with `const { t } = useLanguage(); t('key')`.
  Values may contain {placeholders}: t('welcomeTo', { name: site.name }).
  (Text edited in the CMS items has its own Mongolian fields - see data.ts.)
*/
type Defaults = typeof defaults;
export type StringKey = { [G in keyof Defaults]: keyof Defaults[G]['labels'] }[keyof Defaults] & string;
type Vars = Record<string, string | number>;
type Pair = Partial<Record<Lang, unknown>>;

const strings = {} as Record<StringKey, Record<Lang, string>>;
for (const [group, { labels }] of Object.entries(defaults) as [string, { labels: Record<string, Record<Lang, string>> }][]) {
  const saved = (edited as unknown as Record<string, Record<string, Pair> | undefined>)[group] ?? {};
  for (const [key, def] of Object.entries(labels)) {
    const pick = (lang: Lang) => {
      const v = saved[key]?.[lang];
      return typeof v === 'string' && v.trim() ? v.trim() : def[lang];
    };
    strings[key as StringKey] = { en: pick('en'), mn: pick('mn') };
  }
}

interface LanguageValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: StringKey, vars?: Vars) => string;
}

const LanguageContext = createContext<LanguageValue | null>(null);
const STORAGE_KEY = 'hue-lang';

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'mn') return saved;
  } catch {
    // storage blocked - fall back to English
  }
  // The certificate page (opened by the QR code on a printed certificate) starts in Mongolian.
  if (window.location.pathname.startsWith('/c/')) return 'mn';
  return 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const t = (key: StringKey, vars?: Vars) => {
    const s: string = strings[key][lang];
    return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
  };

  return <LanguageContext.Provider value={{ lang, setLang, t }}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
