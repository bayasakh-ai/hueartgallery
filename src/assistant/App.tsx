import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ChevronLeft, ImagePlus, Loader2, Pencil, Plus, X, BadgeCheck, BarChart3 } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import Preview from './Preview';
import Stats from './Stats';
import Certificates from './Certificates';
import { clearDraft, loadDraft, saveDraft } from './draft';
import { PhotoFormatError, processPhoto, toBase64, type Photo } from './photos';
import { makeT, type T, type UiLang } from './ui';
import {
  FIELDS,
  LIMITS,
  type Answer,
  type FieldDef,
  type Fields,
  type ItemSummary,
  type Kind,
  type Mode,
  type NewArtist,
  type PhotoRole,
  type PrepareResponse,
  type SubmitResponse,
} from './shared';

type Step = 'home' | 'pick' | 'compose' | 'questions' | 'review' | 'done';

type View = 'work' | 'stats' | 'certificates';

interface Work {
  step: Step;
  kind: Kind;
  mode: Mode;
  existing: ItemSummary | null;
  notes: string;
  answers: Answer[];
  photos: Photo[];
  result: PrepareResponse | null;
  fields: Fields;
  roles: PhotoRole[];
  newArtist: NewArtist | null;
}

const EMPTY: Work = {
  step: 'home',
  kind: 'painting',
  mode: 'new',
  existing: null,
  notes: '',
  answers: [],
  photos: [],
  result: null,
  fields: {},
  roles: [],
  newArtist: null,
};

class ApiError extends Error {}

async function api<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/assistant/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError('offline');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Error ${res.status}`);
  return data as T;
}

function initialUiLang(): UiLang {
  try {
    return localStorage.getItem('hue-assistant-lang') === 'en' ? 'en' : 'mn';
  } catch {
    return 'mn';
  }
}

export default function App() {
  const [uiLang, setUiLang] = useState<UiLang>(initialUiLang);
  const t = useMemo(() => makeT(uiLang), [uiLang]);
  const [work, setWork] = useState<Work>(EMPTY);
  const [draft, setDraft] = useState<Work | null>(null);
  const [email, setEmail] = useState('');
  const [artists, setArtists] = useState<ItemSummary[]>([]);
  const [exhibitions, setExhibitions] = useState<ItemSummary[]>([]);
  const [busy, setBusy] = useState<'' | 'photos' | 'prepare' | 'submit'>('');
  const [error, setError] = useState('');
  const [done, setDone] = useState<SubmitResponse | null>(null);
  const update = (patch: Partial<Work>) => setWork((w) => ({ ...w, ...patch }));

  useEffect(() => {
    try {
      localStorage.setItem('hue-assistant-lang', uiLang);
    } catch {
      // ignore
    }
    document.documentElement.lang = uiLang;
  }, [uiLang]);

  useEffect(() => {
    api<{ email: string }>('me').then((r) => setEmail(r.email)).catch(() => {});
    api<{ items: ItemSummary[] }>('items?kind=artist').then((r) => setArtists(r.items)).catch(() => {});
    api<{ items: ItemSummary[] }>('items?kind=event').then((r) => setExhibitions(r.items)).catch(() => {});
    loadDraft<Work>().then((d) => d && d.step !== 'home' && d.step !== 'done' && setDraft(d));
  }, []);

  // Keep the work in progress on the phone.
  useEffect(() => {
    if (work.step === 'home' || work.step === 'done') return;
    const timer = setTimeout(() => saveDraft(work), 400);
    return () => clearTimeout(timer);
  }, [work]);

  const showError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    setError(msg === 'offline' ? t('offline') : msg);
  };

  const startOver = async (ask = true) => {
    if (ask && !window.confirm(t('confirmStartOver'))) return;
    await clearDraft();
    setWork(EMPTY);
    setDraft(null);
    setDone(null);
    setError('');
  };

  // ---- photos
  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    const room = LIMITS.photos - work.photos.length;
    if (files.length > room) setError(t('tooMany', { max: LIMITS.photos }));
    setBusy('photos');
    const added: Photo[] = [];
    for (const file of Array.from(files).slice(0, Math.max(0, room))) {
      try {
        added.push(await processPhoto(file));
      } catch (err) {
        setError(err instanceof PhotoFormatError ? t('heic', { name: file.name }) : String(err));
      }
    }
    setWork((w) => ({ ...w, photos: [...w.photos, ...added], result: null }));
    setBusy('');
  };

  // ---- Claude
  const prepare = async (answers: Answer[]) => {
    setError('');
    if (!work.notes.trim() && !work.photos.length) return setError(t('needPhotoOrNotes'));
    if (work.kind === 'painting' && work.mode === 'new' && !work.photos.length) return setError(t('needMainPhoto'));
    setBusy('prepare');
    try {
      const photos = await Promise.all(work.photos.map(async (p) => ({ media_type: p.small.type, data: await toBase64(p.small) })));
      const result = await api<PrepareResponse>('prepare', {
        kind: work.kind,
        mode: work.mode,
        existingId: work.existing?.id,
        notes: work.notes,
        answers,
        photos,
      });
      update({
        answers,
        result,
        fields: result.fields,
        roles: result.photoRoles,
        newArtist: result.newArtist,
        step: result.status === 'ready' ? 'review' : 'questions',
      });
      window.scrollTo(0, 0);
    } catch (err) {
      showError(err);
    } finally {
      setBusy('');
    }
  };

  const submit = async () => {
    setError('');
    setBusy('submit');
    try {
      const photos = await Promise.all(
        work.photos.map(async (p, i) => ({ media_type: p.full.type, data: await toBase64(p.full), role: work.roles[i] ?? 'extra' })),
      );
      const res = await api<SubmitResponse>('submit', {
        kind: work.kind,
        mode: work.mode,
        existingId: work.existing?.id,
        fields: work.fields,
        newArtist: work.newArtist,
        notes: work.notes,
        answers: work.answers,
        photos,
      });
      await clearDraft();
      setDone(res);
      update({ step: 'done' });
      window.scrollTo(0, 0);
    } catch (err) {
      showError(err);
    } finally {
      setBusy('');
    }
  };

  // Website visits and certificates: separate screens (?view=stats, ?view=certificates).
  const [view, setView] = useState<View>(() => {
    const v = new URLSearchParams(window.location.search).get('view');
    return v === 'stats' || v === 'certificates' ? v : 'work';
  });
  const show = (v: View) => {
    setView(v);
    window.history.replaceState(null, '', v === 'work' ? '/assistant/' : `/assistant/?view=${v}`);
    window.scrollTo(0, 0);
  };

  const begin = (kind: Kind, mode: Mode) => {
    setError('');
    setWork({ ...EMPTY, kind, mode, step: mode === 'edit' ? 'pick' : 'compose' });
  };

  const width = view === 'certificates' ? 'max-w-[1080px]' : 'max-w-xl';

  return (
    <div className="min-h-screen bg-cream text-ink pb-32">
      <header className="sticky top-0 z-20 bg-cream/95 backdrop-blur border-b border-line">
        <div className={`${width} mx-auto flex items-center gap-3 px-4 h-14`}>
          {view !== 'work' && (
            <button onClick={() => show('work')} className="-ml-2 p-2" aria-label={t('back')}>
              <ChevronLeft size={22} />
            </button>
          )}
          {view === 'work' && work.step !== 'home' && work.step !== 'done' && (
            <button
              onClick={() => update({ step: work.step === 'review' || work.step === 'questions' ? 'compose' : work.step === 'compose' && work.mode === 'edit' ? 'pick' : 'home' })}
              className="-ml-2 p-2"
              aria-label={t('back')}
            >
              <ChevronLeft size={22} />
            </button>
          )}
          <img src="/images/header_logo.png" alt="" className="h-7 w-auto" />
          <span className="font-serif-display text-xl">{t('appName')}</span>
          {/* The certificates screen shows both languages at once. */}
          {view !== 'certificates' && (
            <button
              onClick={() => setUiLang(uiLang === 'mn' ? 'en' : 'mn')}
              className="ml-auto text-xs tracking-[0.15em] font-body border border-ink/30 px-3 py-1.5"
            >
              {t('langSwitch')}
            </button>
          )}
        </div>
      </header>

      <main className={`${width} mx-auto px-4 pt-6`}>
        {error && (
          <div role="alert" className="mb-5 border border-accent/40 bg-accent/10 text-accent px-4 py-3 text-sm flex gap-3">
            <span className="flex-1">{error}</span>
            <button onClick={() => setError('')} aria-label="Close">
              <X size={16} />
            </button>
          </div>
        )}

        {view === 'stats' && <Stats t={t} uiLang={uiLang} />}
        {view === 'certificates' && <Certificates />}
        {view === 'work' && work.step === 'home' && (
          <Home t={t} email={email} draft={draft} onBegin={begin} onResume={() => draft && (setWork(draft), setDraft(null))} onStats={() => show('stats')} onCertificates={() => show('certificates')} />
        )}
        {view === 'work' && work.step === 'pick' && (
          <Pick t={t} uiLang={uiLang} kind={work.kind} onKind={(kind) => update({ kind })} onPick={(existing) => update({ existing, step: 'compose' })} />
        )}
        {view === 'work' && work.step === 'compose' && (
          <Compose t={t} work={work} busy={busy} onNotes={(notes) => update({ notes, result: null })} onFiles={addFiles}
            onRemove={(id) => update({ photos: work.photos.filter((p) => p.id !== id), result: null })}
            onPrepare={() => prepare([])} onCancel={() => startOver()} />
        )}
        {view === 'work' && work.step === 'questions' && work.result && (
          <Questions t={t} uiLang={uiLang} result={work.result} busy={busy === 'prepare'}
            onAnswer={(answers) => prepare([...work.answers.filter((a) => !answers.some((b) => b.id === a.id)), ...answers])} />
        )}
        {view === 'work' && work.step === 'review' && (
          <Review t={t} uiLang={uiLang} work={work} artists={artists} exhibitions={exhibitions} busy={busy === 'submit'}
            onFields={(fields) => update({ fields })} onRoles={(roles) => update({ roles })}
            onSubmit={submit} onAgain={() => update({ step: 'compose' })} />
        )}
        {view === 'work' && work.step === 'done' && done && <Done t={t} done={done} onNew={() => startOver(false)} />}
      </main>
    </div>
  );
}

// ------------------------------------------------------------------ home

function Home({ t, email, draft, onBegin, onResume, onStats, onCertificates }: { t: T; email: string; draft: Work | null; onBegin: (k: Kind, m: Mode) => void; onResume: () => void; onStats: () => void; onCertificates: () => void }) {
  const tiles: [Kind, Mode, string][] = [
    ['painting', 'new', t('newPainting')],
    ['artist', 'new', t('newArtist')],
    ['event', 'new', t('newEvent')],
    ['painting', 'edit', t('editItem')],
  ];
  return (
    <div>
      <h1 className="font-serif-display text-3xl mb-1">{t('whatToDo')}</h1>
      {email && <p className="text-xs text-ink-muted mb-6">{t('signedInAs', { email })}</p>}
      {draft && (
        <button onClick={onResume} className="w-full mb-4 px-5 py-4 bg-accent text-cream text-left font-body">
          {t('continueDraft')}
        </button>
      )}
      <div className="grid grid-cols-2 gap-3">
        {tiles.map(([kind, mode, label]) => (
          <button key={label} onClick={() => onBegin(kind, mode)}
            className="aspect-[4/3] flex flex-col items-start justify-between p-4 bg-white border border-line active:bg-cream-dark text-left">
            {mode === 'edit' ? <Pencil size={22} className="text-accent" /> : <Plus size={22} className="text-accent" />}
            <span className="font-serif-display text-xl leading-tight">{label}</span>
          </button>
        ))}
      </div>
      <button onClick={onCertificates} className="w-full mt-3 flex items-center gap-3 p-4 bg-white border border-line active:bg-cream-dark text-left">
        <BadgeCheck size={22} className="text-accent" />
        <span className="font-serif-display text-xl">{t('certificatesButton')}</span>
      </button>
      <button onClick={onStats} className="w-full mt-3 flex items-center gap-3 p-4 bg-white border border-line active:bg-cream-dark text-left">
        <BarChart3 size={22} className="text-accent" />
        <span className="font-serif-display text-xl">{t('statsButton')}</span>
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ pick an item to edit

function Pick({ t, uiLang, kind, onKind, onPick }: { t: T; uiLang: UiLang; kind: Kind; onKind: (k: Kind) => void; onPick: (i: ItemSummary) => void }) {
  const [items, setItems] = useState<ItemSummary[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    setItems(null);
    api<{ items: ItemSummary[] }>(`items?kind=${kind}`).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [kind]);
  const shown = (items ?? []).filter((i) => `${i.title} ${i.title_mn}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <div className="flex gap-2 mb-4">
        {(['painting', 'artist', 'event'] as Kind[]).map((k) => (
          <button key={k} onClick={() => onKind(k)}
            className={`flex-1 py-2 text-sm font-body border ${k === kind ? 'bg-ink text-cream border-ink' : 'border-line bg-white'}`}>
            {t(k === 'painting' ? 'paintings' : k === 'artist' ? 'artists' : 'events')}
          </button>
        ))}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} className="w-full mb-4 px-4 py-3 border border-line bg-white" />
      {items === null ? (
        <Loader2 className="animate-spin mx-auto text-ink-muted" />
      ) : (
        <ul className="divide-y divide-line bg-white border border-line">
          {shown.map((item) => (
            <li key={item.id}>
              <button onClick={() => onPick(item)} className="w-full flex items-center gap-3 p-3 text-left active:bg-cream-dark">
                {item.image ? <img src={item.image} alt="" className="w-12 h-12 object-cover bg-cream-dark" /> : <div className="w-12 h-12 bg-cream-dark" />}
                <span>{uiLang === 'mn' ? item.title_mn || item.title : item.title || item.title_mn}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ photos + notes

function useObjectUrls(photos: Photo[]) {
  const cache = useRef(new Map<string, string>());
  const urls = photos.map((p) => {
    let url = cache.current.get(p.id);
    if (!url) {
      url = URL.createObjectURL(p.small);
      cache.current.set(p.id, url);
    }
    return url;
  });
  useEffect(() => () => cache.current.forEach((u) => URL.revokeObjectURL(u)), []);
  return urls;
}

function Compose({ t, work, busy, onNotes, onFiles, onRemove, onPrepare, onCancel }: {
  t: T; work: Work; busy: string; onNotes: (s: string) => void; onFiles: (f: FileList | null) => void;
  onRemove: (id: string) => void; onPrepare: () => void; onCancel: () => void;
}) {
  const urls = useObjectUrls(work.photos);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const title = { painting: t('newPainting'), artist: t('newArtist'), event: t('newEvent') }[work.kind];
  const hint = work.mode === 'edit' ? t('notesHintEdit')
    : { painting: t('notesHintPainting'), artist: t('notesHintArtist'), event: t('notesHintEvent') }[work.kind];
  const full = work.photos.length >= LIMITS.photos;
  return (
    <div>
      <h1 className="font-serif-display text-3xl mb-6">{work.mode === 'edit' ? t('editing', { title: work.existing?.title || work.existing?.title_mn || '' }) : title}</h1>

      <h2 className="text-xs tracking-[0.2em] uppercase text-ink-muted font-body mb-2">{t('photos')}</h2>
      <p className="text-sm text-ink-soft mb-3">{t('photosHint', { max: LIMITS.photos })}</p>
      <div className="grid grid-cols-3 gap-2 mb-3">
        {work.photos.map((p, i) => (
          <div key={p.id} className="relative aspect-square bg-cream-dark">
            <img src={urls[i]} alt="" className="w-full h-full object-cover" />
            <button onClick={() => onRemove(p.id)} aria-label={t('remove')} className="absolute top-1 right-1 bg-ink/80 text-cream p-1.5">
              <X size={14} />
            </button>
            <span className="absolute bottom-1 left-1 bg-ink/80 text-cream text-[10px] px-1.5 font-body">{i + 1}</span>
          </div>
        ))}
        {busy === 'photos' && (
          <div className="aspect-square bg-cream-dark flex items-center justify-center"><Loader2 className="animate-spin text-ink-muted" /></div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 mb-8">
        <button disabled={full || !!busy} onClick={() => camera.current?.click()} className="flex items-center justify-center gap-2 py-3 border border-ink disabled:opacity-40">
          <Camera size={18} /> {t('takePhoto')}
        </button>
        <button disabled={full || !!busy} onClick={() => gallery.current?.click()} className="flex items-center justify-center gap-2 py-3 border border-ink disabled:opacity-40">
          <ImagePlus size={18} /> {t('fromGallery')}
        </button>
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (onFiles(e.target.files), (e.target.value = ''))} />
        <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => (onFiles(e.target.files), (e.target.value = ''))} />
      </div>

      <h2 className="text-xs tracking-[0.2em] uppercase text-ink-muted font-body mb-2">{t('notes')}</h2>
      <textarea value={work.notes} onChange={(e) => onNotes(e.target.value)} placeholder={hint} rows={5} maxLength={LIMITS.notesChars}
        className="w-full px-4 py-3 border border-line bg-white text-base" />

      <ActionBar>
        <button onClick={onCancel} className="px-4 py-3.5 text-sm text-ink-soft">{t('startOver')}</button>
        <button onClick={onPrepare} disabled={!!busy} className="flex-1 py-3.5 bg-ink text-cream font-body tracking-[0.1em] disabled:opacity-60 flex items-center justify-center gap-2">
          {busy === 'prepare' ? <><Loader2 size={18} className="animate-spin" /> {t('thinking')}</> : t('prepare')}
        </button>
      </ActionBar>
    </div>
  );
}

// ------------------------------------------------------------------ follow-up questions

function Questions({ t, uiLang, result, busy, onAnswer }: { t: T; uiLang: UiLang; result: PrepareResponse; busy: boolean; onAnswer: (a: Answer[]) => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);
  const text = (q: PrepareResponse['questions'][number]) => (uiLang === 'mn' ? q.question_mn || q.question_en : q.question_en || q.question_mn);
  const send = () => {
    if (result.questions.some((q) => !values[q.id]?.trim())) return setMissing(true);
    onAnswer(result.questions.map((q) => ({ id: q.id, question: `${q.question_en} / ${q.question_mn}`, answer: values[q.id].trim() })));
  };
  return (
    <div>
      <h1 className="font-serif-display text-3xl mb-1">{t('questionsTitle')}</h1>
      <p className="text-sm text-ink-soft mb-6">{t('questionsHint')}</p>
      <div className="space-y-6">
        {result.questions.map((q) => (
          <div key={q.id}>
            <p className="font-medium mb-2">{text(q)}</p>
            {q.options.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {q.options.map((o) => (
                  <button key={o} onClick={() => setValues({ ...values, [q.id]: o })}
                    className={`px-3 py-2 text-sm border ${values[q.id] === o ? 'bg-ink text-cream border-ink' : 'border-line bg-white'}`}>
                    {o}
                  </button>
                ))}
              </div>
            )}
            <input value={values[q.id] ?? ''} onChange={(e) => setValues({ ...values, [q.id]: e.target.value })} placeholder={t('yourAnswer')}
              className="w-full px-4 py-3 border border-line bg-white" />
          </div>
        ))}
      </div>
      {missing && <p className="text-sm text-accent mt-4">{t('answerAll')}</p>}
      <ActionBar>
        <button onClick={send} disabled={busy} className="flex-1 py-3.5 bg-ink text-cream font-body tracking-[0.1em] disabled:opacity-60 flex items-center justify-center gap-2">
          {busy ? <><Loader2 size={18} className="animate-spin" /> {t('thinking')}</> : t('continue')}
        </button>
      </ActionBar>
    </div>
  );
}

// ------------------------------------------------------------------ review

function Review({ t, uiLang, work, artists, exhibitions, busy, onFields, onRoles, onSubmit, onAgain }: {
  t: T; uiLang: UiLang; work: Work; artists: ItemSummary[]; exhibitions: ItemSummary[]; busy: boolean;
  onFields: (f: Fields) => void; onRoles: (r: PhotoRole[]) => void; onSubmit: () => void; onAgain: () => void;
}) {
  const urls = useObjectUrls(work.photos);
  const { lang, setLang } = useLanguage();
  const set = (id: string, v: Fields[string]) => onFields({ ...work.fields, [id]: v });
  const labelOf = (id: string) => {
    const d = FIELDS[work.kind].find((x) => x.id === id || x.mn === id);
    return d ? d.label[uiLang] : id;
  };

  // Photos for the preview: new main photo, else the current one; then extras.
  const current = work.result?.current ?? null;
  const mainNew = work.roles.findIndex((r) => r === 'main');
  const existingMain = work.existing?.image ?? '';
  const previewImages = [
    mainNew >= 0 ? urls[mainNew] : existingMain,
    ...((current?.photos as string[] | undefined) ?? []),
    ...urls.filter((_, i) => work.roles[i] === 'extra'),
  ].filter(Boolean);

  return (
    <div>
      <h1 className="font-serif-display text-3xl mb-1">{t('reviewTitle')}</h1>
      <p className="text-sm text-ink-soft mb-6">{t('reviewHint')}</p>
      {work.result && work.result.removed.length > 0 && (
        <p className="text-sm bg-cream-dark px-4 py-3 mb-6">{t('removedNote', { fields: work.result.removed.map(labelOf).join(', ') })}</p>
      )}

      {work.photos.length > 0 && (
        <div className="mb-8">
          <h2 className="text-xs tracking-[0.2em] uppercase text-ink-muted font-body mb-3">{t('photos')}</h2>
          <div className="space-y-2">
            {work.photos.map((p, i) => (
              <div key={p.id} className="flex items-center gap-3 bg-white border border-line p-2">
                <img src={urls[i]} alt="" className="w-14 h-14 object-cover" />
                <div className="flex flex-wrap gap-1">
                  {(['main', 'extra', 'ignore'] as PhotoRole[])
                    .filter((r) => !(work.kind === 'artist' && r === 'extra'))
                    .map((r) => (
                      <button key={r}
                        onClick={() => onRoles(work.roles.map((old, j) => (j === i ? r : r === 'main' && old === 'main' ? 'extra' : old)))}
                        className={`px-2.5 py-1.5 text-xs border ${work.roles[i] === r ? 'bg-ink text-cream border-ink' : 'border-line'}`}>
                        {t(r === 'main' ? 'roleMain' : r === 'extra' ? 'roleExtra' : 'roleIgnore')}
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-5 mb-10">
        {FIELDS[work.kind].map((d) => (
          <FieldEditor key={d.id} d={d} t={t} uiLang={uiLang} fields={work.fields} set={set} artists={artists} exhibitions={exhibitions} newArtist={work.newArtist} />
        ))}
      </div>

      <div className="border-t border-line pt-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xs tracking-[0.2em] uppercase text-ink-muted font-body">{t('preview')}</h2>
          <div className="flex">
            {(['mn', 'en'] as const).map((l) => (
              <button key={l} onClick={() => setLang(l)}
                className={`px-3 py-1.5 text-xs border ${lang === l ? 'bg-ink text-cream border-ink' : 'border-line'}`}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <Preview kind={work.kind} fields={work.fields} images={previewImages} artists={artists} newArtist={work.newArtist} />
      </div>

      <button onClick={onAgain} className="mt-10 text-sm text-ink-soft underline">{t('askAgain')}</button>

      <ActionBar>
        <button onClick={onSubmit} disabled={busy} className="flex-1 py-3.5 bg-accent text-cream font-body tracking-[0.1em] disabled:opacity-60 flex items-center justify-center gap-2">
          {busy ? <><Loader2 size={18} className="animate-spin" /> {t('sending')}</> : t('submit')}
        </button>
      </ActionBar>
    </div>
  );
}

function FieldEditor({ d, t, uiLang, fields, set, artists, exhibitions, newArtist }: {
  d: FieldDef; t: T; uiLang: UiLang; fields: Fields; set: (id: string, v: Fields[string]) => void; artists: ItemSummary[]; exhibitions: ItemSummary[]; newArtist: NewArtist | null;
}) {
  const label = d.label[uiLang];
  const box = 'w-full px-3 py-2.5 border border-line bg-white text-base';
  const input = (id: string) => {
    const v = fields[id];
    const common = { id: `f-${id}`, className: box };
    switch (d.type) {
      case 'text':
        return <textarea {...common} rows={4} value={(v as string) ?? ''} onChange={(e) => set(id, e.target.value || null)} />;
      case 'int':
        return <input {...common} inputMode="numeric" value={v ?? ''} onChange={(e) => set(id, e.target.value === '' ? null : Number(e.target.value.replace(/\D/g, '')))} />;
      case 'date':
        return <input {...common} type="date" value={(v as string) ?? ''} onChange={(e) => set(id, e.target.value || null)} />;
      case 'status':
        return (
          <select {...common} value={(v as string) ?? 'available'} onChange={(e) => set(id, e.target.value)}>
            <option value="available">{t('statusAvailable')}</option>
            <option value="reserved">{t('statusReserved')}</option>
            <option value="sold">{t('statusSold')}</option>
          </select>
        );
      case 'artist':
        return (
          <select {...common} value={(v as string) ?? ''} onChange={(e) => set(id, e.target.value || null)}>
            <option value="">{t('chooseArtist')}</option>
            {newArtist && <option value={(v as string) ?? ''}>{t('newArtistLabel', { name: newArtist.name })}</option>}
            {artists.map((a) => (
              <option key={a.id} value={a.id}>{uiLang === 'mn' ? a.title_mn || a.title : a.title || a.title_mn}</option>
            ))}
          </select>
        );
      case 'artists':
      case 'exhibitions': {
        const chosen = new Set((v as string[]) ?? []);
        const options = d.type === 'artists' ? artists : exhibitions;
        return (
          <div className="flex flex-wrap gap-2">
            {options.map((a) => (
              <button key={a.id} type="button"
                onClick={() => set(id, chosen.has(a.id) ? [...chosen].filter((x) => x !== a.id) : [...chosen, a.id])}
                className={`px-2.5 py-1.5 text-sm border ${chosen.has(a.id) ? 'bg-ink text-cream border-ink' : 'border-line bg-white'}`}>
                {uiLang === 'mn' ? a.title_mn || a.title : a.title || a.title_mn}
              </button>
            ))}
          </div>
        );
      }
      case 'list':
        return <textarea {...common} rows={3} value={((v as string[]) ?? []).join('\n')} onChange={(e) => set(id, e.target.value.split('\n'))} />;
      default:
        return <input {...common} value={(v as string) ?? ''} onChange={(e) => set(id, e.target.value || null)} />;
    }
  };
  return (
    <div>
      <label htmlFor={`f-${d.id}`} className="block text-xs tracking-[0.15em] uppercase text-ink-muted font-body mb-1.5">
        {label}{d.mn && ` · ${t('english')}`}
      </label>
      {input(d.id)}
      {d.mn && (
        <>
          <label htmlFor={`f-${d.mn}`} className="block text-xs tracking-[0.15em] uppercase text-ink-muted font-body mt-3 mb-1.5">
            {label} · {t('mongolian')}
          </label>
          {input(d.mn)}
        </>
      )}
      {d.hint && <p className="text-xs text-ink-muted mt-1">{d.hint[uiLang]}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ done

function Done({ t, done, onNew }: { t: T; done: SubmitResponse; onNew: () => void }) {
  return (
    <div className="text-center pt-10">
      <h1 className="font-serif-display text-4xl mb-3">{t('sent')}</h1>
      <p className="text-ink-soft mb-8">{t('sentHint')}</p>
      <div className="flex flex-col gap-3">
        <a href={done.prUrl} target="_blank" rel="noopener" className="py-3.5 border border-ink">{t('openPr')} #{done.prNumber}</a>
        {done.previewUrl && <a href={done.previewUrl} target="_blank" rel="noopener" className="py-3.5 border border-ink">{t('openPreview')}</a>}
        <button onClick={onNew} className="py-3.5 bg-ink text-cream">{t('startNew')}</button>
      </div>
    </div>
  );
}

function ActionBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed bottom-0 inset-x-0 z-20 bg-cream/95 backdrop-blur border-t border-line" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="max-w-xl mx-auto px-4 py-3 flex gap-3">{children}</div>
    </div>
  );
}
