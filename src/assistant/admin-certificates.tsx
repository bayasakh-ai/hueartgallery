import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ChevronLeft } from 'lucide-react';
import Certificates from './Certificates';
import '../index.css';

// Certificates inside the admin (/admin/certificates/): the assistant's screen, with the admin's login.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className="min-h-screen bg-cream text-ink pb-32">
      <header className="sticky top-0 z-20 bg-cream/95 backdrop-blur border-b border-line">
        <div className="max-w-[1080px] mx-auto flex items-center gap-4 px-4 h-14">
          <a href="/admin/" className="-ml-2 pr-2 min-h-[44px] inline-flex items-center gap-1 text-[15px]"><ChevronLeft size={20} /> Админ / Admin</a>
          <span className="ml-auto hidden sm:block text-[15px] font-medium">Сертификат / Certificates</span>
        </div>
      </header>
      <main className="max-w-[1080px] mx-auto px-4 pt-8">
        <Certificates />
      </main>
    </div>
  </StrictMode>,
);
