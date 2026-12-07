/*
  Hue Assistant: what a painting, artist or exhibition looks like, shared by
  the page (src/assistant/) and the Worker (worker/). Mirrors the CMS fields
  in public/admin/config.yml: English under the field name, Mongolian under
  the same name + "_mn", optional fields in the "size" / "details" groups.
  If config.yml changes, change this list too.
*/

export type Kind = 'painting' | 'artist' | 'event';
export type Mode = 'new' | 'edit';

/** Folder in content/ for each kind. */
export const FOLDER: Record<Kind, string> = {
  painting: 'paintings',
  artist: 'artists',
  event: 'exhibitions',
};

export type FieldType = 'string' | 'text' | 'int' | 'date' | 'status' | 'artist' | 'artists' | 'exhibitions' | 'list';

export interface FieldDef {
  /** Id used between the page, the Worker and Claude. */
  id: string;
  /** Where it goes in the content file, e.g. "size.year". */
  path: string;
  type: FieldType;
  label: { en: string; mn: string };
  /** Mongolian twin's id (and path = path + "_mn"), for text in both languages. */
  mn?: string;
  /**
    A fact (price, size, year, artist, dates...): Claude may only fill it
    from the staff's notes and must quote the words it came from.
  */
  fact?: boolean;
  required?: boolean;
  hint?: { en: string; mn: string };
}

const f = (def: FieldDef) => def;

export const FIELDS: Record<Kind, FieldDef[]> = {
  painting: [
    f({ id: 'title', path: 'title', mn: 'title_mn', type: 'string', required: true, label: { en: 'Title', mn: 'Нэр' } }),
    f({ id: 'painter', path: 'painter', type: 'artist', fact: true, required: true, label: { en: 'Artist', mn: 'Уран бүтээлч' } }),
    f({ id: 'exhibitions', path: 'exhibitions', type: 'exhibitions', fact: true, label: { en: 'Exhibitions', mn: 'Үзэсгэлэн' }, hint: { en: 'Optional: where it is shown', mn: 'Заавал биш: аль үзэсгэлэнд дэлгэгдэж байгаа' } }),
    f({ id: 'status', path: 'status', type: 'status', fact: true, label: { en: 'Status', mn: 'Төлөв' } }),
    f({ id: 'price', path: 'price', type: 'int', fact: true, label: { en: 'Price ₮', mn: 'Үнэ ₮' }, hint: { en: 'Empty = “Price on request”', mn: 'Хоосон бол “Үнийг лавлана уу”' } }),
    f({ id: 'description', path: 'description', mn: 'description_mn', type: 'text', label: { en: 'Description', mn: 'Тайлбар' } }),
    f({ id: 'year', path: 'size.year', type: 'int', fact: true, label: { en: 'Year', mn: 'Он' } }),
    f({ id: 'height_cm', path: 'size.height_cm', type: 'int', fact: true, label: { en: 'Height cm', mn: 'Өндөр см' } }),
    f({ id: 'width_cm', path: 'size.width_cm', type: 'int', fact: true, label: { en: 'Width cm', mn: 'Өргөн см' } }),
    f({ id: 'medium', path: 'details.medium', mn: 'medium_mn', type: 'string', fact: true, label: { en: 'Medium', mn: 'Материал' } }),
    f({ id: 'frame', path: 'details.frame', mn: 'frame_mn', type: 'string', fact: true, label: { en: 'Frame', mn: 'Хүрээ' } }),
    f({ id: 'signature', path: 'details.signature', mn: 'signature_mn', type: 'string', fact: true, label: { en: 'Signature', mn: 'Гарын үсэг' } }),
    f({ id: 'authenticity', path: 'details.authenticity', mn: 'authenticity_mn', type: 'string', fact: true, label: { en: 'Authenticity', mn: 'Жинхэнэ эсэх' } }),
  ],
  artist: [
    f({ id: 'name', path: 'name', mn: 'name_mn', type: 'string', fact: true, required: true, label: { en: 'Name', mn: 'Нэр' } }),
    f({ id: 'style', path: 'style', mn: 'style_mn', type: 'string', label: { en: 'Style', mn: 'Хэв маяг' } }),
    f({ id: 'bio', path: 'bio', mn: 'bio_mn', type: 'text', label: { en: 'Biography', mn: 'Намтар' } }),
    f({ id: 'statement', path: 'details.statement', mn: 'statement_mn', type: 'text', label: { en: 'Artist statement', mn: 'Уран бүтээлчийн үг' } }),
    f({ id: 'education', path: 'details.education', mn: 'education_mn', type: 'list', fact: true, label: { en: 'Education', mn: 'Боловсрол' }, hint: { en: 'One school per line', mn: 'Мөр бүрт нэг сургууль' } }),
    f({ id: 'awards', path: 'details.awards', mn: 'awards_mn', type: 'list', fact: true, label: { en: 'Awards', mn: 'Шагнал' }, hint: { en: 'One per line', mn: 'Мөр бүрт нэг' } }),
  ],
  event: [
    f({ id: 'title', path: 'title', mn: 'title_mn', type: 'string', required: true, label: { en: 'Title', mn: 'Нэр' } }),
    f({ id: 'start_date', path: 'start_date', type: 'date', fact: true, required: true, label: { en: 'Start date', mn: 'Эхлэх огноо' } }),
    f({ id: 'end_date', path: 'end_date', type: 'date', fact: true, label: { en: 'End date', mn: 'Дуусах огноо' } }),
    f({ id: 'location', path: 'location', mn: 'location_mn', type: 'string', fact: true, label: { en: 'Location', mn: 'Байршил' } }),
    f({ id: 'description', path: 'description', mn: 'description_mn', type: 'text', label: { en: 'Description', mn: 'Тайлбар' } }),
    f({ id: 'painters', path: 'details.painters', type: 'artists', fact: true, label: { en: 'Artists', mn: 'Уран бүтээлчид' } }),
    f({ id: 'youtube', path: 'details.youtube', type: 'string', fact: true, label: { en: 'YouTube link', mn: 'YouTube холбоос' }, hint: { en: 'e.g. the opening video', mn: 'Жишээ нь нээлтийн бичлэг' } }),
  ],
};

/** Where photos go: the main photo field, and the field for more photos (if any). */
export const PHOTO_FIELDS: Record<Kind, { main: string; extra: string | null }> = {
  painting: { main: 'image', extra: 'photos' },
  artist: { main: 'photo', extra: null },
  event: { main: 'cover', extra: 'gallery_images' },
};

export type PhotoRole = 'main' | 'extra' | 'ignore';

export type FieldValue = string | number | string[] | null;
export type Fields = Record<string, FieldValue>;

/** Every field id of a kind, Mongolian twins included. */
export function fieldIds(kind: Kind): string[] {
  return FIELDS[kind].flatMap((d) => (d.mn ? [d.id, d.mn] : [d.id]));
}

/** Content path for a field id ("medium_mn" -> "details.medium_mn"). */
export function pathOf(kind: Kind, id: string): string | null {
  for (const d of FIELDS[kind]) {
    if (d.id === id) return d.path;
    if (d.mn === id) return d.path + '_mn';
  }
  return null;
}

export interface Question {
  id: string;
  question_en: string;
  question_mn: string;
  options: string[];
}

export interface Answer {
  id: string;
  question: string;
  answer: string;
}

export interface NewArtist {
  name: string;
  name_mn: string;
}

/** Item from the site's data, for the artist list and "Edit existing item". */
export interface ItemSummary {
  id: string;
  title: string;
  title_mn: string;
  image: string;
}

/** POST /api/assistant/prepare */
export interface PrepareRequest {
  kind: Kind;
  mode: Mode;
  /** File name (without .json) of the item being edited. */
  existingId?: string;
  notes: string;
  answers: Answer[];
  /** Small copies for Claude (base64, no data: prefix). */
  photos: { media_type: string; data: string }[];
}

export interface PrepareResponse {
  status: 'ready' | 'needs_info';
  questions: Question[];
  fields: Fields;
  photoRoles: PhotoRole[];
  newArtist: NewArtist | null;
  /** Fields the Worker emptied because Claude couldn't show where they came from. */
  removed: string[];
  /** When editing: the item's values before the change. */
  current: Fields | null;
}

/** POST /api/assistant/submit */
export interface SubmitRequest {
  kind: Kind;
  mode: Mode;
  existingId?: string;
  fields: Fields;
  newArtist: NewArtist | null;
  notes: string;
  answers: Answer[];
  /** Full-size photos (base64) with their role, in order. */
  photos: { media_type: string; data: string; role: PhotoRole }[];
}

export interface SubmitResponse {
  prUrl: string;
  prNumber: number;
  previewUrl: string | null;
}

export const LIMITS = {
  photos: 10,
  /** Per photo, after resizing in the browser. */
  photoBytes: 4 * 1024 * 1024,
  /** Whole request. */
  requestBytes: 40 * 1024 * 1024,
  notesChars: 4000,
  answers: 20,
  /** Longest side of the published photo / the copy sent to Claude. */
  fullPx: 2000,
  claudePx: 1568,
};

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l',
  м: 'm', н: 'n', о: 'o', ө: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'kh', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

/** File name for a new item: "Хөвсгөлийн нар жаргах" -> "khovsgoliin-nar-jargakh". */
export function slugify(s: string): string {
  const latin = s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[а-яёөү]/g, (ch) => CYRILLIC[ch] ?? '');
  return latin.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'item';
}
