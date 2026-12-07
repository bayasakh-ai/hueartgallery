/*
  Floor plan editor for exhibitions (CMS field "Floor plan / Давхрын зураг").

  Staff upload any floor plan picture in the "image" box of the group, then
  drag the exhibition's paintings onto it here. Each pin is saved as
    { "painting": "<painting file name>", "x": 0.4215, "y": 0.3120 }
  where x and y are fractions of the picture's width and height from its
  top-left corner, so pins stay in place when the picture is shown at any
  size, and roughly in place if it is replaced by a better drawing of the
  same room. The mobile app reads them from /api/v1/exhibitions.json.

  Plain JavaScript using Decap's globals (CMS, h, createClass), so it needs
  no build step.
*/
(function () {
  var T = {
    noImage: 'Upload the floor plan picture in the box above first. / Эхлээд дээрх хэсэгт давхрын зургаа оруулна уу.',
    help: 'Drag a painting onto the plan, or tap it and then tap the plan. Drag a pin to move it; drag it off the plan to remove it. / Зургийг давхрын зураг дээр чирж тавина уу, эсвэл зургаа сонгоод давхрын зураг дээр дарна уу. Байршлыг чирж өөрчилнө, гадагш чирвэл устна.',
    toPlace: 'Not placed yet / Байршуулаагүй',
    placed: 'On the plan / Байршуулсан',
    none: 'No paintings are linked to this exhibition yet. / Энэ үзэсгэлэнд холбосон зураг алга.',
    showAll: 'Show all paintings / Бүх зургийг харуулах',
    remove: 'Remove / Хасах',
    selected: 'Now tap the plan where it hangs. / Одоо зураг өлгөгдсөн газар дээр дарна уу.',
    loading: 'Loading paintings… / Зургуудыг ачаалж байна…',
    missing: 'not found / олдсонгүй',
  };

  function toJS(v) {
    return v && typeof v.toJS === 'function' ? v.toJS() : v;
  }
  function round(n) {
    return Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;
  }
  function imgUrl(path) {
    var p = String(path || '').trim();
    if (!p) return '';
    if (/^(https?:)?\/\//i.test(p) || p.charAt(0) === '/') return p;
    return p.indexOf('/') >= 0 ? '/' + p : '/images/' + p;
  }

  // The published paintings (built by the site), loaded once.
  var paintingsPromise = null;
  function loadPaintings() {
    if (!paintingsPromise) {
      paintingsPromise = fetch('/data/paintings.json', { cache: 'no-cache' })
        .then(function (r) { return r.ok ? r.json() : { paintings: [] }; })
        .then(function (d) {
          return (d.paintings || []).map(function (p) {
            return {
              id: p.id,
              title: String(p.title || p.title_mn || p.id).trim(),
              image: imgUrl(p.image),
              exhibitions: Array.isArray(p.exhibitions) ? p.exhibitions : [],
            };
          });
        })
        .catch(function () { return []; });
    }
    return paintingsPromise;
  }

  var S = {
    box: 'font-family:inherit;font-size:14px;color:#333;',
    help: 'margin:0 0 10px;color:#666;font-size:13px;line-height:1.4;',
    plan: 'position:relative;user-select:none;-webkit-user-select:none;touch-action:none;border:1px solid #ddd;border-radius:4px;background:#f6f6f6;cursor:crosshair;',
    planImg: 'display:block;width:100%;height:auto;pointer-events:none;',
    pin: 'position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);background:#b8860b center/cover no-repeat;cursor:grab;touch-action:none;',
    pinNum: 'position:absolute;right:-8px;top:-8px;min-width:18px;height:18px;padding:0 3px;border-radius:9px;background:#222;color:#fff;font-size:11px;line-height:18px;text-align:center;pointer-events:none;',
    h: 'margin:14px 0 6px;font-weight:600;font-size:13px;',
    tray: 'display:flex;flex-wrap:wrap;gap:8px;',
    chip: 'display:flex;align-items:center;gap:6px;padding:4px 8px 4px 4px;border:1px solid #ccc;border-radius:20px;background:#fff;cursor:grab;touch-action:none;font-size:13px;max-width:100%;',
    chipSel: 'border-color:#b8860b;box-shadow:0 0 0 2px #b8860b55;',
    thumb: 'width:28px;height:28px;border-radius:50%;background:#ddd center/cover no-repeat;flex:none;',
    row: 'display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #eee;font-size:13px;',
    num: 'width:22px;text-align:right;color:#888;',
    btn: 'margin-left:auto;border:1px solid #ccc;background:#fff;border-radius:4px;padding:2px 8px;cursor:pointer;font-size:12px;',
    ghost: 'position:fixed;z-index:9999;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.5);background:#b8860b center/cover no-repeat;pointer-events:none;',
  };
  function css(s) {
    // "a:b;c:d" -> { a: 'b', c: 'd' } for React's style prop
    var out = {};
    s.split(';').forEach(function (rule) {
      var i = rule.indexOf(':');
      if (i < 0) return;
      var k = rule.slice(0, i).trim().replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
      if (k.indexOf('Webkit') === 0 || k.indexOf('webkit') === 0) k = 'Webkit' + k.slice(6);
      out[k] = rule.slice(i + 1).trim();
    });
    return out;
  }

  var FloorPlanPins = createClass({
    getInitialState: function () {
      return { paintings: null, showAll: false, selected: null, drag: null };
    },
    componentDidMount: function () {
      var self = this;
      loadPaintings().then(function (list) { self.setState({ paintings: list }); });
      this.onMove = this.onMove.bind(this);
      this.onUp = this.onUp.bind(this);
    },
    componentWillUnmount: function () {
      window.removeEventListener('pointermove', this.onMove);
      window.removeEventListener('pointerup', this.onUp);
    },

    pins: function () {
      var v = toJS(this.props.value);
      return Array.isArray(v) ? v.filter(function (p) { return p && p.painting; }) : [];
    },
    save: function (pins) {
      this.props.onChange(pins);
    },
    entryData: function (path) {
      var e = this.props.entry;
      return e ? toJS(e.getIn(['data'].concat(path))) : null;
    },
    imageUrl: function () {
      var path = this.entryData(['floor_plan', 'image']);
      if (!path) return '';
      // A picture picked but not saved yet comes through getAsset.
      var asset = this.props.getAsset ? this.props.getAsset(path) : null;
      return asset ? String(asset) : imgUrl(path);
    },
    candidates: function () {
      var all = this.state.paintings || [];
      if (this.state.showAll) return all;
      var slug = this.props.entry && this.props.entry.get('slug');
      var linked = this.entryData(['details', 'paintings']) || [];
      return all.filter(function (p) {
        return linked.indexOf(p.id) >= 0 || linked.indexOf(p.title) >= 0 || (slug && p.exhibitions.indexOf(slug) >= 0);
      });
    },
    byId: function (id) {
      var all = this.state.paintings || [];
      for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
      return null;
    },

    // Position on the plan (0..1), or null when outside it.
    planPoint: function (clientX, clientY) {
      var el = this.planEl;
      if (!el) return null;
      var r = el.getBoundingClientRect();
      var x = (clientX - r.left) / r.width;
      var y = (clientY - r.top) / r.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) return null;
      return { x: round(x), y: round(y) };
    },
    place: function (id, pt) {
      var pins = this.pins().filter(function (p) { return p.painting !== id; });
      if (pt) pins.push({ painting: id, x: pt.x, y: pt.y });
      this.save(pins);
    },

    startDrag: function (id, e) {
      e.preventDefault();
      e.stopPropagation();
      this.setState({ drag: { id: id, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY } });
      window.addEventListener('pointermove', this.onMove);
      window.addEventListener('pointerup', this.onUp);
    },
    onMove: function (e) {
      var d = this.state.drag;
      if (d) this.setState({ drag: Object.assign({}, d, { x: e.clientX, y: e.clientY }) });
    },
    onUp: function (e) {
      window.removeEventListener('pointermove', this.onMove);
      window.removeEventListener('pointerup', this.onUp);
      var d = this.state.drag;
      this.setState({ drag: null });
      if (!d) return;
      var moved = Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 6;
      var onPlan = this.pins().some(function (p) { return p.painting === d.id; });
      if (!moved) {
        // A tap: select it, then a tap on the plan places it.
        this.setState({ selected: this.state.selected === d.id ? null : d.id });
        return;
      }
      var pt = this.planPoint(e.clientX, e.clientY);
      if (pt || onPlan) this.place(d.id, pt); // dropped off the plan = removed
      this.setState({ selected: null });
    },
    onPlanClick: function (e) {
      if (!this.state.selected) return;
      var pt = this.planPoint(e.clientX, e.clientY);
      if (pt) this.place(this.state.selected, pt);
      this.setState({ selected: null });
    },

    thumb: function (p, style) {
      return h('span', { style: Object.assign(css(style), p && p.image ? { backgroundImage: 'url("' + p.image + '")' } : {}) });
    },

    render: function () {
      var self = this;
      var url = this.imageUrl();
      var pins = this.pins();
      var drag = this.state.drag;
      var placedIds = pins.map(function (p) { return p.painting; });

      if (!url) return h('div', { style: css(S.box) }, h('p', { style: css(S.help) }, T.noImage));

      var plan = h(
        'div',
        { style: css(S.plan), ref: function (el) { self.planEl = el; }, onClick: this.onPlanClick },
        h('img', { src: url, alt: '', style: css(S.planImg), draggable: false }),
        pins.map(function (pin, i) {
          var p = self.byId(pin.painting);
          var dragging = drag && drag.id === pin.painting;
          return h(
            'span',
            {
              key: pin.painting,
              title: p ? p.title : pin.painting,
              style: Object.assign(css(S.pin), p && p.image ? { backgroundImage: 'url("' + p.image + '")' } : {}, {
                left: pin.x * 100 + '%',
                top: pin.y * 100 + '%',
                opacity: dragging ? 0.3 : 1,
              }),
              onPointerDown: function (e) { self.startDrag(pin.painting, e); },
              onClick: function (e) { e.stopPropagation(); },
            },
            h('span', { style: css(S.pinNum) }, String(i + 1)),
          );
        }),
      );

      var tray;
      if (!this.state.paintings) tray = h('p', { style: css(S.help) }, T.loading);
      else {
        var waiting = this.candidates().filter(function (p) { return placedIds.indexOf(p.id) < 0; });
        tray = waiting.length
          ? h(
              'div',
              { style: css(S.tray) },
              waiting.map(function (p) {
                var sel = self.state.selected === p.id;
                return h(
                  'span',
                  { key: p.id, style: css(S.chip + (sel ? S.chipSel : '')), onPointerDown: function (e) { self.startDrag(p.id, e); } },
                  self.thumb(p, S.thumb),
                  p.title,
                );
              }),
            )
          : h('p', { style: css(S.help) }, this.candidates().length ? '—' : T.none);
      }

      return h(
        'div',
        { style: css(S.box) },
        h('p', { style: css(S.help) }, this.state.selected ? T.selected : T.help),
        plan,
        h('div', { style: css(S.h) }, T.toPlace),
        tray,
        h(
          'label',
          { style: Object.assign(css(S.help), { display: 'block', marginTop: '8px', cursor: 'pointer' }) },
          h('input', {
            type: 'checkbox',
            checked: this.state.showAll,
            onChange: function (e) { self.setState({ showAll: e.target.checked }); },
            style: { marginRight: '6px' },
          }),
          T.showAll,
        ),
        pins.length ? h('div', { style: css(S.h) }, T.placed + ' (' + pins.length + ')') : null,
        pins.map(function (pin, i) {
          var p = self.byId(pin.painting);
          return h(
            'div',
            { key: pin.painting, style: css(S.row) },
            h('span', { style: css(S.num) }, String(i + 1)),
            self.thumb(p, S.thumb),
            h('span', null, p ? p.title : pin.painting + ' (' + T.missing + ')'),
            h('button', { type: 'button', style: css(S.btn), onClick: function () { self.place(pin.painting, null); } }, T.remove),
          );
        }),
        drag && (Math.abs(drag.x - drag.sx) + Math.abs(drag.y - drag.sy) > 6)
          ? h('span', {
              style: Object.assign(css(S.ghost), { left: drag.x + 'px', top: drag.y + 'px' }, (function () {
                var p = self.byId(drag.id);
                return p && p.image ? { backgroundImage: 'url("' + p.image + '")' } : {};
              })()),
            })
          : null,
      );
    },
  });

  // Shown in the right-hand preview: just the number of pins.
  var FloorPlanPinsPreview = createClass({
    render: function () {
      var v = toJS(this.props.value);
      return h('span', null, (Array.isArray(v) ? v.length : 0) + ' / pins');
    },
  });

  CMS.registerWidget('floorplan_pins', FloorPlanPins, FloorPlanPinsPreview);
})();
