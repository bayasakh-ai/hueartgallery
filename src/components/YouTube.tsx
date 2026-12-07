import { useState } from 'react';
import { Play } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';

interface YouTubeProps {
  id: string;
  title: string;
  /** YouTube Shorts are vertical: 9:16 instead of 16:9. */
  vertical?: boolean;
}

/**
  A YouTube video that only loads when pressed: until then it's the video's
  preview picture with a play button. Keeps the page fast, and YouTube's
  privacy mode (youtube-nocookie.com) sets no cookies before playing.
*/
export default function YouTube({ id, title, vertical = false }: YouTubeProps) {
  const [playing, setPlaying] = useState(false);
  const { t } = useLanguage();
  const frame = `relative w-full overflow-hidden bg-ink ${vertical ? 'aspect-[9/16] max-w-sm mx-auto' : 'aspect-video'}`;

  if (playing) {
    return (
      <div className={frame}>
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 w-full h-full border-0"
        />
      </div>
    );
  }
  return (
    <button type="button" onClick={() => setPlaying(true)} className={`${frame} group block`} aria-label={`${t('playVideo')}: ${title}`}>
      <img
        src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
        alt=""
        loading="lazy"
        className="absolute inset-0 w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity duration-300"
      />
      <span className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex items-center justify-center w-20 h-20 rounded-full bg-cream/90 text-ink shadow-lg group-hover:scale-105 group-hover:bg-cream transition-transform duration-300">
          <Play size={30} className="ml-1" fill="currentColor" />
        </span>
      </span>
    </button>
  );
}
