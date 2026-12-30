import qrcode from 'qrcode-generator';

/** Printed QR codes always open the main site, wherever this page was opened. */
const SITE_URL = 'https://hueartgallery.mn';

const QUIET = 4; // white border, in modules, that scanners need

/** The QR code of a certificate as an SVG path, and the size of its square (white border included). */
export function qrPath(code: string): { path: string; size: number } {
  const qr = qrcode(0, 'Q'); // Q: still readable with a quarter of it damaged or badly printed
  qr.addData(`${SITE_URL}/c/${code}`);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
  return { path, size: n + 2 * QUIET };
}
