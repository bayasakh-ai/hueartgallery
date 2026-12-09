#!/usr/bin/env node
/*
  Site labels: the fixed text on the site (buttons, headings, badges, form
  messages), editable in the admin under Site Settings > "Site labels /
  Сайтын бичвэр", in English and Mongolian.

    src/lib/labels-default.json  the built-in text, grouped (the source of truth
                                 for which labels exist; also the fallback when
                                 an admin box is left empty)
    content/labels.json          what the admin saves
    public/admin/config.yml      the admin form, between the BEGIN/END lines

  After adding, removing or moving a label in labels-default.json, run
    npm run sync:labels
  It rewrites the admin form and adds new labels to content/labels.json with
  their default text (text already edited there is kept).
  `npm run check:content` fails while the two are out of step.
*/
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
export const DEFAULTS_FILE = fileURLToPath(new URL('src/lib/labels-default.json', root));
export const CONTENT_FILE = fileURLToPath(new URL('content/labels.json', root));
export const CONFIG_FILE = fileURLToPath(new URL('public/admin/config.yml', root));
const BEGIN = '      # BEGIN site labels - made by `npm run sync:labels`, do not edit by hand';
const END = '      # END site labels';

// What each {placeholder} is replaced with, for the hint under the box.
const PLACEHOLDERS = {
  name: ['the gallery name', 'галерейн нэр'],
  n: ['a number', 'тоо'],
  total: ['the number of photos', 'зургийн тоо'],
  timing: ['Upcoming / On now / Ended', 'Удахгүй болох / Одоо болж буй / Дууссан'],
  email: ['the gallery email', 'галерейн имэйл'],
  title: ['the painting title', 'зургийн нэр'],
  painter: ["the artist's name", 'уран бүтээлчийн нэр'],
};

const q = (s) => JSON.stringify(s); // a JSON string is a valid YAML string

function hint(text) {
  const keys = [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))];
  if (!keys.length) return '';
  const en = keys.map((k) => `{${k}} = ${PLACEHOLDERS[k]?.[0] ?? k}`).join(', ');
  const mn = keys.map((k) => `{${k}} = ${PLACEHOLDERS[k]?.[1] ?? k}`).join(', ');
  return `Keep as is: ${en}. / Хэвээр үлдээнэ: ${mn}.`;
}

export function readDefaults() {
  return JSON.parse(readFileSync(DEFAULTS_FILE, 'utf8'));
}

/** The admin form for content/labels.json, as config.yml lines (BEGIN to END). */
export function configBlock(defaults = readDefaults()) {
  const L = [
    BEGIN,
    '      - name: "site_labels"',
    '        label: "Site labels / Сайтын бичвэр"',
    '        file: "content/labels.json"',
    '        format: "json"',
    '        description: "The fixed text on the site: menu, buttons, headings, badges, form messages. Leave a box empty to use the built-in text. / Сайтын тогтмол бичвэр: цэс, товч, гарчиг, төлөв, маягтын мэдэгдэл. Хоосон үлдээвэл үндсэн бичвэр харагдана."',
    '        fields:',
  ];
  for (const [group, { title, labels }] of Object.entries(defaults)) {
    L.push(`          - label: ${q(title)}`, `            name: ${q(group)}`, '            widget: "object"', '            collapsed: true', '            required: false', '            fields:');
    for (const [key, { en, mn }] of Object.entries(labels)) {
      const h = hint(en + mn);
      L.push(
        `              - label: ${q(`${en} / ${mn}`)}`,
        `                name: ${q(key)}`,
        '                widget: "object"',
        '                required: false',
        '                fields:',
        `                  - {label: "English / Англи", name: "en", widget: "string", required: false${h ? `, hint: ${q(h)}` : ''}}`,
        '                  - {label: "Mongolian / Монгол", name: "mn", widget: "string", required: false}',
      );
    }
  }
  L.push(END);
  return L.join('\n');
}

/** config.yml with the labels form replaced (or added at the end of Site Settings). */
export function syncedConfig(config, block = configBlock()) {
  const a = config.indexOf(BEGIN);
  const b = config.indexOf(END);
  if (a >= 0 && b > a) return config.slice(0, a) + block + config.slice(b + END.length);
  return config.replace(/\n*$/, '\n') + block + '\n';
}

/** Labels missing from content/labels.json, filled with their default text. */
export function syncedContent(content, defaults = readDefaults()) {
  const saved = {}; // by key, so text survives a label moving to another group
  for (const group of Object.values(content ?? {})) if (group && typeof group === 'object') Object.assign(saved, group);
  const out = {};
  for (const [group, { labels }] of Object.entries(defaults)) {
    out[group] = {};
    for (const [key, def] of Object.entries(labels)) out[group][key] = content?.[group]?.[key] ?? saved[key] ?? { ...def };
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const defaults = readDefaults();
  writeFileSync(CONFIG_FILE, syncedConfig(readFileSync(CONFIG_FILE, 'utf8'), configBlock(defaults)));
  let content = {};
  try {
    content = JSON.parse(readFileSync(CONTENT_FILE, 'utf8'));
  } catch {
    // no file yet
  }
  writeFileSync(CONTENT_FILE, JSON.stringify(syncedContent(content, defaults), null, 2) + '\n');
  console.log('Updated public/admin/config.yml and content/labels.json.');
}
