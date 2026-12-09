#!/usr/bin/env node
/*
  Checks the files in content/ for values the admin (Decap CMS) can't open.

  A field the admin shows as a list ("Add" rows, or a pick-several relation)
  must be saved as a JSON list: ["one", "two"]. If a file has plain text
  there instead ("one"), opening that item in the admin crashes with
  "TypeError: ... .map is not a function". Hand edits and old imports can
  leave such values; the admin itself always saves lists.

  Run: npm run check:content          (lists the problems)
       npm run check:content -- --fix (turns text into lists, one row per line)

  Keep LISTS and OBJECTS in step with public/admin/config.yml.

  It also checks that the "Site labels" admin form and content/labels.json
  match src/lib/labels-default.json (fix with `npm run sync:labels`).
*/
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readDefaults, configBlock, CONFIG_FILE, CONTENT_FILE } from './sync-labels.mjs';

// Folder collections: path inside each file -> must be a list
const LISTS = {
  'content/paintings': ['photos', 'exhibitions'],
  'content/artists': ['details.education', 'details.education_mn', 'details.awards', 'details.awards_mn'],
  'content/exhibitions': ['gallery_images', 'details.painters', 'details.paintings', 'floor_plan.pins'],
  'content/home.json': ['photos'],
  'content/site.json': ['home_photos', 'values', 'values_mn', 'special_days'],
};
// Groups ("More details" etc.) must be objects
const OBJECTS = {
  'content/paintings': ['size', 'details'],
  'content/artists': ['details'],
  'content/exhibitions': ['details', 'floor_plan'],
  'content/site.json': ['opening_hours', 'admission'],
};

// Site labels: each group, and each label in it, is an object ({en, mn})
const labelDefaults = readDefaults();
OBJECTS['content/labels.json'] = Object.keys(labelDefaults);

const fix = process.argv.includes('--fix');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function filesOf(target) {
  if (target.endsWith('.json')) return existsSync(target) ? [target] : [];
  return readdirSync(target).filter((f) => f.endsWith('.json')).sort().map((f) => join(target, f));
}

const problems = [];
for (const target of new Set([...Object.keys(LISTS), ...Object.keys(OBJECTS)])) {
  for (const file of filesOf(target)) {
    const raw = readFileSync(file, 'utf8');
    let data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      problems.push(`${file}: not valid JSON (${e.message})`);
      continue;
    }
    let changed = false;
    for (const path of OBJECTS[target] ?? []) {
      if (path in data && data[path] != null && !isObj(data[path])) problems.push(`${file}: "${path}" should be a group of fields, found ${JSON.stringify(data[path]).slice(0, 60)}`);
    }
    for (const path of LISTS[target] ?? []) {
      const keys = path.split('.');
      const last = keys.pop();
      const parent = keys.reduce((o, k) => (isObj(o) ? o[k] : undefined), data);
      if (!isObj(parent) || !(last in parent)) continue;
      const v = parent[last];
      if (v == null || Array.isArray(v)) continue;
      problems.push(`${file}: "${path}" should be a list, found ${JSON.stringify(v).slice(0, 60)}`);
      if (fix && typeof v === 'string') {
        parent[last] = v.split('\n').map((s) => s.trim()).filter(Boolean);
        changed = true;
      }
    }
    if (changed) writeFileSync(file, JSON.stringify(data, null, 2) + (raw.endsWith('\n') ? '\n' : ''));
  }
}

// Site labels in step with the built-in list
if (!readFileSync(CONFIG_FILE, 'utf8').includes(configBlock(labelDefaults))) {
  problems.push('public/admin/config.yml: the "Site labels" form is out of date. Run: npm run sync:labels');
}
if (existsSync(CONTENT_FILE)) {
  try {
    const saved = JSON.parse(readFileSync(CONTENT_FILE, 'utf8'));
    for (const [group, { labels }] of Object.entries(labelDefaults)) {
      for (const key of Object.keys(labels)) {
        const v = isObj(saved[group]) ? saved[group][key] : undefined;
        if (v === undefined) problems.push(`content/labels.json: "${group}.${key}" is missing. Run: npm run sync:labels`);
        else if (v !== null && !isObj(v)) problems.push(`content/labels.json: "${group}.${key}" should be a group of fields ({"en", "mn"}), found ${JSON.stringify(v).slice(0, 60)}`);
      }
    }
  } catch {
    // reported above as invalid JSON
  }
} else {
  problems.push('content/labels.json is missing. Run: npm run sync:labels');
}

if (problems.length === 0) {
  console.log('Content OK: every list field is a list, and the site labels are in step.');
} else {
  console.log(problems.join('\n'));
  if (fix) console.log(`\nFixed what could be turned into lists. Run again to check.`);
  process.exitCode = 1;
}
