import type { GalleryEvent, Painter, Painting, PaintingStatus } from '@/types';
import { EventCard, PainterCard, PaintingCard } from '@/components/Cards';
import { formatDateRange, priceLabel, timingKey } from '@/lib/data';
import { useLanguage } from '@/lib/i18n';
import type { Fields, ItemSummary, Kind, NewArtist } from './shared';

/*
  How the item will look on the site, drawn with the site's own components
  (cards) and styles; the page parts copy the layout of the site's pages.
*/

interface PreviewProps {
  kind: Kind;
  fields: Fields;
  /** Photo addresses in order: main first. */
  images: string[];
  artists: ItemSummary[];
  newArtist: NewArtist | null;
}

const s = (v: unknown) => (typeof v === 'string' ? v : '');
const n = (v: unknown) => (typeof v === 'number' ? v : null);

function pick(fields: Fields, id: string, lang: 'en' | 'mn'): string {
  const en = s(fields[id]);
  const mn = s(fields[`${id}_mn`]);
  return lang === 'mn' ? mn || en : en || mn;
}

function timing(start: string, end: string): GalleryEvent['timing'] {
  const today = new Date().toISOString().slice(0, 10);
  if (end && end < today) return 'past';
  if (start && start > today) return 'upcoming';
  return 'current';
}

export default function Preview({ kind, fields, images, artists, newArtist }: PreviewProps) {
  const { lang, t } = useLanguage();
  const main = images[0] ?? '';
  const noop = () => {};

  if (kind === 'painting') {
    const artist = artists.find((a) => a.id === fields.painter);
    const painterName = artist ? (lang === 'mn' ? artist.title_mn || artist.title : artist.title || artist.title_mn) : newArtist?.name ?? '';
    const p: Painting = {
      id: 'preview',
      slug: 'preview',
      painter_id: s(fields.painter),
      title: pick(fields, 'title', lang),
      image_url: main,
      images,
      year: n(fields.year),
      medium: pick(fields, 'medium', lang),
      width_cm: n(fields.width_cm),
      height_cm: n(fields.height_cm),
      price: n(fields.price) ?? 0,
      description: pick(fields, 'description', lang),
      status: (s(fields.status) || 'available') as PaintingStatus,
      frame: pick(fields, 'frame', lang),
      signature: pick(fields, 'signature', lang),
      authenticity: pick(fields, 'authenticity', lang),
    };
    const price = priceLabel(p, t('priceOnRequest'));
    const rows = (
      [
        [t('year'), p.year ? String(p.year) : ''],
        [t('medium'), p.medium],
        [t('dimensions'), p.width_cm && p.height_cm ? `${p.width_cm} × ${p.height_cm} cm` : ''],
        [t('frame'), p.frame],
        [t('signature'), p.signature],
        [t('authenticity'), p.authenticity],
        [t('price'), p.status === 'available' ? price : ''],
      ] as [string, string][]
    ).filter(([, v]) => v);
    return (
      <div className="space-y-10">
        <Section label="card">
          <div className="max-w-[280px]">
            <PaintingCard painting={p} painterName={painterName} onClick={noop} />
          </div>
        </Section>
        <Section label="page">
          {main && <img src={main} alt={p.title} className="w-full h-auto max-h-[60vh] object-contain bg-cream-dark mb-6" />}
          {painterName && <p className="text-xs tracking-[0.2em] uppercase text-accent mb-3 font-body">{painterName}</p>}
          <h1 className="font-serif-display text-4xl text-ink leading-tight mb-5">{p.title}</h1>
          <span
            className={`inline-block text-xs tracking-[0.15em] uppercase px-3 py-1 font-body mb-6 ${
              p.status === 'available' ? 'bg-accent/10 text-accent' : 'bg-ink/10 text-ink-muted'
            }`}
          >
            {t(p.status)}
          </span>
          <div className="border-t border-line">
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-3 border-b border-line">
                <span className="text-xs tracking-[0.15em] uppercase text-ink-muted font-body">{label}</span>
                <span className="text-ink text-sm text-right">{value}</span>
              </div>
            ))}
          </div>
          {p.description && (
            <div className="mt-6">
              <h3 className="text-xs tracking-[0.2em] uppercase text-ink-muted mb-3 font-body">{t('aboutThisWork')}</h3>
              <p className="text-ink-soft leading-relaxed whitespace-pre-line">{p.description}</p>
            </div>
          )}
        </Section>
      </div>
    );
  }

  if (kind === 'artist') {
    const listIn = (id: string) => ((lang === 'mn' && Array.isArray(fields[`${id}_mn`]) && (fields[`${id}_mn`] as string[]).length ? fields[`${id}_mn`] : fields[id]) as string[] | null) ?? [];
    const painter: Painter = {
      id: 'preview',
      slug: 'preview',
      name: pick(fields, 'name', lang),
      portrait_url: main,
      bio: pick(fields, 'bio', lang),
      statement: pick(fields, 'statement', lang),
      style: pick(fields, 'style', lang),
      education: listIn('education'),
      awards: listIn('awards'),
    };
    return (
      <div className="space-y-10">
        <Section label="card">
          <div className="max-w-[240px]">
            <PainterCard painter={painter} onClick={noop} />
          </div>
        </Section>
        <Section label="page">
          {painter.style && <p className="text-xs tracking-[0.2em] uppercase text-accent mb-3 font-body">{painter.style}</p>}
          <h1 className="font-serif-display text-4xl text-ink leading-tight mb-6">{painter.name}</h1>
          {painter.bio && <Block title={t('biography')} text={painter.bio} />}
          {painter.education.length > 0 && <Block title={t('education')} text={painter.education.join('\n')} />}
          {painter.awards.length > 0 && <Block title={t('awards')} text={painter.awards.join('\n')} />}
          {painter.statement && (
            <div className="pl-5 border-l-2 border-accent">
              <h3 className="text-xs tracking-[0.2em] uppercase text-ink-muted mb-3 font-body">{t('artistStatement')}</h3>
              <p className="font-serif-display text-xl text-ink italic leading-relaxed">"{painter.statement}"</p>
            </div>
          )}
        </Section>
      </div>
    );
  }

  const start = s(fields.start_date);
  const end = s(fields.end_date) || start;
  const when = timing(start, end);
  const title = pick(fields, 'title', lang);
  const location = pick(fields, 'location', lang);
  const description = pick(fields, 'description', lang);
  const names = ((fields.painters as string[] | null) ?? [])
    .map((id) => artists.find((a) => a.id === id))
    .filter(Boolean)
    .map((a) => (lang === 'mn' ? a!.title_mn || a!.title : a!.title || a!.title_mn));
  return (
    <div className="space-y-10">
      <Section label="card">
        <EventCard
          title={title}
          date={formatDateRange(start, end, 'short', lang)}
          location={location}
          description={description}
          coverUrl={main}
          timing={when}
          onClick={noop}
        />
      </Section>
      <Section label="page">
        <div className="relative h-64 -mx-5 overflow-hidden bg-cream-dark">
          {main && <img src={main} alt={title} className="w-full h-full object-cover" />}
          <div className="absolute inset-0 bg-gradient-to-b from-black/30 to-black/50" />
          <div className="absolute bottom-0 left-0 right-0 px-5 pb-6">
            <p className="text-xs tracking-[0.25em] uppercase text-cream/70 mb-2 font-body">
              {t('exhibition')} · {t(timingKey[when])}
            </p>
            <h1 className="font-serif-display text-3xl text-cream leading-tight">{title}</h1>
          </div>
        </div>
        <div className="grid gap-5 my-8 pb-6 border-b border-line">
          <Meta label={t('dates')} value={formatDateRange(start, end, 'long', lang)} />
          {location && <Meta label={t('location')} value={location} />}
          {names.length > 0 && <Meta label={t('featuredArtists')} value={names.join(', ')} />}
        </div>
        {description && <p className="text-lg text-ink-soft leading-relaxed whitespace-pre-line">{description}</p>}
        {images.length > 1 && (
          <div className="grid grid-cols-2 gap-3 mt-8">
            {images.slice(1).map((src) => (
              <img key={src} src={src} alt="" className="aspect-[16/10] w-full object-cover" />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function Section({ label, children }: { label: 'card' | 'page'; children: React.ReactNode }) {
  const { lang } = useLanguage();
  const text = label === 'card' ? (lang === 'mn' ? 'Жагсаалт дахь карт' : 'Card in lists') : lang === 'mn' ? 'Хуудас' : 'Its page';
  return (
    <section>
      <p className="text-[10px] tracking-[0.25em] uppercase text-ink-muted font-body border-b border-line pb-2 mb-5">{text}</p>
      {children}
    </section>
  );
}

function Block({ title, text }: { title: string; text: string }) {
  return (
    <div className="mb-6">
      <h3 className="text-xs tracking-[0.2em] uppercase text-ink-muted mb-2 font-body">{title}</h3>
      <p className="text-ink-soft leading-relaxed whitespace-pre-line">{text}</p>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs tracking-[0.2em] uppercase text-ink-muted mb-1 font-body">{label}</p>
      <p className="text-ink">{value}</p>
    </div>
  );
}
