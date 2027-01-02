/*
  Live previews for the CMS editor (right half). Each one copies the layout
  and Tailwind classes of the matching site component, so if the site's look
  changes, change it here too:
    paintings   -> Cards.tsx PaintingCard + pages/PaintingDetailPage.tsx
    artists     -> Cards.tsx PainterCard + pages/PainterDetailPage.tsx
    exhibitions -> Cards.tsx EventCard + pages/EventDetailPage.tsx
    home_header -> pages/HomePage.tsx hero
    site        -> pages/HomePage.tsx intro, pages/AboutPage.tsx, Footer.tsx
  Styles come from the site's own stylesheet (/admin/site.css, see
  vite.config.ts). Plain JavaScript using Decap's globals (CMS, h,
  createClass), so it needs no build step.
*/
(function () {
  // ---------- UI texts (copied from src/lib/i18n.tsx) ----------
  var STRINGS = {
    available: { en: 'Available', mn: 'Худалдаанд байгаа' },
    reserved: { en: 'Reserved', mn: 'Захиалгатай' },
    sold: { en: 'Sold', mn: 'Худалдаалагдсан' },
    priceOnRequest: { en: 'Price on request', mn: 'Үнийг лавлана уу' },
    year: { en: 'Year', mn: 'Он' },
    medium: { en: 'Medium', mn: 'Материал' },
    dimensions: { en: 'Dimensions', mn: 'Хэмжээ' },
    frame: { en: 'Frame', mn: 'Хүрээ' },
    signature: { en: 'Signature', mn: 'Гарын үсэг' },
    authenticity: { en: 'Authenticity', mn: 'Жинхэнэ эсэх' },
    price: { en: 'Price', mn: 'Үнэ' },
    aboutThisWork: { en: 'About this work', mn: 'Бүтээлийн тухай' },
    inquire: { en: 'Inquire about this work', mn: 'Энэ бүтээлийн талаар лавлах' },
    openGallery: { en: 'Click to enlarge', mn: 'Томруулж үзэх' },
    wallOpen: { en: 'View on your wall', mn: 'Ханандаа өлгөж үзэх' },
    biography: { en: 'Biography', mn: 'Намтар' },
    education: { en: 'Education', mn: 'Боловсрол' },
    artisticStyle: { en: 'Artistic Style', mn: 'Уран бүтээлийн хэв маяг' },
    awards: { en: 'Awards & Recognition', mn: 'Шагнал, өргөмжлөл' },
    artistStatement: { en: 'Artist Statement', mn: 'Уран бүтээлчийн үг' },
    exhibition: { en: 'Exhibition', mn: 'Үзэсгэлэн' },
    timingUpcoming: { en: 'Upcoming', mn: 'Удахгүй болох' },
    timingCurrent: { en: 'On now', mn: 'Одоо болж буй' },
    timingPast: { en: 'Ended', mn: 'Дууссан' },
    dates: { en: 'Dates', mn: 'Огноо' },
    location: { en: 'Location', mn: 'Байршил' },
    featuredArtists: { en: 'Featured Artists', mn: 'Онцлох уран бүтээлчид' },
    galleryEyebrow: { en: 'Gallery', mn: 'Галерей' },
    exhibitionViews: { en: 'Exhibition Views', mn: 'Үзэсгэлэнгийн зургууд' },
    film: { en: 'Film', mn: 'Бичлэг' },
    exhibitionVideo: { en: 'Exhibition Video', mn: 'Үзэсгэлэнгийн бичлэг' },
    viewCollection: { en: 'View Collection', mn: 'Цуглуулга үзэх' },
    exploreArtists: { en: 'Explore Artists', mn: 'Уран бүтээлчидтэй танилцах' },
    welcomeTo: { en: 'Welcome to {name}', mn: '{name}-д тавтай морил' },
    ourStory: { en: 'Our Story', mn: 'Бидний түүх' },
    about: { en: 'About Us', mn: 'Бидний тухай' },
    // Preview-only labels
    card: { en: 'Card in lists', mn: 'Жагсаалт дахь карт' },
    page: { en: 'Its page', mn: 'Хуудас' },
    homeIntro: { en: 'Home page: welcome', mn: 'Нүүр хуудас: танилцуулга' },
    aboutPage: { en: 'About page', mn: 'Бидний тухай хуудас' },
    footer: { en: 'Footer', mn: 'Хөл хэсэг' },
    slides: { en: 'Slides, in order', mn: 'Слайдууд, дарааллаар' },
    video: { en: 'Video', mn: 'Бичлэг' },
  };

  function tr(lang, key, vars) {
    var s = (STRINGS[key] || {})[lang] || key;
    Object.keys(vars || {}).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); });
    return s;
  }

  // ---------- data helpers (same rules as src/lib/data.ts) ----------
  function isObject(v) { return v && typeof v === 'object' && !Array.isArray(v); }
  function isEmpty(v) {
    return v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);
  }

  /** One language's view of an entry: "title" or "title_mn", the other language if empty; groups flattened. */
  function inLang(data, lang) {
    var out = {};
    Object.keys(data || {}).forEach(function (k) {
      var v = data[k];
      if (isObject(v)) {
        var inner = inLang(v, lang);
        Object.keys(inner).forEach(function (ik) { if (!(ik in out)) out[ik] = inner[ik]; });
        return;
      }
      if (/_mn$/.test(k)) return;
      var mn = data[k + '_mn'];
      out[k] = lang === 'mn' ? (isEmpty(mn) ? v : mn) : (isEmpty(v) ? mn : v);
    });
    Object.keys(data || {}).forEach(function (k) {
      var base = k.replace(/_mn$/, '');
      if (base !== k && !(base in data)) out[base] = data[k];
    });
    return out;
  }

  function text(v) { return typeof v === 'string' ? v.trim() : v == null ? '' : String(v); }
  function list(v) { return Array.isArray(v) ? v.map(text).filter(Boolean) : []; }
  function num(v) {
    if (v == null || v === '') return null;
    var n = Number(String(v).replace(/[^\d.-]/g, ''));
    return isFinite(n) ? n : null;
  }
  function dateText(v) {
    if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
    return text(v).slice(0, 10);
  }
  function paragraphs(s) {
    return text(s).split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean);
  }
  function formatPrice(n) { return n.toLocaleString('en-US') + ' ₮'; }

  function formatDate(iso, month, lang) {
    var d = new Date(iso + 'T00:00:00');
    if (isNaN(d.getTime())) return '';
    if (lang === 'mn') {
      var y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
      return month === 'long'
        ? y + ' оны ' + m + '-р сарын ' + day
        : y + '.' + String(m).padStart(2, '0') + '.' + String(day).padStart(2, '0');
    }
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: month, year: 'numeric' });
  }
  function formatDateRange(start, end, month, lang) {
    var a = formatDate(start, month, lang), b = formatDate(end, month, lang);
    return a && b && a !== b ? a + ' – ' + b : a || b;
  }
  function timingKey(start, end) {
    var today = new Date().toISOString().slice(0, 10);
    if (end && end < today) return 'timingPast';
    if (start && start > today) return 'timingUpcoming';
    return 'timingCurrent';
  }

  // ---------- the site's published data, for names of linked artists ----------
  var siteData = {};
  function loadData(name, done) {
    if (siteData[name]) return done(siteData[name]);
    fetch('/data/' + name + '.json', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { siteData[name] = d || {}; done(siteData[name]); })
      .catch(function () { done({}); });
  }
  function artistByKey(data, key, lang) {
    var found = ((data && data.painters) || []).filter(function (p) { return p.id === key; })[0];
    return found ? inLang(found, lang) : null;
  }

  // ---------- shared pieces ----------

  /** Wraps a preview: the EN / MN switch on top, then render(lang, data, img). */
  function previewTemplate(render, needs) {
    return createClass({
      getInitialState: function () { return { lang: 'en', loaded: {} }; },
      componentDidMount: function () {
        var self = this;
        (needs || []).forEach(function (name) {
          loadData(name, function (d) {
            var loaded = Object.assign({}, self.state.loaded);
            loaded[name] = d;
            self.setState({ loaded: loaded });
          });
        });
      },
      render: function () {
        var self = this;
        var lang = this.state.lang;
        var props = this.props;
        var data = props.entry.getIn(['data']).toJS();
        // Images picked in the editor (even not yet saved) come through getAsset.
        var img = function (path) {
          var p = text(path);
          if (!p) return '';
          var asset = props.getAsset(p);
          return asset ? String(asset) : p;
        };
        return h('div', { className: 'bg-cream min-h-screen' },
          h('div', { className: 'sticky top-0 z-50 flex items-center gap-2 px-6 py-3 bg-ink text-cream text-xs tracking-[0.15em] uppercase font-body' },
            h('span', { className: 'text-cream/60 mr-2' }, 'Preview / Урьдчилан харах'),
            ['en', 'mn'].map(function (l) {
              return h('button', {
                key: l,
                type: 'button',
                onClick: function () { self.setState({ lang: l }); },
                className: 'px-3 py-1 border ' + (l === lang ? 'bg-cream text-ink border-cream' : 'border-cream/40 text-cream hover:bg-cream/10'),
              }, l === 'en' ? 'EN' : 'MN');
            })
          ),
          render(lang, data, img, this.state.loaded, props)
        );
      },
    });
  }

  function sectionLabel(label) {
    return h('p', { className: 'px-6 pt-10 pb-4 text-[10px] tracking-[0.25em] uppercase text-ink-muted font-body border-b border-line mb-8' }, label);
  }

  function sectionTitle(eyebrow, title) {
    return h('div', { className: 'mb-12' },
      eyebrow && h('p', { className: 'text-xs tracking-[0.2em] uppercase text-accent mb-4 font-body' }, eyebrow),
      h('h2', { className: 'font-serif-display text-4xl md:text-5xl text-ink mb-4 leading-tight' }, title)
    );
  }

  function emptyImage(className) {
    return h('div', { className: (className || '') + ' bg-cream-dark' });
  }

  // ---------- Paintings ----------
  function paintingView(data, lang, img, painters) {
    var p = inLang(data, lang);
    var status = ['available', 'reserved', 'sold'].indexOf(text(p.status)) >= 0 ? text(p.status) : 'available';
    var image = img(p.image);
    var images = [image].concat(list(p.photos).map(img)).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    var painter = artistByKey(painters, text(p.painter), lang);
    // "Price display: Enquire for price" hides the price on the site.
    var price = text(p.price_display) === 'enquire' ? 0 : num(p.price) || 0;
    return {
      title: text(p.title),
      status: status,
      image: image,
      images: images,
      painterName: painter ? text(painter.name) : '',
      year: num(p.year),
      medium: text(p.medium),
      width: num(p.width_cm),
      height: num(p.height_cm),
      frame: text(p.frame),
      signature: text(p.signature),
      authenticity: text(p.authenticity),
      description: text(p.description),
      priceLabel: status !== 'available' ? '' : price > 0 ? formatPrice(price) : tr(lang, 'priceOnRequest'),
    };
  }

  // Gallery "red dot": full for sold, half-filled for reserved.
  function statusDot(status, className) {
    return h('span', {
      'aria-hidden': 'true',
      className: 'inline-block rounded-full border-2 border-sold ' +
        (status === 'sold' ? 'bg-sold' : 'bg-[linear-gradient(90deg,rgb(var(--rgb-sold))_50%,transparent_50%)]') + ' ' + className,
    });
  }

  function paintingCard(v, lang) {
    var info = [v.year, v.medium].filter(Boolean).join(' · ');
    return h('div', { className: 'group' },
      h('div', { className: 'image-zoom aspect-[4/5] mb-4 bg-cream-dark relative p-4' },
        v.image && h('img', { src: v.image, alt: v.title, className: 'w-full h-full object-contain' }),
        v.status !== 'available' && statusDot(v.status, 'absolute top-[3px] right-[3px] w-2.5 h-2.5')
      ),
      h('h3', { className: 'font-serif-display text-xl text-ink group-hover:text-accent transition-colors duration-300' }, v.title),
      v.painterName && h('p', { className: 'text-sm text-ink-muted mt-0.5' }, v.painterName),
      h('div', { className: 'flex items-baseline justify-between gap-3 mt-2' },
        h('p', { className: 'text-xs text-ink-soft min-w-0 truncate', title: info }, info),
        v.status === 'available'
          ? h('p', { className: 'shrink-0 whitespace-nowrap text-sm text-ink font-body font-medium' }, v.priceLabel)
          : h('p', { className: 'shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 text-xs tracking-[0.12em] uppercase text-ink-muted font-body' },
              statusDot(v.status, 'w-[7px] h-[7px] border'),
              tr(lang, v.status === 'reserved' ? 'reserved' : 'sold'))
      )
    );
  }

  var PaintingPhotos = createClass({
    getInitialState: function () { return { photo: 0 }; },
    render: function () {
      var self = this;
      var v = this.props.v;
      var current = v.images[this.state.photo] || v.image;
      return h('div', null,
        h('div', { className: 'group relative block w-full bg-cream-dark' },
          current
            ? h('img', { src: current, alt: v.title, className: 'w-full h-auto max-h-[70vh] object-contain' })
            : emptyImage('aspect-[4/5]'),
          h('span', { className: 'absolute bottom-4 right-4 inline-flex items-center gap-2 bg-ink/70 text-cream text-xs tracking-[0.1em] uppercase font-body px-3 py-2 opacity-80' },
            tr(this.props.lang, 'openGallery'))
        ),
        v.images.length > 1 && h('div', { className: 'mt-4 grid grid-cols-5 gap-3' },
          v.images.map(function (src, i) {
            return h('button', {
              key: src,
              type: 'button',
              onClick: function () { self.setState({ photo: i }); },
              className: 'aspect-square overflow-hidden bg-cream-dark transition-opacity duration-200 ' +
                (i === self.state.photo ? 'ring-2 ring-ink' : 'opacity-60 hover:opacity-100'),
            }, h('img', { src: src, alt: '', className: 'w-full h-full object-cover' }));
          })
        ),
        // Only works with a width and a height get the button (src/lib/wall.ts, canHang).
        v.width > 0 && v.height > 0 && h('div', { className: 'mt-4 w-full text-center px-8 py-3.5 text-xs tracking-[0.2em] uppercase font-body border border-ink text-ink' },
          tr(this.props.lang, 'wallOpen'))
      );
    },
  });

  function paintingPage(v, lang) {
    var rows = [
      [tr(lang, 'year'), v.year ? String(v.year) : ''],
      [tr(lang, 'medium'), v.medium],
      [tr(lang, 'dimensions'), v.width && v.height ? v.width + ' × ' + v.height + ' cm' : ''],
      [tr(lang, 'frame'), v.frame],
      [tr(lang, 'signature'), v.signature],
      [tr(lang, 'authenticity'), v.authenticity],
      [tr(lang, 'price'), v.status === 'available' ? v.priceLabel : ''],
    ].filter(function (r) { return r[1]; });
    return h('div', { className: 'px-6 md:px-10 lg:px-16 max-w-[1400px] mx-auto pb-12' },
      h('div', { className: 'grid md:grid-cols-2 gap-12 md:gap-16' },
        h('div', null, h(PaintingPhotos, { v: v, lang: lang })),
        h('div', null,
          v.painterName && h('p', { className: 'text-xs tracking-[0.2em] uppercase text-accent mb-4 font-body' }, v.painterName),
          h('h1', { className: 'font-serif-display text-4xl md:text-5xl text-ink leading-tight mb-6' }, v.title),
          h('div', { className: 'mb-8' },
            h('span', {
              className: 'inline-block text-xs tracking-[0.15em] uppercase px-3 py-1 font-body ' +
                (v.status === 'available' ? 'bg-accent/10 text-accent' : 'bg-ink/10 text-ink-muted'),
            }, tr(lang, v.status))
          ),
          h('div', { className: 'border-t border-line' },
            rows.map(function (r) {
              return h('div', { key: r[0], className: 'flex justify-between py-4 border-b border-line' },
                h('span', { className: 'text-xs tracking-[0.15em] uppercase text-ink-muted font-body' }, r[0]),
                h('span', { className: 'text-ink text-sm' }, r[1])
              );
            })
          ),
          v.description && h('div', { className: 'mt-8' },
            h('h3', { className: 'text-xs tracking-[0.2em] uppercase text-ink-muted mb-3 font-body' }, tr(lang, 'aboutThisWork')),
            h('p', { className: 'text-ink-soft leading-relaxed whitespace-pre-line' }, v.description)
          ),
          v.status === 'available' && h('div', { className: 'mt-10' },
            h('span', { className: 'inline-block px-8 py-3.5 text-xs tracking-[0.2em] uppercase font-body bg-ink text-cream' }, tr(lang, 'inquire'))
          )
        )
      )
    );
  }

  var PaintingPreview = previewTemplate(function (lang, data, img, loaded) {
    var v = paintingView(data, lang, img, loaded.painters);
    return h('div', null,
      sectionLabel(tr(lang, 'card')),
      h('div', { className: 'px-6 max-w-xs' }, paintingCard(v, lang)),
      sectionLabel(tr(lang, 'page')),
      paintingPage(v, lang)
    );
  }, ['painters']);

  // ---------- Artists ----------
  var ArtistPreview = previewTemplate(function (lang, data, img) {
    var p = inLang(data, lang);
    var name = text(p.name);
    var style = text(p.style);
    var bio = text(p.bio);
    var education = typeof p.education === 'string' ? p.education.split(/\n+/).map(text).filter(Boolean) : list(p.education);
    var statement = text(p.statement);
    var awards = list(p.awards);
    var photo = img(p.photo);
    var portrait = photo
      ? h('img', { src: photo, alt: name, className: 'w-full h-full object-cover' })
      : h('div', { className: 'w-full h-full flex items-center justify-center p-6 text-center text-xs text-ink-muted' },
          lang === 'mn' ? 'Зураг байхгүй бол түүний нэг бүтээл энд харагдана.' : 'No photo: one of their paintings is shown here.');
    var block = function (label, body) {
      return h('div', { className: 'mb-10' },
        h('h3', { className: 'text-xs tracking-[0.2em] uppercase text-ink-muted mb-2 font-body' }, label), body);
    };
    return h('div', null,
      sectionLabel(tr(lang, 'card')),
      h('div', { className: 'px-6 max-w-xs group' },
        h('div', { className: 'image-zoom aspect-[3/4] mb-6 bg-cream-dark' }, portrait),
        h('h3', { className: 'font-serif-display text-2xl text-ink mb-1' }, name),
        style && h('p', { className: 'text-sm text-ink-muted mb-2' }, style)
      ),
      sectionLabel(tr(lang, 'page')),
      h('div', { className: 'px-6 md:px-10 lg:px-16 max-w-[1400px] mx-auto pb-12' },
        h('div', { className: 'grid md:grid-cols-5 gap-12 md:gap-16' },
          h('div', { className: 'md:col-span-2' },
            h('div', { className: 'image-zoom aspect-[3/4] bg-cream-dark' }, portrait)),
          h('div', { className: 'md:col-span-3' },
            style && h('p', { className: 'text-xs tracking-[0.2em] uppercase text-accent mb-4 font-body' }, style),
            h('h1', { className: 'font-serif-display text-5xl md:text-6xl text-ink leading-tight mb-8' }, name),
            bio && block(tr(lang, 'biography'), h('p', { className: 'text-ink-soft leading-relaxed whitespace-pre-line' }, bio)),
            education.length > 0 && block(tr(lang, 'education'), h('ul', { className: 'space-y-1' },
              education.map(function (e, i) { return h('li', { key: i, className: 'text-ink-soft' }, e); }))),
            style && block(tr(lang, 'artisticStyle'), h('p', { className: 'text-ink-soft leading-relaxed' }, style)),
            awards.length > 0 && block(tr(lang, 'awards'), h('ul', { className: 'space-y-1' },
              awards.map(function (a, i) { return h('li', { key: i, className: 'text-ink-soft' }, a); }))),
            statement && h('div', { className: 'mb-10 pl-6 border-l-2 border-accent' },
              h('h3', { className: 'text-xs tracking-[0.2em] uppercase text-ink-muted mb-3 font-body' }, tr(lang, 'artistStatement')),
              h('p', { className: 'font-serif-display text-xl text-ink italic leading-relaxed' }, '"' + statement + '"'))
          )
        )
      )
    );
  });

  // ---------- Exhibitions ----------
  var ExhibitionPreview = previewTemplate(function (lang, data, img, loaded) {
    var e = inLang(data, lang);
    var title = text(e.title);
    var start = dateText(e.start_date);
    var end = dateText(e.end_date) || start;
    var timing = timingKey(start, end);
    var location = text(e.location);
    var description = text(e.description);
    var cover = img(e.cover);
    var photos = list(e.gallery_images).map(img);
    var video = img(e.video);
    var artists = list(e.painters)
      .map(function (k) { return artistByKey(loaded.painters, k, lang); })
      .filter(Boolean)
      .map(function (a) { return text(a.name); });

    return h('div', null,
      sectionLabel(tr(lang, 'card')),
      h('div', { className: 'px-6 max-w-xl group' },
        h('div', { className: 'image-zoom aspect-[16/10] mb-6 bg-cream-dark' },
          cover && h('img', { src: cover, alt: title, className: 'w-full h-full object-cover' })),
        h('div', { className: 'flex items-center gap-3 text-xs tracking-[0.15em] uppercase text-accent mb-3 font-body' },
          h('span', null, formatDateRange(start, end, 'short', lang)),
          h('span', {
            className: 'px-2.5 py-0.5 tracking-[0.12em] ' +
              (timing === 'timingPast' ? 'bg-ink/10 text-ink-muted' : 'bg-accent/10 text-accent'),
          }, tr(lang, timing))
        ),
        h('h3', { className: 'font-serif-display text-2xl md:text-3xl text-ink mb-2' }, title),
        location && h('p', { className: 'text-sm text-ink-muted mb-3' }, location),
        description && h('p', { className: 'text-sm text-ink-soft leading-relaxed line-clamp-2' }, description)
      ),
      sectionLabel(tr(lang, 'page')),
      h('div', { className: 'relative h-[60vh] w-full overflow-hidden bg-cream-dark' },
        cover && h('img', { src: cover, alt: title, className: 'w-full h-full object-cover' }),
        h('div', { className: 'absolute inset-0 bg-gradient-to-b from-black/30 to-black/50' }),
        h('div', { className: 'absolute bottom-0 left-0 right-0 px-6 md:px-10 lg:px-16 max-w-[1400px] mx-auto pb-12' },
          h('p', { className: 'text-xs tracking-[0.25em] uppercase text-cream/70 mb-4 font-body' },
            tr(lang, 'exhibition') + ' · ' + tr(lang, timing)),
          h('h1', { className: 'font-serif-display text-4xl md:text-5xl lg:text-6xl text-cream leading-tight max-w-3xl' }, title)
        )
      ),
      h('div', { className: 'px-6 md:px-10 lg:px-16 max-w-[1400px] mx-auto py-16' },
        h('div', { className: 'grid md:grid-cols-3 gap-8 mb-16 pb-12 border-b border-line' },
          h('div', null,
            h('p', { className: 'text-xs tracking-[0.2em] uppercase text-ink-muted mb-2 font-body' }, tr(lang, 'dates')),
            h('p', { className: 'text-ink' }, formatDateRange(start, end, 'long', lang))),
          location && h('div', null,
            h('p', { className: 'text-xs tracking-[0.2em] uppercase text-ink-muted mb-2 font-body' }, tr(lang, 'location')),
            h('p', { className: 'text-ink' }, location)),
          artists.length > 0 && h('div', null,
            h('p', { className: 'text-xs tracking-[0.2em] uppercase text-ink-muted mb-2 font-body' }, tr(lang, 'featuredArtists')),
            h('p', { className: 'text-ink' }, artists.join(', ')))
        ),
        description && h('div', { className: 'max-w-3xl mb-20' },
          h('p', { className: 'text-lg text-ink-soft leading-relaxed whitespace-pre-line' }, description)),
        photos.length > 0 && h('div', { className: 'mb-20' },
          sectionTitle(tr(lang, 'galleryEyebrow'), tr(lang, 'exhibitionViews')),
          h('div', { className: 'grid grid-cols-2 gap-4' },
            photos.map(function (src, i) {
              return h('div', { key: src + i, className: 'aspect-[16/10] bg-cream-dark overflow-hidden' },
                h('img', { src: src, alt: '', className: 'w-full h-full object-cover' }));
            }))
        ),
        video && h('div', { className: 'mb-20' },
          sectionTitle(tr(lang, 'film'), tr(lang, 'exhibitionVideo')),
          h('div', { className: 'aspect-video w-full bg-cream-dark' },
            h('video', { src: video, controls: true, muted: true, playsInline: true, className: 'w-full h-full object-cover' }))
        )
      )
    );
  }, ['painters']);

  // ---------- Home page header ----------
  var HomeHeaderPreview = previewTemplate(function (lang, data, img, loaded) {
    var hd = inLang(data, lang);
    var site = inLang(loaded.site || {}, lang);
    var photos = list(hd.photos).map(img);
    var video = img(hd.video);
    var slides = (video ? [{ video: video }] : []).concat(photos.map(function (src) { return { src: src }; }));
    var first = slides[0];
    return h('div', null,
      h('section', { className: 'relative h-[80vh] w-full overflow-hidden bg-ink' },
        first && (first.video
          ? h('video', { key: first.video, src: first.video, poster: photos[0], muted: true, autoPlay: true, loop: true, playsInline: true, className: 'absolute inset-0 w-full h-full object-cover' })
          : h('img', { src: first.src, alt: '', className: 'absolute inset-0 w-full h-full object-cover' })),
        h('div', { className: 'absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/40' }),
        h('div', { className: 'relative h-full flex flex-col justify-end pb-20 px-6 md:px-10 lg:px-16 max-w-[1400px] mx-auto' },
          h('div', { className: 'max-w-2xl' },
            h('p', { className: 'text-xs tracking-[0.25em] uppercase text-cream/80 mb-6 font-body' }, text(hd.eyebrow) || text(site.tagline)),
            h('h1', { className: 'font-serif-display text-5xl md:text-6xl lg:text-7xl text-cream leading-tight mb-6' }, text(hd.title) || text(site.name)),
            text(hd.text) && h('p', { className: 'text-cream/70 text-lg leading-relaxed max-w-xl mb-8 line-clamp-3' }, text(hd.text)),
            h('div', { className: 'flex flex-wrap gap-4' },
              h('span', { className: 'px-8 py-3.5 text-xs tracking-[0.2em] uppercase font-body bg-ink text-cream' }, tr(lang, 'viewCollection')),
              h('span', { className: 'px-8 py-3.5 text-xs tracking-[0.2em] uppercase font-body text-cream border border-cream/40' }, tr(lang, 'exploreArtists'))
            )
          )
        )
      ),
      slides.length > 1 && h('div', null,
        sectionLabel(tr(lang, 'slides')),
        h('div', { className: 'px-6 pb-12 grid grid-cols-4 gap-3' },
          slides.map(function (s, i) {
            return h('div', { key: i, className: 'relative aspect-[16/10] bg-cream-dark overflow-hidden' },
              s.video
                ? h('video', { src: s.video, poster: photos[0], muted: true, className: 'w-full h-full object-cover' })
                : h('img', { src: s.src, alt: '', className: 'w-full h-full object-cover' }),
              h('span', { className: 'absolute top-1 left-1 bg-ink/80 text-cream text-[10px] px-1.5 py-0.5 font-body' },
                (i + 1) + (s.video ? ' · ' + tr(lang, 'video') : '')));
          }))
      )
    );
  }, ['site']);

  // ---------- Site settings ----------
  var SitePreview = previewTemplate(function (lang, data, img) {
    var s = inLang(data, lang);
    var name = text(s.name) || 'Hue Art Gallery';
    var homeImages = [img(s.home_image)].concat(list(s.home_photos).map(img)).filter(Boolean);
    var story = paragraphs(s.about_text);
    var values = (Array.isArray(s.values) ? s.values : [])
      .filter(function (v) { return v && (text(v.title) || text(v.text)); });
    return h('div', null,
      sectionLabel(tr(lang, 'homeIntro')),
      h('section', { className: 'px-6 md:px-10 lg:px-16 max-w-[1400px] mx-auto pb-16' },
        h('div', { className: 'grid md:grid-cols-2 gap-12 md:gap-20 items-center' },
          h('div', null,
            h('p', { className: 'text-xs tracking-[0.2em] uppercase text-accent mb-4 font-body' }, tr(lang, 'welcomeTo', { name: name })),
            h('h2', { className: 'font-serif-display text-4xl md:text-5xl text-ink leading-tight mb-6' }, text(s.home_title)),
            paragraphs(s.home_text).map(function (p, i) {
              return h('p', { key: i, className: 'text-ink-soft leading-relaxed text-lg mb-4' }, p);
            })
          ),
          h('div', null,
            homeImages[0] ? h('img', { src: homeImages[0], alt: '', className: 'w-full aspect-[4/3] object-cover' }) : emptyImage('aspect-[4/3]'),
            homeImages.length > 1 && h('div', { className: 'mt-3 grid grid-cols-5 gap-2' },
              homeImages.map(function (src, i) {
                return h('img', { key: src + i, src: src, alt: '', className: 'aspect-square w-full object-cover' });
              }))
          )
        )
      ),
      sectionLabel(tr(lang, 'aboutPage')),
      h('div', { className: 'pb-16 px-6 md:px-10 lg:px-16 max-w-[1400px] mx-auto' },
        h('p', { className: 'text-xs tracking-[0.2em] uppercase text-accent mb-4 font-body' }, tr(lang, 'ourStory')),
        h('h1', { className: 'font-serif-display text-5xl md:text-6xl lg:text-7xl text-ink leading-tight' }, tr(lang, 'about')),
        h('p', { className: 'text-lg text-ink-soft mt-6 max-w-2xl leading-relaxed' }, text(s.about_description) || text(s.tagline))
      ),
      (story.length > 0 || text(s.about_title)) && h('div', { className: 'px-6 md:px-10 lg:px-16 max-w-[1400px] mx-auto pb-16' },
        h('div', { className: 'grid md:grid-cols-2 gap-12 md:gap-20 items-center' },
          h('div', { className: 'image-zoom aspect-[4/3]' },
            img(s.about_image) ? h('img', { src: img(s.about_image), alt: name, className: 'w-full h-full object-cover' }) : emptyImage('w-full h-full')),
          h('div', null,
            text(s.about_title) && h('h3', { className: 'font-serif-display text-3xl text-ink mb-6 leading-tight' }, text(s.about_title)),
            story.map(function (p, i) { return h('p', { key: i, className: 'text-ink-soft leading-relaxed mb-4' }, p); })
          )
        )
      ),
      values.length > 0 && h('div', { className: 'bg-cream-dark/50 py-16' },
        h('div', { className: 'px-6 md:px-10 lg:px-16 max-w-[1400px] mx-auto grid md:grid-cols-3 gap-12' },
          values.map(function (v, i) {
            return h('div', { key: i },
              text(v.label) && h('p', { className: 'text-xs tracking-[0.2em] uppercase text-accent mb-4 font-body' }, text(v.label)),
              text(v.title) && h('h3', { className: 'font-serif-display text-2xl text-ink mb-4' }, text(v.title)),
              text(v.text) && h('p', { className: 'text-ink-soft leading-relaxed text-sm' }, text(v.text)));
          }))
      ),
      sectionLabel(tr(lang, 'footer')),
      h('footer', { className: 'bg-ink text-cream/70 px-6 md:px-10 lg:px-16 py-12' },
        h('p', { className: 'font-serif-display text-3xl text-cream mb-3' }, name),
        h('p', { className: 'text-sm leading-relaxed max-w-md text-cream/60 mb-8' }, text(s.tagline)),
        h('div', { className: 'grid md:grid-cols-3 gap-8 text-sm' },
          h('div', { className: 'whitespace-pre-line' }, text(s.address)),
          h('div', null, text(s.email) && h('p', null, text(s.email)), text(s.phone) && h('p', null, text(s.phone))),
          h('div', { className: 'whitespace-pre-line' }, text(s.hours), text(s.hours_note) && h('p', { className: 'text-cream/50 mt-1' }, text(s.hours_note)))
        ),
        h('p', { className: 'mt-10 pt-6 border-t border-cream/10 text-xs' }, text(s.footer_text))
      )
    );
  });

  CMS.registerPreviewStyle('/admin/site.css');
  CMS.registerPreviewTemplate('paintings', PaintingPreview);
  CMS.registerPreviewTemplate('artists', ArtistPreview);
  CMS.registerPreviewTemplate('exhibitions', ExhibitionPreview);
  CMS.registerPreviewTemplate('home_header', HomeHeaderPreview);
  CMS.registerPreviewTemplate('site', SitePreview);
})();
