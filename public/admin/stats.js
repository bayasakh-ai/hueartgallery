/*
  Website visit statistics as a panel inside the admin ("📊 Статистик").
  The numbers come from GET /api/v1/stats (worker/stats.ts), which only
  answers when DecapBridge confirms the admin login sent along with the
  request (worker/admin-auth.ts). The login is the one Decap keeps in the
  browser ("gotrue.user"); nothing new is stored.
  The same statistics are also in the Hue Assistant (/assistant/?view=stats).
*/
(function () {
  var button = document.getElementById('hue-stats-link');
  if (!button) return;

  var panel = null;

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') node.textContent = attrs[k];
      else if (k === 'style') node.style.cssText = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) {
      if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString('en-US');
  }

  /** The admin's DecapBridge login, as Decap saved it. */
  function adminToken() {
    try {
      var user = JSON.parse(localStorage.getItem('gotrue.user') || 'null');
      var token = user && user.token;
      if (!token || !token.access_token) return { error: 'login' };
      if (token.expires_at && token.expires_at < Date.now()) return { error: 'expired' };
      return { token: token.access_token };
    } catch (e) {
      return { error: 'login' };
    }
  }

  function close() {
    if (panel) panel.remove();
    panel = null;
    document.removeEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (e.key === 'Escape') close();
  }

  function message(body, text) {
    body.innerHTML = '';
    body.appendChild(el('p', { class: 'hs-msg', text: text }));
    body.appendChild(
      el('p', { class: 'hs-msg' }, [
        el('a', { href: '/assistant/?view=stats', target: '_blank', rel: 'noopener', text: 'Статистикийг тусад нь нээх / Open the statistics page' }),
      ]),
    );
  }

  /** Page names from the site's data, for the "most visited" list. */
  function loadNames() {
    var names = { '/': 'Нүүр хуудас / Home', '/paintings': 'Уран зураг / Paintings', '/painters': 'Уран бүтээлчид / Artists', '/events': 'Үзэсгэлэн / Exhibitions', '/about': 'Бидний тухай / About' };
    var lists = [
      ['paintings', 'paintings', 'title'],
      ['painters', 'painters', 'name'],
      ['events', 'events', 'title'],
    ];
    return Promise.all(
      lists.map(function (l) {
        return fetch('/data/' + l[0] + '.json')
          .then(function (r) { return r.ok ? r.json() : {}; })
          .then(function (data) {
            (data[l[1]] || []).forEach(function (item) {
              var title = item[l[2] + '_mn'] || item[l[2]] || item.id;
              names['/' + l[0] + '/' + item.id] = title;
            });
          })
          .catch(function () {});
      }),
    ).then(function () { return names; });
  }

  function countryName(code) {
    try {
      return new Intl.DisplayNames(['mn', 'en'], { type: 'region' }).of(code) || code;
    } catch (e) {
      return code;
    }
  }

  function render(body, s, names) {
    body.innerHTML = '';
    var since = s.total.since ? s.total.since + '-аас хойш / since ' + s.total.since : 'Одоогоор хандалт алга / No visits yet';
    body.appendChild(el('p', { class: 'hs-note', text: since + ' · Күүки, IP хаяг хадгалахгүй / No cookies, no IP addresses stored' }));

    var cards = el('div', { class: 'hs-cards' });
    [
      ['Өнөөдөр / Today', s.today.views, s.today.visitors],
      ['7 хоног / 7 days', s.week.views, s.week.visitors],
      ['30 хоног / 30 days', s.month.views, s.month.visitors],
      ['Нийт / All time', s.total.views, null],
    ].forEach(function (c) {
      cards.appendChild(
        el('div', { class: 'hs-card' }, [
          el('div', { class: 'hs-label', text: c[0] }),
          el('div', { class: 'hs-big', text: fmt(c[1]) }),
          el('div', { class: 'hs-small', text: 'хуудас үзсэн / page views' }),
          c[2] === null ? null : el('div', { class: 'hs-visitors', text: fmt(c[2]) + ' зочин / visitors' }),
        ]),
      );
    });
    body.appendChild(cards);

    body.appendChild(el('h3', { class: 'hs-h', text: 'Сүүлийн 30 хоног / Last 30 days' }));
    var max = Math.max.apply(null, [1].concat(s.days.map(function (d) { return d.views; })));
    var chart = el('div', { class: 'hs-chart', role: 'img', 'aria-label': 'Daily visits, last 30 days' });
    s.days.forEach(function (d) {
      var col = el('div', { class: 'hs-col', title: d.day + ': ' + fmt(d.views) + ' page views, ' + fmt(d.visitors) + ' visitors' }, [
        el('div', { class: 'hs-bar hs-views', style: 'height:' + (d.views / max) * 100 + '%' }),
        el('div', { class: 'hs-bar hs-vis', style: 'height:' + (d.visitors / max) * 100 + '%' }),
      ]);
      chart.appendChild(col);
    });
    body.appendChild(chart);
    var short = function (day) { return Number(day.slice(5, 7)) + '/' + Number(day.slice(8, 10)); };
    body.appendChild(
      el('div', { class: 'hs-axis' }, [el('span', { text: short(s.days[0].day) }), el('span', { text: short(s.days[14].day) }), el('span', { text: short(s.days[29].day) })]),
    );
    body.appendChild(
      el('div', { class: 'hs-legend' }, [
        el('span', {}, [el('i', { class: 'hs-key hs-views' }), ' хуудас үзсэн / page views']),
        el('span', {}, [el('i', { class: 'hs-key hs-vis' }), ' зочин / visitors']),
      ]),
    );

    function list(title, rows, label) {
      body.appendChild(el('h3', { class: 'hs-h', text: title }));
      var ul = el('ul', { class: 'hs-list' });
      if (!rows.length) ul.appendChild(el('li', { text: 'Одоогоор алга / None yet' }));
      rows.forEach(function (r) {
        ul.appendChild(el('li', {}, [el('span', { class: 'hs-name', text: label(r) }), el('span', { class: 'hs-num', text: fmt(r.views) })]));
      });
      body.appendChild(ul);
    }
    list('Хамгийн их үзсэн хуудсууд (30 хоног) / Most visited pages (30 days)', s.pages, function (p) {
      var path = p.path;
      try { path = decodeURIComponent(p.path); } catch (e) {}
      return names[path] || names[p.path] || path;
    });
    list('Улс орон (30 хоног) / Countries (30 days)', s.countries, function (c) { return countryName(c.country); });
  }

  function load(body) {
    var login = adminToken();
    if (login.error === 'login') return message(body, 'Эхлээд админд нэвтэрнэ үү. / Please log in to the admin first.');
    if (login.error === 'expired') return message(body, 'Нэвтрэлтийн хугацаа дууссан: админ хуудсаа дахин ачаална уу. / Your admin login has expired: reload the admin page and try again.');
    body.innerHTML = '';
    body.appendChild(el('p', { class: 'hs-msg', text: 'Ачаалж байна… / Loading…' }));
    Promise.all([
      fetch('/api/v1/stats', { headers: { Authorization: 'Bearer ' + login.token } }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (r.status === 401) {
            throw new Error('Нэвтрэлтийн хугацаа дууссан: админ хуудсаа дахин ачаална уу. / Your admin login has expired: reload the admin page and try again.');
          }
          if (!r.ok) throw new Error(data.error || 'Error ' + r.status);
          return data;
        });
      }),
      loadNames(),
    ])
      .then(function (res) { render(body, res[0], res[1]); })
      .catch(function (err) { message(body, (err && err.message) || 'Something went wrong.'); });
  }

  function open(e) {
    if (e) e.preventDefault();
    if (panel) return;
    var body = el('div', { class: 'hs-body' });
    var refresh = el('button', { type: 'button', class: 'hs-btn', title: 'Шинэчлэх / Refresh', text: '↻' });
    var x = el('button', { type: 'button', class: 'hs-btn', title: 'Хаах / Close', 'aria-label': 'Close', text: '✕' });
    panel = el('div', { id: 'hue-stats-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Website visits' }, [
      el('div', { class: 'hs-box' }, [
        el('div', { class: 'hs-head' }, [el('h2', { text: 'Вэбсайтын хандалт / Website visits' }), el('div', {}, [refresh, x])]),
        body,
      ]),
    ]);
    panel.addEventListener('click', function (ev) { if (ev.target === panel) close(); });
    x.addEventListener('click', close);
    refresh.addEventListener('click', function () { load(body); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(panel);
    load(body);
  }

  button.addEventListener('click', open);
})();
