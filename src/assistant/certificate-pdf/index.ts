import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type RGB } from 'pdf-lib';
import { qrPath } from '../qr';
import type { StaffCertificate } from '../certificates-shared';
import background from './background.svg?raw';
import regularUrl from './inter-regular.ttf?url';
import semiboldUrl from './inter-semibold.ttf?url';
import boldUrl from './inter-bold.ttf?url';

/*
  The printable certificate: one A4 page with the design, the details, a
  small photo of the painting (optional), the number and the QR code.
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
const INK = hex('#1c1816');
const SOFT = hex('#55483f');
const RUST = hex('#8a3d12');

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

export async function certificatePdf(c: StaffCertificate, withPhoto: boolean): Promise<Blob> {
  const photoUrl = withPhoto ? c.photos[0] : undefined;
  const [regularData, semiboldData, boldData, logoData, photo] = await Promise.all([
    bytes(regularUrl),
    bytes(semiboldUrl),
    bytes(boldUrl),
    bytes('/images/header_logo.png'),
    photoUrl ? photoJpeg(photoUrl) : null,
  ]);

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`${c.number} - Certificate of Authenticity`);
  pdf.setAuthor('HUE Art Gallery');
  const regular = await pdf.embedFont(regularData, { subset: true });
  const semibold = await pdf.embedFont(semiboldData, { subset: true });
  const bold = await pdf.embedFont(boldData, { subset: true });
  const page = pdf.addPage(PAGE);

  /** Text whose line box (line height 1.5) starts at `top`. */
  const text = (s: string, x: number, top: number, size = 14, font = regular, color = INK) =>
    page.drawText(s, { x: x * PT, y: PAGE[1] - (top + size * 1.114) * PT, size: size * PT, font, color });
  const textRight = (s: string, top: number, size: number, font = regular, color = INK) =>
    text(s, RIGHT - font.widthOfTextAtSize(s, size), top, size, font, color);
  const line = (top: number, height: number, width: number, color: RGB) =>
    page.drawRectangle({ x: LEFT * PT, y: PAGE[1] - (top + height) * PT, width: width * PT, height: height * PT, color });

  // Background pattern
  for (const [, d, stroke, width, opacity] of background.matchAll(/<path d="([^"]+)" fill="none" stroke="([^"]+)" stroke-width="([^"]+)" opacity="([^"]+)"/g)) {
    page.drawSvgPath(d, { x: 0, y: PAGE[1], scale: PT, borderColor: hex(stroke), borderWidth: Number(width), borderOpacity: Number(opacity) });
  }

  const logo = await pdf.embedPng(logoData);
  const logoWidth = (100 * logo.width) / logo.height;
  page.drawImage(logo, { x: ((W - logoWidth) / 2) * PT, y: PAGE[1] - 152 * PT, width: logoWidth * PT, height: 100 * PT });

  const heading = 'CERTIFICATE OF AUTHENTICITY';
  const headingSize = Math.min(31, (31 * (RIGHT - LEFT)) / bold.widthOfTextAtSize(heading, 31));
  text(heading, LEFT, 180.5, headingSize, bold);
  line(239.6, 1, RIGHT - LEFT, hex('#b5562a'));
  wrap('This is to certify that the artwork described below is an original piece created by the artist.', regular, 14, RIGHT - LEFT)
    .forEach((l, i) => text(l, LEFT, 260.6 + i * 21));

  let photoWidth = 0;
  if (photo) {
    const image = await pdf.embedJpg(photo.data);
    photoWidth = Math.min(PHOTO.width, PHOTO.height * photo.ratio);
    const height = photoWidth / photo.ratio;
    page.drawImage(image, { x: (RIGHT - photoWidth) * PT, y: PAGE[1] - (ROWS_TOP + height) * PT, width: photoWidth * PT, height: height * PT });
  }

  const rows: [string, string][] = [
    ['Artwork Title:', c.title || c.title_mn],
    ['Artist:', c.artist || c.artist_mn],
    ['Medium:', c.medium || c.medium_mn],
    ['Dimension:', c.dimensions],
    ['Year:', c.year],
    ['Edition:', c.edition === '1/1' ? 'Original, 1 of 1' : c.edition],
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

  wrap('This artwork is hereby certified as authentic and is part of the artist’s official portfolio.', regular, 14, RIGHT - LEFT)
    .forEach((l, i) => text(l, LEFT, 515.6 + i * 21));

  line(706.8, 1, 200, INK);
  text('B.BATJIN', LEFT, 717.8, 14, bold);
  text('Director, HUE Art Gallery', LEFT, 738.8);

  textRight('Certificate No. / Сертификатын дугаар', 564.8, 11, regular, SOFT);
  textRight(c.number, 583.3, 20, bold);
  const { path, size } = qrPath(c.code);
  const qr = 116;
  page.drawRectangle({ x: (RIGHT - qr) * PT, y: PAGE[1] - (621.3 + qr) * PT, width: qr * PT, height: qr * PT, color: rgb(1, 1, 1) });
  page.drawSvgPath(path, { x: (RIGHT - qr) * PT, y: PAGE[1] - 621.3 * PT, scale: (qr * PT) / size, color: rgb(0, 0, 0) });
  textRight('Scan to verify / Уншуулж шалгана уу', 743.3, 11, regular, SOFT);

  line(779.8, 2, RIGHT - LEFT, RUST);
  [
    'Art Space - HUE Art gallery | Khan-Uul district, Orgil Stadium Mahatma Gandhi street,',
    'NM tower, B block, 2nd floor, Ulaanbaatar, Mongolia',
    'Telephone: (+976)8888-4940 | Email: info@hueartgallery.mn',
  ].forEach((l, i) => text(l, LEFT, 793.8 + i * 15.75, 10.5));

  return new Blob([(await pdf.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}
