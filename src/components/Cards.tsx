import type { EventTiming, Painter, Painting } from '@/types';
import { priceLabel, timingKey } from '@/lib/data';
import { useLanguage } from '@/lib/i18n';
import { useReveal } from '@/hooks/useReveal';

interface PainterCardProps {
  painter: Painter;
  availableCount?: number;
  onClick: () => void;
}

export function PainterCard({ painter, availableCount, onClick }: PainterCardProps) {
  const { ref, visible } = useReveal<HTMLDivElement>();
  const { t } = useLanguage();
  return (
    <div
      ref={ref}
      className={`reveal ${visible ? 'is-visible' : ''} group cursor-pointer`}
      onClick={onClick}
    >
      <div className="image-zoom aspect-[3/4] mb-6 bg-cream-dark">
        <img
          src={painter.portrait_url}
          alt={painter.name}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      </div>
      <h3 className="font-serif-display text-2xl text-ink mb-1 group-hover:text-accent transition-colors duration-300">
        {painter.name}
      </h3>
      {painter.style && <p className="text-sm text-ink-muted mb-2">{painter.style}</p>}
      {availableCount !== undefined && (
        <p className="text-xs tracking-[0.1em] uppercase text-ink-soft">
          {t(availableCount === 1 ? 'worksAvailableOne' : 'worksAvailableMany', { n: availableCount })}
        </p>
      )}
    </div>
  );
}

interface PaintingCardProps {
  painting: Painting;
  painterName?: string;
  onClick: () => void;
}

/**
  Gallery "red dot": a full dot for sold, a half-filled one for reserved
  (the sticker galleries put next to a work).
*/
export function StatusDot({ status, className = '' }: { status: 'sold' | 'reserved'; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block rounded-full border-2 border-sold ${status === 'sold' ? 'bg-sold' : 'bg-[linear-gradient(90deg,rgb(var(--rgb-sold))_50%,transparent_50%)]'} ${className}`}
    />
  );
}

export function PaintingCard({ painting, painterName, onClick }: PaintingCardProps) {
  const { ref, visible } = useReveal<HTMLDivElement>();
  const { t } = useLanguage();
  return (
    <div
      ref={ref}
      className={`reveal ${visible ? 'is-visible' : ''} group cursor-pointer`}
      onClick={onClick}
    >
      {/* Same frame for every card, but the whole painting is shown inside it (never cropped). */}
      <div className="image-zoom aspect-[4/5] mb-4 bg-cream-dark relative p-4">
        <img
          src={painting.image_url}
          alt={painting.title}
          className="w-full h-full object-contain"
          loading="lazy"
        />
        {/* In the frame's margin, never on the painting. */}
        {painting.status !== 'available' && (
          <StatusDot status={painting.status} className="absolute top-[3px] right-[3px] w-2.5 h-2.5" />
        )}
      </div>
      <h3 className="font-serif-display text-xl text-ink group-hover:text-accent transition-colors duration-300">
        {painting.title}
      </h3>
      {painterName && <p className="text-sm text-ink-muted mt-0.5">{painterName}</p>}
      <div className="flex items-baseline justify-between gap-3 mt-2">
        {/* Shortened with "…" if needed, so the price or status stays on this line. */}
        <p className="text-xs text-ink-soft min-w-0 truncate" title={[painting.year, painting.medium].filter(Boolean).join(' · ')}>
          {[painting.year, painting.medium].filter(Boolean).join(' · ')}
        </p>
        {painting.status === 'available' ? (
          <p className="shrink-0 whitespace-nowrap text-sm text-ink font-body font-medium">{priceLabel(painting, t('priceOnRequest'))}</p>
        ) : (
          <p className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-xs tracking-[0.12em] uppercase text-ink-muted font-body">
            <StatusDot status={painting.status} className="w-[7px] h-[7px] border" />
            {t(painting.status === 'reserved' ? 'reserved' : 'sold')}
          </p>
        )}
      </div>
    </div>
  );
}

interface EventCardProps {
  title: string;
  date: string;
  location: string;
  description: string;
  coverUrl: string;
  timing?: EventTiming;
  onClick: () => void;
}

export function EventCard({ title, date, location, description, coverUrl, timing, onClick }: EventCardProps) {
  const { ref, visible } = useReveal<HTMLDivElement>();
  const { t } = useLanguage();
  return (
    <div
      ref={ref}
      className={`reveal ${visible ? 'is-visible' : ''} group cursor-pointer`}
      onClick={onClick}
    >
      <div className="image-zoom aspect-[16/10] mb-6 bg-cream-dark">
        <img
          src={coverUrl}
          alt={title}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      </div>
      <div className="flex items-center gap-3 text-xs tracking-[0.15em] uppercase text-accent mb-3 font-body">
        <span>{date}</span>
        {timing && (
          <span
            className={`px-2.5 py-0.5 tracking-[0.12em] ${
              timing === 'past' ? 'bg-ink/10 text-ink-muted' : 'bg-accent/10 text-accent'
            }`}
          >
            {t(timingKey[timing])}
          </span>
        )}
      </div>
      <h3 className="font-serif-display text-2xl md:text-3xl text-ink mb-2 group-hover:text-accent transition-colors duration-300">
        {title}
      </h3>
      {location && <p className="text-sm text-ink-muted mb-3">{location}</p>}
      {description && <p className="text-sm text-ink-soft leading-relaxed line-clamp-2">{description}</p>}
    </div>
  );
}
