/*
  iPhone photos are saved as HEIC. Only Safari can show HEIC: Chrome, Firefox,
  Edge and Android show a blank or broken image instead. This script turns
  every .heic / .heif file in public/images/ into a .jpg, points the content
  files (content/**\/*.json) at the new .jpg, and deletes the HEIC original.

  Runs by itself after every admin save (.github/workflows/convert-heic.yml),
  or by hand:  npm run convert:heic
*/
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import convert from 'heic-convert';

const IMAGES = 'public/images';
const CONTENT = 'content';

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

const heics = existsSync(IMAGES) ? walk(IMAGES).filter((f) => /\.hei[cf]$/i.test(f)) : [];
if (!heics.length) {
  console.log('No HEIC photos to convert.');
  process.exit(0);
}

/** old file name -> new file name, e.g. img_1931.heic -> img_1931.jpg */
const renamed = new Map();
for (const file of heics) {
  const stem = file.slice(0, -extname(file).length);
  let target = `${stem}.jpg`;
  for (let n = 2; existsSync(target); n++) target = `${stem}-${n}.jpg`;
  const jpeg = await convert({ buffer: readFileSync(file), format: 'JPEG', quality: 0.9 });
  writeFileSync(target, Buffer.from(jpeg));
  unlinkSync(file);
  renamed.set(basename(file), basename(target));
  console.log(`${file} -> ${target} (${(statSync(target).size / 1048576).toFixed(1)} MB)`);
}

// Point the content at the new files. Image fields hold "/images/<name>" (or a bare name in old imports).
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let edited = 0;
for (const file of walk(CONTENT).filter((f) => f.endsWith('.json'))) {
  const text = readFileSync(file, 'utf8');
  let next = text;
  for (const [from, to] of renamed) {
    next = next.replace(new RegExp(`(["/])${escape(from)}"`, 'g'), `$1${to}"`);
  }
  if (next !== text) {
    writeFileSync(file, next);
    edited++;
    console.log(`updated ${file}`);
  }
}
console.log(`Converted ${renamed.size} HEIC photo(s), updated ${edited} content file(s).`);
