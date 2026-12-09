/*
  "Site labels / Сайтын бичвэр" table (CMS widget "label_table").

  One table per group of labels: a row per label, the English and Mongolian
  boxes side by side. The rows and their built-in text come from the field's
  `labels` list in config.yml, which `npm run sync:labels` writes from
  src/lib/labels-default.json. The group is saved as
    { "<key>": { "en": "...", "mn": "..." }, ... }
  and an empty box means "use the built-in text".

  Plain JavaScript using Decap's globals (CMS, h, createClass), so it needs
  no build step.
*/
(function () {
  var T = {
    en: 'English / Англи',
    mn: 'Mongolian / Монгол',
    builtIn: 'Built-in / Үндсэн:',
    reset: 'Reset / Буцаах',
    changed: 'changed / өөрчилсөн',
    show: 'Show / Харах',
    hide: 'Hide / Нуух',
    emptyHelp: 'Empty box = built-in text. / Хоосон бол үндсэн бичвэр харагдана.',
  };

  function toJS(v) {
    return v && typeof v.toJS === 'function' ? v.toJS() : v;
  }
  function str(v) {
    return typeof v === 'string' ? v : '';
  }
  function css(s) {
    var o = {};
    s.split(';').forEach(function (d) {
      var i = d.indexOf(':');
      if (i < 0) return;
      var k = d.slice(0, i).trim().replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
      o[k] = d.slice(i + 1).trim();
    });
    return o;
  }

  var S = {
    box: 'font-family:inherit;font-size:14px;color:#333;',
    bar: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 8px;font-size:13px;color:#666;',
    toggle: 'border:1px solid #ccc;background:#fff;border-radius:4px;padding:4px 10px;cursor:pointer;font-size:13px;',
    grid: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border:1px solid #dfe3ea;border-radius:6px;overflow:hidden;background:#fff;',
    head: 'padding:8px 10px;background:#eef1f6;font-weight:600;font-size:12px;letter-spacing:.03em;text-transform:uppercase;color:#555;border-bottom:1px solid #dfe3ea;',
    cell: 'padding:8px 10px;border-bottom:1px solid #eef0f4;min-width:0;',
    cellAlt: 'background:#fafbfc;',
    sep: 'border-left:1px solid #eef0f4;',
    input: 'width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid #cfd5de;border-radius:4px;font:inherit;font-size:14px;background:#fff;color:#222;',
    inputChanged: 'border-color:#b8860b;background:#fffbf0;',
    note: 'display:flex;gap:6px;align-items:baseline;margin-top:4px;font-size:12px;color:#888;line-height:1.35;',
    noteText: 'min-width:0;overflow-wrap:anywhere;',
    reset: 'margin-left:auto;flex:none;border:none;background:none;color:#b8860b;cursor:pointer;font-size:12px;padding:0;text-decoration:underline;',
    hint: 'grid-column:1 / -1;padding:0 10px 8px;margin-top:-4px;font-size:12px;color:#888;border-bottom:1px solid #eef0f4;',
  };

  var LabelTable = createClass({
    getInitialState: function () {
      return { open: false };
    },
    rows: function () {
      var l = toJS(this.props.field.get('labels'));
      return Array.isArray(l) ? l : [];
    },
    saved: function () {
      var v = toJS(this.props.value);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    },
    set: function (key, lang, text) {
      var v = this.saved();
      var next = {};
      Object.keys(v).forEach(function (k) {
        var p = v[k] && typeof v[k] === 'object' ? v[k] : {};
        next[k] = { en: str(p.en), mn: str(p.mn) };
      });
      var row = next[key] || { en: '', mn: '' };
      row[lang] = text;
      next[key] = row;
      this.props.onChange(next);
    },
    // Text shown in a box: what is saved, or the built-in text if nothing is saved yet.
    current: function (saved, row, lang) {
      var p = saved[row.key];
      return p && typeof p === 'object' && typeof p[lang] === 'string' ? p[lang] : str(row[lang]);
    },
    isChanged: function (text, row, lang) {
      return text.trim() !== '' && text.trim() !== str(row[lang]);
    },
    cell: function (row, lang, alt) {
      var self = this;
      var text = this.current(this.saved(), row, lang);
      var changed = this.isChanged(text, row, lang);
      var style = Object.assign(css(S.cell), alt ? css(S.cellAlt) : {}, lang === 'mn' ? css(S.sep) : {});
      return h(
        'div',
        { key: row.key + '-' + lang, style: style },
        h('input', {
          type: 'text',
          value: text,
          placeholder: str(row[lang]),
          lang: lang === 'mn' ? 'mn' : 'en',
          'aria-label': (lang === 'en' ? T.en : T.mn) + ' - ' + str(row.en),
          style: Object.assign(css(S.input), changed ? css(S.inputChanged) : {}),
          onChange: function (e) { self.set(row.key, lang, e.target.value); },
        }),
        changed
          ? h(
              'div',
              { style: css(S.note) },
              h('span', { style: css(S.noteText) }, T.builtIn + ' ' + str(row[lang])),
              h('button', { type: 'button', style: css(S.reset), onClick: function () { self.set(row.key, lang, str(row[lang])); } }, T.reset),
            )
          : null,
      );
    },
    render: function () {
      var self = this;
      var rows = this.rows();
      var saved = this.saved();
      var changedCount = rows.filter(function (r) {
        return self.isChanged(self.current(saved, r, 'en'), r, 'en') || self.isChanged(self.current(saved, r, 'mn'), r, 'mn');
      }).length;
      var open = this.state.open;
      var children = [];
      if (open) {
        children.push(h('div', { key: 'h-en', style: css(S.head) }, T.en));
        children.push(h('div', { key: 'h-mn', style: Object.assign(css(S.head), css(S.sep)) }, T.mn));
        rows.forEach(function (row, i) {
          var alt = i % 2 === 1;
          children.push(self.cell(row, 'en', alt));
          children.push(self.cell(row, 'mn', alt));
          if (row.hint) children.push(h('div', { key: row.key + '-hint', style: Object.assign(css(S.hint), alt ? css(S.cellAlt) : {}) }, row.hint));
        });
      }
      return h(
        'div',
        { style: css(S.box), id: this.props.forID },
        h(
          'div',
          { style: css(S.bar) },
          h('button', { type: 'button', style: css(S.toggle), 'aria-expanded': open, onClick: function () { self.setState({ open: !open }); } }, (open ? '▾ ' + T.hide : '▸ ' + T.show) + ' (' + rows.length + ')'),
          changedCount ? h('span', null, changedCount + ' ' + T.changed) : null,
          open ? h('span', null, T.emptyHelp) : null,
        ),
        open ? h('div', { style: css(S.grid) }, children) : null,
      );
    },
  });

  // Right-hand preview: the group as a plain two-column table.
  var LabelTablePreview = createClass({
    render: function () {
      var l = toJS(this.props.field.get('labels'));
      var rows = Array.isArray(l) ? l : [];
      var v = toJS(this.props.value) || {};
      var pick = function (r, lang) {
        var p = v[r.key];
        var t = p && typeof p === 'object' ? str(p[lang]).trim() : '';
        return t || str(r[lang]);
      };
      return h(
        'table',
        { style: { borderCollapse: 'collapse', width: '100%', fontSize: '13px', marginBottom: '16px' } },
        h('tbody', null, rows.map(function (r) {
          return h(
            'tr',
            { key: r.key, style: { borderBottom: '1px solid #eee' } },
            h('td', { style: { padding: '3px 8px 3px 0', width: '50%' } }, pick(r, 'en')),
            h('td', { style: { padding: '3px 0' } }, pick(r, 'mn')),
          );
        })),
      );
    },
  });

  CMS.registerWidget('label_table', LabelTable, LabelTablePreview);
})();
