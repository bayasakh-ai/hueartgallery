import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, X } from 'lucide-react';
import { certificatesApi } from './certificates-api';
import type { CertificateLang, MadeCertificate } from './certificate-pdf';
import { qrPath } from './qr';
import { certificatePhoto, PhotoFormatError, toBase64 } from './photos';
import {
  CERT_LIMITS,
  type CertificateFields,
  type PhotoInput,
  type SaveRequest,
  type StaffCertificate,
  type StaffList,
} from './certificates-shared';

/*
  Certificates of authenticity (/admin/certificates/ and the assistant's
  ?view=certificates): make one for a sold painting, download it as a PDF to
  print, or only its QR code, and see, edit, cancel or
  reissue the ones made before. Every label is in both languages.
  Saved by worker/certificates.ts in a private database, not in the repository.
*/

const EMPTY: CertificateFields = {
  title: '', title_mn: '', artist: '', artist_mn: '', medium: '', medium_mn: '',
  dimensions: '', year: '', edition: '1/1', buyer: '', issued: '',
};

/** Mongolia's date today, as YYYY-MM-DD. */
const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

const both = (mn: string, en: string) => (mn && en && mn !== en ? `${mn} / ${en}` : mn || en);
const btn = 'min-h-[48px] px-5 inline-flex items-center justify-center gap-2 text-[15px] font-medium disabled:opacity-50';
const primary = `${btn} bg-ink text-cream`;
const secondary = `${btn} bg-white border border-ink`;
const input = 'w-full h-[46px] px-3 bg-white border border-[#a8998b] text-[15px]';

function Label({ mn, en }: { mn: string; en: string }) {
  return (
    <span className="block mb-1.5 text-sm font-medium">
      {mn} <span className="font-normal text-ink-muted">/ {en}</span>
    </span>
  );
}

export default function Certificates() {
  const [list, setList] = useState<StaffCertificate[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<StaffCertificate | null>(null);
  const [form, setForm] = useState<'new' | StaffCertificate | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setList((await certificatesApi<StaffList>('')).certificates);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const saved = (c: StaffCertificate) => {
    setForm(null);
    setOpen(c);
    setError('');
    window.scrollTo(0, 0);
    void load();
  };

  const act = async (c: StaffCertificate, action: 'cancel' | 'reissue') => {
    const question =
      action === 'cancel'
        ? `${c.number}: хүчингүй болгох уу? Буцаах боломжгүй.\nCancel this certificate? This can't be undone.`
        : `${c.number}: хүчингүй болгоод шинэ дугаар, шинэ QR кодтой олгох уу? Буцаах боломжгүй.\nCancel it and make a new one with a new number and QR code? This can't be undone.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      saved(await certificatesApi<StaffCertificate>(`/${c.id}/${action}`, {}));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const alert = error && (
    <div role="alert" className="mb-5 flex gap-3 px-4 py-3 text-sm border border-accent/40 bg-accent/10 text-accent">
      <span className="flex-1">{error}</span>
      <button onClick={() => setError('')} aria-label="Хаах / Close"><X size={16} /></button>
    </div>
  );

  if (form) {
    return (
      <>
        {alert}
        <CertificateForm key={form === 'new' ? 'new' : form.id} existing={form === 'new' ? null : form} onSaved={saved} onError={setError} onCancel={() => setForm(null)} />
      </>
    );
  }

  return (
    <div className="font-normal">
      {alert}
      {open && <Detail key={open.id} c={open} busy={busy} onEdit={() => setForm(open)} onAct={(a) => act(open, a)} onError={setError} onClose={() => setOpen(null)} />}

      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <h1 className="text-[30px] leading-[1.15] font-medium">Олгосон сертификатууд / Issued certificates</h1>
        <button onClick={() => { setError(''); setForm('new'); }} className={primary}>Шинэ / New</button>
      </div>
      {list === null ? (
        !error && <Loader2 className="animate-spin mx-auto text-ink-muted" />
      ) : list.length === 0 ? (
        <p className="py-6 border-t border-line text-ink-soft">Одоогоор сертификат алга. / No certificates yet.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-[15px]">
              <thead>
                <tr className="text-[13px] text-ink-muted">
                  {[['Дугаар', 'Number'], ['Бүтээл', 'Artwork'], ['Худалдан авагч', 'Buyer'], ['Огноо', 'Issued'], ['Төлөв', 'Status'], ['Шалгасан', 'Checks']].map(([mn, en]) => (
                    <th key={en} scope="col" className="pb-2.5 pr-4 font-medium leading-snug">{mn}<br />{en}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id} onClick={() => { setOpen(c); window.scrollTo(0, 0); }} className="cursor-pointer border-t border-line hover:bg-cream-dark">
                    <th scope="row" className="py-1 pr-4 whitespace-nowrap font-semibold">
                      <button className="min-h-[44px] underline underline-offset-4 decoration-line">{c.number}</button>
                    </th>
                    <td className="pr-4">{both(c.title_mn, c.title)}</td>
                    <td className="pr-4">{c.buyer}</td>
                    <td className="pr-4 whitespace-nowrap">{c.issued.replace(/-/g, '.')}</td>
                    <td className={`pr-4 font-medium ${c.cancelled ? 'text-[#a52a1e]' : 'text-[#2f6b46]'}`}>{c.cancelled ? 'Хүчингүй / Cancelled' : 'Хүчинтэй / Valid'}</td>
                    <td>{c.checks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-5 text-sm text-ink-soft">Мөр дээр дарж засах, хүчингүй болгох, дахин олгоно. / Open a row to edit, cancel or reissue.</p>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ one certificate, with its QR code

function download(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

function downloadPng(c: StaffCertificate) {
  const { path, size } = qrPath(c.code);
  const scale = Math.ceil(1200 / size); // whole pixels per module, so the edges stay sharp
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#000';
  ctx.fill(new Path2D(path));
  canvas.toBlob((blob) => blob && download(`${c.number}-QR.png`, blob), 'image/png');
}

function downloadSvg(c: StaffCertificate) {
  const { path, size } = qrPath(c.code);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="30mm" height="30mm" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path d="${path}"/></svg>`;
  download(`${c.number}-QR.svg`, new Blob([svg], { type: 'image/svg+xml' }));
}

const LANG_KEY = 'hue-certificate-lang';

/** The certificate as it will be printed, drawn from the same shapes as its PDF. */
function CertificatePreview({ made, label }: { made: MadeCertificate; label: string }) {
  return (
    <svg viewBox="0 0 620 877" role="img" aria-label={label} className="block w-full" style={{ fontFamily: `'${made.font}'`, fontKerning: 'none' }}>
      {made.shapes.map((s, i) => {
        switch (s.kind) {
          case 'text': return <text key={i} x={s.x} y={s.y} fontSize={s.size} fontWeight={s.weight} fill={s.color} style={{ whiteSpace: 'pre' }}>{s.text}</text>;
          case 'rect': return <rect key={i} x={s.x} y={s.y} width={s.width} height={s.height} fill={s.color} />;
          case 'image': return <image key={i} href={s.href} x={s.x} y={s.y} width={s.width} height={s.height} preserveAspectRatio="none" />;
          case 'line': return <path key={i} d={s.d} fill="none" stroke={s.color} strokeWidth={s.width} opacity={s.opacity} />;
          case 'fill': return <path key={i} d={s.d} transform={`translate(${s.x} ${s.y}) scale(${s.scale})`} shapeRendering="crispEdges" />;
        }
      })}
    </svg>
  );
}

function Detail({ c, busy, onEdit, onAct, onError, onClose }: {
  c: StaffCertificate; busy: boolean; onEdit: () => void; onAct: (a: 'cancel' | 'reissue') => void; onError: (m: string) => void; onClose: () => void;
}) {
  const [lang, setLang] = useState<CertificateLang>(() => (localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'mn'));
  const [withPhoto, setWithPhoto] = useState(true);
  const [made, setMade] = useState<(MadeCertificate & { url: string }) | null>(null);
  const [making, setMaking] = useState(true);

  // The PDF is made again whenever a choice changes; the preview shows that same PDF.
  useEffect(() => {
    if (c.cancelled) return;
    let current = true;
    let url = '';
    setMaking(true);
    import('./certificate-pdf')
      .then((m) => m.makeCertificate(c, lang, withPhoto))
      .then((result) => {
        if (!current) return;
        url = URL.createObjectURL(result.pdf);
        setMade({ ...result, url });
        setMaking(false);
      })
      .catch((e) => {
        if (!current) return;
        console.error(e);
        setMade(null);
        setMaking(false);
        onError('Сертификатын PDF үүсгэж чадсангүй. Хуудсаа дахин ачаалаад оролдоно уу. / The certificate PDF could not be made. Reload the page and try again.');
      });
    return () => {
      current = false;
      if (url) setTimeout(() => URL.revokeObjectURL(url), 60_000);
    };
  }, [c, lang, withPhoto, onError]);

  const chooseLang = (l: CertificateLang) => {
    setLang(l);
    localStorage.setItem(LANG_KEY, l);
  };
  return (
    <section className="relative flex flex-wrap items-start gap-8 mb-10 p-5 sm:p-7 bg-white border border-[#d9c6b3]">
      <button onClick={onClose} aria-label="Хаах / Close" className="absolute top-1 right-1 p-3"><X size={20} /></button>
      {!c.cancelled && (
        <div className="w-full sm:w-[340px] flex-none pt-8 sm:pt-0">
          <div className="relative aspect-[620/877] bg-white border border-line">
            {made && (
              <a href={made.url} target="_blank" rel="noreferrer" title="Томруулах / Enlarge" className={making ? 'opacity-40' : ''}>
                <CertificatePreview made={made} label={`Сертификат / Certificate ${c.number}`} />
              </a>
            )}
            {making && <Loader2 className="absolute inset-0 m-auto animate-spin text-ink-muted" />}
          </div>
          {made && <a href={made.url} target="_blank" rel="noreferrer" className="min-h-[44px] inline-flex items-center text-[15px] underline underline-offset-4">Томруулах / Enlarge</a>}
        </div>
      )}
      <div className="flex-1 basis-[300px] min-w-0">
        <h2 className="pr-8 text-[32px] leading-[1.15] font-medium">
          {c.cancelled ? 'Хүчингүй болсон / Cancelled' : 'Сертификат бэлэн / Certificate ready'}
        </h2>
        <p className="mt-2 text-xl font-semibold">{c.number}</p>
        <p className="mb-4">{[both(c.title_mn, c.title), both(c.artist_mn, c.artist), c.buyer].filter(Boolean).join(', ')}</p>
        {c.cancelled ? (
          c.replaced_by && <p className="text-ink-soft">Оронд нь олгосон / Replaced by: <strong>{c.replaced_by}</strong></p>
        ) : (
          <>
            <fieldset className="mb-3">
              <legend className="mb-1.5 text-sm font-medium">Сертификатын хэл <span className="font-normal text-ink-muted">/ Certificate language</span></legend>
              <div className="inline-flex border border-ink">
                {([['mn', 'Монгол'], ['en', 'English']] as const).map(([l, name]) => (
                  <button key={l} type="button" aria-pressed={lang === l} onClick={() => chooseLang(l)} className={`min-h-[44px] px-6 text-[15px] font-medium ${lang === l ? 'bg-ink text-cream' : 'bg-white'}`}>{name}</button>
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-2.5 min-h-[44px] mb-3 text-[15px]">
              <input type="checkbox" checked={withPhoto} onChange={(e) => setWithPhoto(e.target.checked)} className="w-5 h-5 accent-ink" />
              Бүтээлийн зурагтай / With a photo of the painting
            </label>
            <div className="flex flex-wrap gap-3">
              <button onClick={() => made && download(`${c.number}-${lang.toUpperCase()}.pdf`, made.pdf)} disabled={making || !made} className={primary}>
                PDF татах / Download PDF
              </button>
              <button onClick={() => downloadPng(c)} className={secondary}>QR татах / Download QR</button>
            </div>
            <div className="flex flex-wrap gap-x-6 mt-3 text-[15px]">
              <a href={`/c/${c.code}`} target="_blank" rel="noreferrer" className="min-h-[44px] inline-flex items-center underline underline-offset-4">Хуудсыг нээх / Open page</a>
              <button onClick={() => downloadSvg(c)} className="min-h-[44px] underline underline-offset-4">QR (SVG)</button>
              <button disabled={busy} onClick={onEdit} className="min-h-[44px] underline underline-offset-4">Засах / Edit</button>
              <button disabled={busy} onClick={() => onAct('reissue')} className="min-h-[44px] underline underline-offset-4">Дахин олгох / Reissue</button>
              <button disabled={busy} onClick={() => onAct('cancel')} className="min-h-[44px] underline underline-offset-4 text-[#a52a1e]">Хүчингүй болгох / Cancel certificate</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ new / edit

interface SitePainting {
  id: string;
  title?: string;
  title_mn?: string;
  painter?: string;
  image?: string;
  photos?: string[];
  size?: { year?: number | string; width_cm?: number; height_cm?: number };
  details?: { medium?: string; medium_mn?: string };
}
interface SitePainter {
  id: string;
  name?: string;
  name_mn?: string;
}
/** A photo in the form: already saved (blob null), or new. */
interface FormPhoto {
  id: string;
  src: string;
  blob: Blob | null;
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function CertificateForm({ existing, onSaved, onError, onCancel }: {
  existing: StaffCertificate | null; onSaved: (c: StaffCertificate) => void; onError: (m: string) => void; onCancel: () => void;
}) {
  const [paintings, setPaintings] = useState<SitePainting[]>([]);
  const [painters, setPainters] = useState<SitePainter[]>([]);
  const [chosen, setChosen] = useState(existing ? 'other' : '');
  const [details, setDetails] = useState(!!existing);
  const [fields, setFields] = useState<CertificateFields>(() => {
    if (!existing) return { ...EMPTY, issued: today() };
    return Object.fromEntries(Object.keys(EMPTY).map((k) => [k, existing[k as keyof CertificateFields]])) as unknown as CertificateFields;
  });
  const [photos, setPhotos] = useState<FormPhoto[]>(() => existing?.photos.map((src) => ({ id: src, src, blob: null })) ?? []);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const latest = useRef('');

  useEffect(() => {
    if (existing) return;
    const get = (file: string) => fetch(`/data/${file}.json`).then((r) => r.json());
    Promise.all([get('paintings'), get('painters')])
      .then(([p, a]) => {
        setPaintings(p.paintings ?? []);
        setPainters(a.painters ?? []);
      })
      .catch(() => onError('Уран зургийн жагсаалтыг ачаалж чадсангүй. / The list of paintings could not be loaded.'));
  }, [existing, onError]);

  const set = (patch: Partial<CertificateFields>) => setFields((f) => ({ ...f, ...patch }));
  const painterOf = (p: SitePainting) => painters.find((a) => a.id === p.painter);
  const sorted = [...paintings].sort((a, b) => text(a.title).localeCompare(text(b.title)));

  const addPhotos = async (sources: { name: string; blob: () => Promise<Blob> }[], isCurrent = () => true) => {
    setLoading(true);
    for (const s of sources) {
      try {
        const blob = await certificatePhoto(await s.blob(), s.name);
        if (!isCurrent()) return;
        setPhotos((list) => (list.length < CERT_LIMITS.maxPhotos ? [...list, { id: crypto.randomUUID(), src: URL.createObjectURL(blob), blob }] : list));
      } catch (e) {
        if (!isCurrent()) return;
        onError(
          e instanceof PhotoFormatError
            ? `${s.name}: энэ зургийг уншиж чадсангүй. JPEG зураг сонгоно уу. / This photo can't be read. Choose a JPEG.`
            : `${s.name}: ${(e as Error).message}`,
        );
      }
    }
    setLoading(false);
  };

  // Choosing a painting fills in its details and photos from the site.
  const choose = (id: string) => {
    onError('');
    setChosen(id);
    latest.current = id;
    setPhotos([]);
    setLoading(false);
    const p = paintings.find((x) => x.id === id);
    setDetails(id === 'other');
    const keep = { edition: fields.edition, buyer: fields.buyer, issued: fields.issued };
    if (!p) return setFields({ ...EMPTY, ...keep });
    const a = painterOf(p);
    setFields({
      ...keep,
      title: text(p.title),
      title_mn: text(p.title_mn),
      artist: text(a?.name),
      artist_mn: text(a?.name_mn),
      medium: text(p.details?.medium),
      medium_mn: text(p.details?.medium_mn),
      dimensions: p.size?.width_cm && p.size?.height_cm ? `${p.size.width_cm} × ${p.size.height_cm} cm` : '',
      year: p.size?.year ? String(p.size.year) : '',
    });
    const urls = [p.image, ...(p.photos ?? [])].filter((u): u is string => !!u).slice(0, CERT_LIMITS.maxPhotos);
    void addPhotos(
      urls.map((u) => ({
        name: u.split('/').pop() ?? u,
        blob: async () => {
          const res = await fetch(u);
          if (!res.ok) throw new Error(`Error ${res.status}`);
          return res.blob();
        },
      })),
      () => latest.current === id,
    );
  };

  const move = (i: number, by: number) =>
    setPhotos((list) => {
      const out = [...list];
      [out[i], out[i + by]] = [out[i + by], out[i]];
      return out;
    });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || loading) return;
    onError('');
    setSaving(true);
    try {
      const body: SaveRequest = {
        fields,
        photos: await Promise.all(photos.map(async (p): Promise<PhotoInput> => (p.blob ? { media_type: p.blob.type, data: await toBase64(p.blob) } : { url: p.src }))),
      };
      onSaved(await certificatesApi<StaffCertificate>(existing ? `/${existing.id}` : '', body));
    } catch (err) {
      onError((err as Error).message);
      window.scrollTo(0, 0);
      setSaving(false);
    }
  };

  const field = (k: keyof CertificateFields, mn: string, en: string, extra: { type?: string; required?: boolean } = {}): ReactNode => (
    <label className="block">
      <Label mn={mn} en={en} />
      <input value={fields[k]} onChange={(e) => set({ [k]: e.target.value })} maxLength={CERT_LIMITS.fieldChars} className={input} {...extra} />
    </label>
  );

  return (
    <form onSubmit={submit} className="font-normal">
      <h1 className="mb-6 text-[34px] leading-[1.15] font-medium">
        {existing ? `${existing.number}: засах / edit` : 'Шинэ сертификат / New certificate'}
      </h1>
      <div className="grid md:grid-cols-2 gap-10">
        <div className="min-w-0 space-y-[18px]">
          {!existing && (
            <label className="block">
              <Label mn="Уран зураг" en="Painting" />
              <select required value={chosen} onChange={(e) => choose(e.target.value)} className={input}>
                <option value="" disabled>Сонгох / Choose</option>
                <option value="other">Сайтад байхгүй бүтээл / Not on the site</option>
                {sorted.map((p) => (
                  <option key={p.id} value={p.id}>
                    {[both(text(p.title_mn), text(p.title)), text(painterOf(p)?.name_mn) || text(painterOf(p)?.name), p.size?.width_cm && p.size?.height_cm && `${p.size.width_cm} × ${p.size.height_cm}`].filter(Boolean).join(', ')}
                  </option>
                ))}
              </select>
            </label>
          )}
          {chosen && !details && (
            <div className="flex gap-4 p-4 bg-cream-dark text-sm">
              {photos[0] && <img src={photos[0].src} alt="" className="w-[60px] h-[120px] object-cover flex-none" />}
              <div className="min-w-0">
                <p className="text-[15px] font-semibold">{both(fields.title_mn, fields.title)}</p>
                <p>{both(fields.artist_mn, fields.artist)}</p>
                <p>{both(fields.medium_mn, fields.medium)}</p>
                <p>{[fields.dimensions, fields.year].filter(Boolean).join(', ')}</p>
                <p className="mt-1 text-ink-muted">Сайтаас автоматаар / Filled from the site</p>
                <button type="button" onClick={() => setDetails(true)} className="min-h-[44px] font-medium underline underline-offset-4">Засах / Edit details</button>
              </div>
            </div>
          )}
          {details && (
            <div className="grid sm:grid-cols-2 gap-[18px] p-4 bg-cream-dark">
              {field('title_mn', 'Нэр (монгол)', 'Title (Mongolian)')}
              {field('title', 'Нэр (англи)', 'Title (English)')}
              {field('artist_mn', 'Уран бүтээлч (монгол)', 'Artist (Mongolian)')}
              {field('artist', 'Уран бүтээлч (англи)', 'Artist (English)')}
              {field('medium_mn', 'Материал (монгол)', 'Medium (Mongolian)')}
              {field('medium', 'Материал (англи)', 'Medium (English)')}
              {field('dimensions', 'Хэмжээ', 'Dimensions')}
              {field('year', 'Он', 'Year')}
            </div>
          )}
          {field('buyer', 'Худалдан авагчийн нэр', 'Buyer name', { required: true })}
          <div className="grid grid-cols-2 gap-[18px]">
            {field('issued', 'Огноо', 'Date', { type: 'date', required: true })}
            {field('edition', 'Хувь', 'Edition')}
          </div>
        </div>

        <div className="min-w-0">
          <Label mn="Гэрэл зураг (3-5)" en="Photos (3 to 5)" />
          <div className="flex flex-wrap gap-2 mt-2">
            {photos.map((p, i) => (
              <div key={p.id} className="w-[104px]">
                <div className="relative h-[124px] bg-cream-dark">
                  <img src={p.src} alt={`Зураг / Photo ${i + 1}`} className="w-full h-full object-cover" />
                  <button type="button" onClick={() => setPhotos((l) => l.filter((x) => x.id !== p.id))} aria-label={`Хасах / Remove ${i + 1}`} className="absolute top-0 right-0 w-9 h-9 flex items-center justify-center bg-ink/80 text-cream">
                    <X size={16} />
                  </button>
                </div>
                <div className="flex justify-between">
                  <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Урагш / Move earlier ${i + 1}`} className="p-2 disabled:opacity-25"><ChevronLeft size={18} /></button>
                  <button type="button" disabled={i === photos.length - 1} onClick={() => move(i, 1)} aria-label={`Хойш / Move later ${i + 1}`} className="p-2 disabled:opacity-25"><ChevronRight size={18} /></button>
                </div>
              </div>
            ))}
            {loading && <div className="w-[104px] h-[124px] flex items-center justify-center bg-cream-dark"><Loader2 className="animate-spin text-ink-muted" /></div>}
          </div>
          <button type="button" disabled={loading || photos.length >= CERT_LIMITS.maxPhotos} onClick={() => picker.current?.click()} className={`${secondary} mt-2`}>
            <ImagePlus size={18} /> Зураг нэмэх / Add photo
          </button>
          <input
            ref={picker} type="file" accept="image/*" multiple hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              onError('');
              void addPhotos(files.slice(0, CERT_LIMITS.maxPhotos - photos.length).map((f) => ({ name: f.name, blob: async () => f })));
            }}
          />
          <p className="mt-2.5 text-sm text-ink-soft">
            Гарын үсэг, ар тал, ойрын зураг оруулаарай.
            <br />
            Include the signature, the back and a close-up.
          </p>
          <div className="mt-5 pt-5 border-t border-line">
            {!existing && <p className="mb-4 text-sm text-ink-muted">Дугаар автоматаар өгөгдөнө. / The number is given automatically.</p>}
            <button type="submit" disabled={saving || loading || !chosen || photos.length < CERT_LIMITS.minPhotos} className={`${primary} w-full`}>
              {saving && <Loader2 size={18} className="animate-spin" />}
              {existing ? 'Хадгалах / Save' : 'Сертификат үүсгэх / Create certificate'}
            </button>
            <button type="button" onClick={onCancel} disabled={saving} className="mt-2 w-full min-h-[44px] text-ink-soft">Болих / Back</button>
          </div>
        </div>
      </div>
    </form>
  );
}
