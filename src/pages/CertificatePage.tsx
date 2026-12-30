import { useEffect, useState, type FormEvent } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { normalizeNumber, type VerifiedCertificate, type VerifyResponse } from '@/assistant/certificates-shared';
import Lightbox from '@/components/Lightbox';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useGallery } from '@/hooks/useGallery';
import { useLanguage, type Lang } from '@/lib/i18n';

/*
  Certificate check: the page the QR code on a printed certificate opens
  (/c/<code>). The buyer types the certificate number; the Worker
  (worker/certificates.ts) answers with the certificate only when the code
  and the number belong together.
*/

type Problem = Extract<VerifyResponse, { result: 'wrong' | 'locked' | 'unknown' }> | { result: 'error' };

/** Shows "2026-0147" while only digits are typed ("HUE-" stands in front of the box). */
function formatNumber(input: string): string {
  const digits = input.replace(/\D/g, '').slice(0, 10);
  return digits.length > 4 ? `${digits.slice(0, 4)}-${digits.slice(4)}` : digits;
}

const LANGS: { code: Lang; label: string }[] = [
  { code: 'mn', label: 'MN' },
  { code: 'en', label: 'ENG' },
];

export default function CertificatePage({ code }: { code: string }) {
  const { lang, setLang, t } = useLanguage();
  const { gallery } = useGallery();
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [certificate, setCertificate] = useState<VerifiedCertificate | null>(null);
  const [cancelled, setCancelled] = useState('');
  useDocumentTitle(`${t('certTitle')} - HUE Art Gallery`);

  // Not for search engines: the address holds the certificate's code.
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.append(meta);
    return () => meta.remove();
  }, []);

  const digits = (gallery?.site.phone ?? '').replace(/\D/g, '');
  const local = digits.length === 8;
  const phone = local ? `+976 ${digits.slice(0, 4)}-${digits.slice(4)}` : digits && `+${digits}`;
  const tel = `tel:+${local ? '976' : ''}${digits}`;

  const check = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    // An unfinished number is not worth one of the visitor's tries.
    if (!normalizeNumber(number)) return document.getElementById('certificate-number')?.focus();
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch('/api/v1/certificate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, number }),
      });
      const data = (await res.json()) as VerifyResponse;
      if (data.result === 'valid') setCertificate(data.certificate);
      else if (data.result === 'cancelled') setCancelled(data.number);
      else setProblem(data.result ? data : { result: 'error' });
      if (data.result === 'valid' || data.result === 'cancelled') window.scrollTo(0, 0);
    } catch {
      setProblem({ result: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const message = !problem
    ? ''
    : problem.result === 'wrong'
      ? t('certWrong')
      : problem.result === 'locked'
        ? t('certLocked', { n: problem.minutes })
        : problem.result === 'unknown'
          ? t('certUnknown')
          : t('certError');

  return (
    <div className="min-h-screen bg-cream text-ink font-body text-[15px] leading-normal font-normal">
      <div className="max-w-[480px] min-h-screen mx-auto flex flex-col">
        <header className="flex items-center justify-between px-6 py-3.5 border-b border-line">
          <a href="/">
            <img src="/images/header_logo.png" alt="HUE Art Gallery" className="h-12 w-auto" />
          </a>
          <div role="group" aria-label={t('language')} className="flex">
            {LANGS.map((l) => (
              <button
                key={l.code}
                onClick={() => setLang(l.code)}
                aria-pressed={lang === l.code}
                className={`min-w-[44px] min-h-[44px] text-[13px] font-medium underline-offset-4 ${lang === l.code ? 'underline' : 'text-ink-muted'}`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </header>

        {certificate ? (
          <Verified certificate={certificate} />
        ) : cancelled ? (
          <main className="flex-1 px-6 pt-12 pb-7">
            <span aria-hidden="true" className="flex w-11 h-11 items-center justify-center rounded-full bg-[#a52a1e] text-white text-2xl font-bold">!</span>
            <h1 className="mt-6 mb-3 text-[38px] leading-[1.1] font-medium">{t('certCancelled')}</h1>
            <p className="mb-6 text-ink-soft">{t('certCancelledText')}</p>
            <p className="text-[13px] text-ink-muted">{t('certNumber')}</p>
            <p className="mb-8 text-xl font-semibold">{cancelled}</p>
            {phone && (
              <a href={tel} className="flex items-center justify-center min-h-[52px] bg-ink text-cream text-base font-medium">
                {t('certCall')}
              </a>
            )}
          </main>
        ) : (
          <main className="flex-1 flex flex-col px-6 pt-12 pb-7">
            <h1 className="mb-3 text-[38px] leading-[1.1] font-medium">{t('certTitle')}</h1>
            <p className="mb-8 text-ink-soft">{t('certIntro')}</p>
            <form onSubmit={check} noValidate>
              <label htmlFor="certificate-number" className="block mb-2 text-[13px] text-ink-muted">
                {t('certNumber')}
              </label>
              <div
                className={`flex items-center h-[60px] px-4 bg-white border-[1.5px] text-[22px] font-medium focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink ${
                  problem ? 'border-[#a52a1e]' : 'border-[#a8998b]'
                }`}
              >
                <span className="mr-1 text-ink-muted">HUE-</span>
                <input
                  id="certificate-number"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="2026-0000"
                  value={number}
                  onChange={(e) => {
                    setNumber(formatNumber(e.target.value));
                    setProblem(null);
                  }}
                  aria-invalid={!!problem}
                  aria-describedby="certificate-message"
                  className="flex-1 min-w-0 h-14 bg-transparent font-medium outline-none placeholder:text-ink-muted/60"
                />
              </div>
              <div id="certificate-message" aria-live="polite" className="mt-3">
                {problem ? <p className="font-medium text-[#a52a1e]">{message}</p> : <p className="text-ink-soft">{t('certHint')}</p>}
                {problem?.result === 'wrong' && <p className="mt-1 text-ink-soft">{t('certTriesLeft', { n: problem.left })}</p>}
              </div>
              <button type="submit" disabled={busy} className="mt-7 w-full min-h-[52px] flex items-center justify-center bg-ink text-cream text-base font-medium">
                {busy ? <Loader2 size={20} className="animate-spin" aria-label={t('certCheck')} /> : t('certCheck')}
              </button>
            </form>
            {phone && (
              <p className="mt-auto pt-8 text-sm text-ink-soft">
                {t('certHelp')}
                <br />
                <a href={tel} className="font-medium text-accent underline">{phone}</a>
              </p>
            )}
          </main>
        )}
      </div>
    </div>
  );
}

function Verified({ certificate: c }: { certificate: VerifiedCertificate }) {
  const { lang, t } = useLanguage();
  const [photo, setPhoto] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const pick = (en: string, mn: string) => (lang === 'mn' ? mn || en : en || mn);
  const title = pick(c.title, c.title_mn);
  const rows: [string, string][] = (
    [
      [t('certArtwork'), title],
      [t('painters'), pick(c.artist, c.artist_mn)],
      [t('medium'), pick(c.medium, c.medium_mn)],
      [t('dimensions'), lang === 'mn' ? c.dimensions.replace(/cm\b/i, 'см') : c.dimensions],
      [t('year'), c.year],
      [t('certEdition'), c.edition === '1/1' ? t('certOriginal') : c.edition],
      [t('certBuyer'), c.buyer],
      [t('certIssued'), c.issued.replace(/-/g, '.')],
    ] as [string, string][]
  ).filter(([, value]) => value);

  return (
    <main className="px-6 pt-7 pb-9">
      <div className="flex items-center gap-3.5 mb-6">
        <span aria-hidden="true" className="flex-none flex w-11 h-11 items-center justify-center rounded-full bg-[#2f6b46] text-white">
          <Check size={26} strokeWidth={2.5} />
        </span>
        <div role="status">
          <h1 className="text-3xl leading-[1.1] font-semibold">{t('certVerified')}</h1>
          <p className="text-sm text-ink-soft">{t('certIssuedBy')}</p>
        </div>
      </div>

      {c.photos.length > 0 && (
        <>
          <button onClick={() => setViewer(photo)} aria-label={t('openGallery')} className="block w-full h-[440px] p-4 bg-cream-dark cursor-zoom-in">
            <img src={c.photos[photo]} alt={title} className="w-full h-full object-contain" />
          </button>
          {c.photos.length > 1 && (
            <div className="grid grid-cols-5 gap-2 mt-2">
              {c.photos.map((src, i) => (
                <button
                  key={src}
                  onClick={() => setPhoto(i)}
                  aria-label={`${title} ${i + 1}`}
                  aria-pressed={i === photo}
                  className={`h-[72px] border-2 bg-cream-dark ${i === photo ? 'border-accent' : 'border-transparent'}`}
                >
                  <img src={src} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </>
      )}

      <section className="mt-7 px-5 pt-6 pb-5 bg-white/70 border border-[#d9c6b3]">
        <h2 className="mb-1 text-center text-[25px] leading-[1.15] font-semibold">{t('certHeading')}</h2>
        <p className="mb-4 text-center font-semibold text-accent">{c.number}</p>
        <dl>
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2.5 border-t border-line">
              <dt className="flex-none text-ink-muted">{label}</dt>
              <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="pt-4 border-t border-line text-center text-sm text-ink-soft">
          <p className="font-semibold text-ink">{t('certDirector')}</p>
          <p>{t('certDirectorRole')}</p>
        </div>
      </section>

      {viewer !== null && <Lightbox images={c.photos} alt={title} start={viewer} onClose={() => setViewer(null)} />}
    </main>
  );
}
