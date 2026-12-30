import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFImage, type RGB } from 'pdf-lib';
import { qrPath } from '../qr';
import type { StaffCertificate } from '../certificates-shared';
import background from './background.svg?raw';
import regularUrl from './inter-regular.ttf?url';
import semiboldUrl from './inter-semibold.ttf?url';
import boldUrl from './inter-bold.ttf?url';

/*
  The printable certificate: one A4 page with the design, the details, a
  small photo of the painting (optional), the number and the QR code, in
  Mongolian or English. Everything drawn on the PDF is also returned as
  `shapes`, which CertificatePreview shows on screen: the preview is always
  what gets printed.
  Made in the browser. Text, pattern and QR code are vector, so they print
  sharp. This file is large, so it is only loaded when a PDF is made.

  Positions are in design units: the page is 620 x 877, from the top left.
*/

const W = 620;
const PT = 595.28 / W; // A4 is 595.28 x 841.89 points
const PAGE: [number, number] = [595.28, 841.89];
const LEFT = 56;
const RIGHT = 564;

const hex = (s: string): RGB => rgb(...([1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as [number, number, number]));
const INK = '#1c1816';
const SOFT = '#55483f';
const RUST = '#8a3d12';

// The details, and beside them the photo.
const ROWS_TOP = 328.6;
const ROW = 28;
const PHOTO = { width: 150, height: 161 };

const bytes = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Error ${res.status}`);
  return res.arrayBuffer();
};

/** A photo as JPEG (PDFs can't hold WebP), just large enough for sharp print. */
async function photoJpeg(url: string): Promise<{ data: ArrayBuffer; ratio: number }> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
  if (!blob) throw new Error('The photo could not be read.');
  return { data: await blob.arrayBuffer(), ratio: canvas.width / canvas.height };
}

/** Breaks text into lines no wider than `width` (a word that is too long on its own is cut). */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const fits = (s: string) => font.widthOfTextAtSize(s, size) <= width;
  const lines: string[] = [];
  let line = '';
  for (let word of text.split(' ')) {
    if (line && fits(`${line} ${word}`)) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    while (!fits(word)) {
      let n = word.length - 1;
      while (n > 1 && !fits(word.slice(0, n))) n--;
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    line = word;
  }
  return [...lines, line];
}

export type CertificateLang = 'mn' | 'en';

const FONT = 'Hue Certificate';
type Weight = 400 | 600 | 700;

/** Something drawn on the page, in design units. */
export type Shape =
  | { kind: 'text'; text: string; x: number; y: number; size: number; weight: Weight; color: string }
  | { kind: 'rect'; x: number; y: number; width: number; height: number; color: string }
  | { kind: 'image'; href: string; x: number; y: number; width: number; height: number }
  | { kind: 'line'; d: string; color: string; width: number; opacity: number }
  | { kind: 'fill'; d: string; x: number; y: number; scale: number };

export interface MadeCertificate {
  pdf: Blob;
  shapes: Shape[];
  font: string;
}

const LOGO = '/images/header_logo.png';

const WORDS = {
  en: {
    heading: 'CERTIFICATE OF AUTHENTICITY',
    intro: 'This is to certify that the artwork described below is an original piece created by the artist.',
    title: 'Artwork Title:',
    artist: 'Artist:',
    medium: 'Medium:',
    dimensions: 'Dimension:',
    year: 'Year:',
    edition: 'Edition:',
    original: 'Original, 1 of 1',
    closing: 'This artwork is hereby certified as authentic and is part of the artist’s official portfolio.',
    director: 'B.BATJIN',
    role: 'Director, HUE Art Gallery',
    footer: [
      'Art Space - HUE Art gallery | Khan-Uul district, Orgil Stadium Mahatma Gandhi street,',
      'NM tower, B block, 2nd floor, Ulaanbaatar, Mongolia',
      'Telephone: (+976)8888-4940 | Email: info@hueartgallery.mn',
    ],
  },
  mn: {
    heading: 'ЖИНХЭНЭ БҮТЭЭЛИЙН СЕРТИФИКАТ',
    intro: 'Доор дурдсан бүтээл нь уран бүтээлчийн туурвисан эх бүтээл болохыг үүгээр гэрчилж байна.',
    title: 'Бүтээлийн нэр:',
    artist: 'Уран бүтээлч:',
    medium: 'Материал:',
    dimensions: 'Хэмжээ:',
    year: 'Он:',
    edition: 'Хувь:',
    original: 'Эх бүтээл, 1/1',
    closing: 'Энэхүү бүтээл нь жинхэнэ болох нь баталгаажсан бөгөөд уран бүтээлчийн албан ёсны бүтээлийн санд багтсан болно.',
    director: 'Б.БАТЖИН',
    role: 'Захирал, HUE Арт Галерей',
    footer: [
      'HUE Арт Галерей | Хан-Уул дүүрэг, Төв цэнгэлдэх хүрээлэнгийн хойно,',
      'NM tower, Б блок, 2 давхар, Улаанбаатар, Монгол Улс',
      'Утас: (+976)8888-4940 | И-мэйл: info@hueartgallery.mn',
    ],
  },
} satisfies Record<CertificateLang, unknown>;

/** Fonts and logo: fetched once, and the fonts made available to the preview. */
let files: Promise<ArrayBuffer[]> | null = null;
function loadFiles(): Promise<ArrayBuffer[]> {
  files ??= Promise.all([regularUrl, semiboldUrl, boldUrl, LOGO].map(bytes))
    .then(async (all) => {
      await Promise.all(['400', '600', '700'].map(async (weight, i) => document.fonts.add(await new FontFace(FONT, all[i], { weight }).load())));
      return all;
    })
    .catch((e) => {
      files = null; // try again next time
      throw e;
    });
  return files;
}

export async function makeCertificate(c: StaffCertificate, lang: CertificateLang, withPhoto: boolean): Promise<MadeCertificate> {
  const w = WORDS[lang];
  const photoUrl = withPhoto ? c.photos[0] : undefined;
  const [[regularData, semiboldData, boldData, logoData], photo] = await Promise.all([loadFiles(), photoUrl ? photoJpeg(photoUrl) : null]);

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`${c.number} - ${w.heading}`);
  pdf.setAuthor('HUE Art Gallery');
  pdf.setLanguage(lang);
  const regular = await pdf.embedFont(regularData, { subset: true });
  const semibold = await pdf.embedFont(semiboldData, { subset: true });
  const bold = await pdf.embedFont(boldData, { subset: true });
  const page = pdf.addPage(PAGE);
  const shapes: Shape[] = [];

  /** Text whose line box (line height 1.5) starts at `top`. */
  const text = (s: string, x: number, top: number, size = 14, font = regular, color = INK) => {
    const y = top + size * 1.114;
    page.drawText(s, { x: x * PT, y: PAGE[1] - y * PT, size: size * PT, font, color: hex(color) });
    shapes.push({ kind: 'text', text: s, x, y, size, weight: font === bold ? 700 : font === semibold ? 600 : 400, color });
  };
  const textRight = (s: string, top: number, size: number, font = regular, color = INK) =>
    text(s, RIGHT - font.widthOfTextAtSize(s, size), top, size, font, color);
  const rect = (x: number, y: number, width: number, height: number, color: string) => {
    page.drawRectangle({ x: x * PT, y: PAGE[1] - (y + height) * PT, width: width * PT, height: height * PT, color: hex(color) });
    shapes.push({ kind: 'rect', x, y, width, height, color });
  };
  const picture = (image: PDFImage, href: string, x: number, y: number, width: number, height: number) => {
    page.drawImage(image, { x: x * PT, y: PAGE[1] - (y + height) * PT, width: width * PT, height: height * PT });
    shapes.push({ kind: 'image', href, x, y, width, height });
  };

  // Background pattern
  for (const [, d, stroke, width, opacity] of background.matchAll(/<path d="([^"]+)" fill="none" stroke="([^"]+)" stroke-width="([^"]+)" opacity="([^"]+)"/g)) {
    page.drawSvgPath(d, { x: 0, y: PAGE[1], scale: PT, borderColor: hex(stroke), borderWidth: Number(width), borderOpacity: Number(opacity) });
    shapes.push({ kind: 'line', d, color: stroke, width: Number(width) / PT, opacity: Number(opacity) });
  }

  const logo = await pdf.embedPng(logoData);
  const logoWidth = (100 * logo.width) / logo.height;
  picture(logo, LOGO, (W - logoWidth) / 2, 52, logoWidth, 100);

  const headingSize = Math.min(31, (31 * (RIGHT - LEFT)) / bold.widthOfTextAtSize(w.heading, 31));
  text(w.heading, LEFT, 180.5, headingSize, bold);
  rect(LEFT, 239.6, RIGHT - LEFT, 1, '#b5562a');
  wrap(w.intro, regular, 14, RIGHT - LEFT)
    .forEach((l, i) => text(l, LEFT, 260.6 + i * 21));

  let photoWidth = 0;
  if (photo && photoUrl) {
    const image = await pdf.embedJpg(photo.data);
    photoWidth = Math.min(PHOTO.width, PHOTO.height * photo.ratio);
    const height = photoWidth / photo.ratio;
    picture(image, photoUrl, RIGHT - photoWidth, ROWS_TOP, photoWidth, height);
  }

  // A detail missing in this language is shown in the other one.
  const pick = (en: string, mn: string) => (lang === 'mn' ? mn || en : en || mn);
  const rows: [string, string][] = [
    [w.title, pick(c.title, c.title_mn)],
    [w.artist, pick(c.artist, c.artist_mn)],
    [w.medium, pick(c.medium, c.medium_mn)],
    [w.dimensions, lang === 'mn' ? c.dimensions.replace(/cm\b/i, 'см') : c.dimensions],
    [w.year, c.year],
    [w.edition, c.edition === '1/1' ? w.original : c.edition],
  ];
  // The words directly after each label, as in the design. Details nobody filled in are left out.
  rows.filter(([, value]) => value).forEach(([label, value], i) => {
    const top = ROWS_TOP + i * ROW;
    text(label, LEFT, top);
    const x = LEFT + regular.widthOfTextAtSize(label, 14) + 8;
    const width = RIGHT - (photoWidth ? photoWidth + 20 : 0) - x;
    // Long text gets smaller, then goes on two lines.
    const size = Math.max(10.5, Math.min(14, (14 * width) / semibold.widthOfTextAtSize(value, 14)));
    let lines = wrap(value, semibold, size, width);
    let small = size;
    while (lines.length > 2 && small > 5) lines = wrap(value, semibold, (small -= 0.5), width);
    const step = small * 1.2;
    // Keep the middle of the text level with its label.
    const first = top + (14 - small) * 0.75 - ((lines.length - 1) * step) / 2;
    lines.forEach((l, j) => text(l, x, first + j * step, small, semibold));
  });

  wrap(w.closing, regular, 14, RIGHT - LEFT)
    .forEach((l, i) => text(l, LEFT, 515.6 + i * 21));

  rect(LEFT, 706.8, 200, 1, INK);
  text(w.director, LEFT, 717.8, 14, bold);
  text(w.role, LEFT, 738.8);

  textRight('Certificate No. / Сертификатын дугаар', 564.8, 11, regular, SOFT);
  textRight(c.number, 583.3, 20, bold);
  const { path, size } = qrPath(c.code);
  const qr = 116;
  rect(RIGHT - qr, 621.3, qr, qr, '#ffffff');
  page.drawSvgPath(path, { x: (RIGHT - qr) * PT, y: PAGE[1] - 621.3 * PT, scale: (qr * PT) / size, color: rgb(0, 0, 0) });
  shapes.push({ kind: 'fill', d: path, x: RIGHT - qr, y: 621.3, scale: qr / size });
  textRight('Scan to verify / Уншуулж шалгана уу', 743.3, 11, regular, SOFT);

  rect(LEFT, 779.8, RIGHT - LEFT, 2, RUST);
  w.footer.forEach((l, i) => text(l, LEFT, 793.8 + i * 15.75, 10.5));

  return { pdf: new Blob([(await pdf.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), shapes, font: FONT };
}
