/*
  Certificates of authenticity: shapes shared by the buyer's page
  (src/pages/CertificatePage.tsx), the staff page
  (src/assistant/Certificates.tsx) and the Worker (worker/certificates.ts).
*/

/** What is written on a certificate. */
export interface CertificateFields {
  title: string;
  title_mn: string;
  artist: string;
  artist_mn: string;
  medium: string;
  medium_mn: string;
  /** e.g. "70 × 140 cm" */
  dimensions: string;
  year: string;
  /** "1/1" = an original, else e.g. "3/50" */
  edition: string;
  buyer: string;
  /** YYYY-MM-DD */
  issued: string;
}

/** What a buyer gets after the QR code and the number match. */
export interface VerifiedCertificate extends CertificateFields {
  number: string;
  /** Addresses of the photos, in order. */
  photos: string[];
}

export type VerifyResponse =
  | { result: 'valid'; certificate: VerifiedCertificate }
  | { result: 'cancelled'; number: string }
  | { result: 'wrong'; left: number }
  | { result: 'locked'; minutes: number }
  | { result: 'unknown' };

/** A certificate as staff see it. */
export interface StaffCertificate extends CertificateFields {
  id: number;
  number: string;
  /** The secret part of the QR address (/c/<code>). */
  code: string;
  cancelled: boolean;
  /** Number of the certificate that replaced this one, if it was reissued. */
  replaced_by: string;
  /** Times it was opened with the right number. */
  checks: number;
  last_check: string;
  created_by: string;
  photos: string[];
}

export interface StaffList {
  certificates: StaffCertificate[];
}

/** A photo that is already saved (its address), or a new one (base64). */
export type PhotoInput = { url: string } | { media_type: string; data: string };

export interface SaveRequest {
  fields: CertificateFields;
  photos: PhotoInput[];
}

export const CERT_LIMITS = {
  minPhotos: 1,
  maxPhotos: 5,
  /** Per photo, after resizing in the browser (a database row holds at most 2 MB). */
  photoBytes: 1.8 * 1024 * 1024,
  requestBytes: 13 * 1024 * 1024,
  fieldChars: 200,
  /** Wrong numbers allowed for one QR code before it is locked for a while. */
  tries: 5,
  lockMinutes: 15,
};

export const FIELD_KEYS: (keyof CertificateFields)[] = [
  'title', 'title_mn', 'artist', 'artist_mn', 'medium', 'medium_mn', 'dimensions', 'year', 'edition', 'buyer', 'issued',
];

/** "hue 2026 147", "2026-0147", "20260147" -> "HUE-2026-0147" ("" if it can't be a number). */
export function normalizeNumber(input: string): string {
  const s = input.trim().replace(/^hue/i, '').replace(/^[\s-]+/, '');
  const m = /^(\d{4})[\s-]*(\d{1,6})$/.exec(s);
  return m ? `HUE-${m[1]}-${String(Number(m[2])).padStart(4, '0')}` : '';
}
