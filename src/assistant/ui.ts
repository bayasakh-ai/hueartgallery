/** Texts of the Hue Assistant page, Mongolian first. */
export type UiLang = 'mn' | 'en';

const strings = {
  appName: { mn: 'Hue Туслах', en: 'Hue Assistant' },
  signedInAs: { mn: 'Нэвтэрсэн: {email}', en: 'Signed in: {email}' },
  whatToDo: { mn: 'Юу хийх вэ?', en: 'What would you like to do?' },
  newPainting: { mn: 'Шинэ уран зураг', en: 'New painting' },
  newArtist: { mn: 'Шинэ уран бүтээлч', en: 'New artist' },
  newEvent: { mn: 'Шинэ үзэсгэлэн', en: 'New exhibition' },
  editItem: { mn: 'Байгаа зүйлийг засах', en: 'Edit an existing item' },
  continueDraft: { mn: 'Үлдээсэн ажлаа үргэлжлүүлэх', en: 'Continue where you left off' },
  paintings: { mn: 'Уран зураг', en: 'Paintings' },
  artists: { mn: 'Уран бүтээлчид', en: 'Artists' },
  events: { mn: 'Үзэсгэлэн', en: 'Exhibitions' },
  search: { mn: 'Хайх…', en: 'Search…' },
  back: { mn: 'Буцах', en: 'Back' },
  editing: { mn: 'Засаж байна: {title}', en: 'Editing: {title}' },
  photos: { mn: 'Зургууд', en: 'Photos' },
  photosHint: {
    mn: 'Бүтээлийг бүтнээр нь, шулуун авсан зураг эхэнд байвал сайн. {max} хүртэл зураг.',
    en: 'Put a straight, whole view of the work first if you can. Up to {max} photos.',
  },
  takePhoto: { mn: 'Зураг авах', en: 'Take photo' },
  fromGallery: { mn: 'Цомгоос сонгох', en: 'From gallery' },
  processing: { mn: 'Зургийг бэлтгэж байна…', en: 'Preparing photos…' },
  remove: { mn: 'Хасах', en: 'Remove' },
  notes: { mn: 'Тэмдэглэл', en: 'Notes' },
  notesHintPainting: {
    mn: 'Жишээ: Бат-Эрдэнэ, тосон будаг, 80x60, 2.5 сая, Хөвсгөлийн нар жаргах, 2024',
    en: 'e.g. Bat-Erdene, oil on canvas, 80x60, 2.5 сая, Хөвсгөлийн нар жаргах, 2024',
  },
  notesHintArtist: {
    mn: 'Нэр, хэв маяг, сургууль, шагнал… зөвхөн мэдэж байгаа зүйлээ бичнэ үү.',
    en: 'Name, style, school, awards… only what you know.',
  },
  notesHintEvent: {
    mn: 'Нэр, огноо (2026-05-01 – 2026-06-15), байршил, оролцох уран бүтээлчид…',
    en: 'Title, dates (2026-05-01 – 2026-06-15), place, artists taking part…',
  },
  notesHintEdit: { mn: 'Юуг өөрчлөх вэ? Жишээ: “зарагдсан”, “үнэ 3 сая”', en: 'What should change? e.g. “sold”, “price 3 сая”' },
  prepare: { mn: 'Бэлтгэх', en: 'Prepare' },
  thinking: { mn: 'Claude зураг, тэмдэглэлийг уншиж байна… (30 сек орчим)', en: 'Claude is reading the photos and notes… (about 30 s)' },
  needPhotoOrNotes: { mn: 'Зураг эсвэл тэмдэглэл нэмнэ үү.', en: 'Add photos or notes first.' },
  needMainPhoto: { mn: 'Уран зурагт дор хаяж нэг зураг хэрэгтэй.', en: 'A painting needs at least one photo.' },
  questionsTitle: { mn: 'Хэдэн асуулт байна', en: 'A few questions' },
  questionsHint: { mn: 'Хариулаад “Үргэлжлүүлэх” дарна уу.', en: 'Answer, then press “Continue”.' },
  yourAnswer: { mn: 'Таны хариулт', en: 'Your answer' },
  continue: { mn: 'Үргэлжлүүлэх', en: 'Continue' },
  answerAll: { mn: 'Бүх асуултад хариулна уу.', en: 'Please answer every question.' },
  reviewTitle: { mn: 'Шалгах', en: 'Review' },
  reviewHint: { mn: 'Шаардлагатай бол засаад “Илгээх” дарна уу. Илгээсний дараа админ батлах хүртэл сайтад гарахгүй.', en: 'Fix anything you need, then press “Submit”. Nothing goes live until an admin approves it.' },
  removedNote: {
    mn: 'Тэмдэглэлд байхгүй тул Claude-ийн бөглөснийг аваагүй: {fields}. Мэдэж байвал өөрөө бичнэ үү.',
    en: 'Not taken from Claude because it isn’t in your notes: {fields}. Type it in yourself if you know it.',
  },
  english: { mn: 'Англи', en: 'English' },
  mongolian: { mn: 'Монгол', en: 'Mongolian' },
  newArtistLabel: { mn: 'Шинэ уран бүтээлч: {name}', en: 'New artist: {name}' },
  chooseArtist: { mn: '— Сонгох —', en: '— Choose —' },
  statusAvailable: { mn: 'Худалдаанд', en: 'For sale' },
  statusReserved: { mn: 'Захиалгатай', en: 'Reserved' },
  statusSold: { mn: 'Худалдаалагдсан', en: 'Sold' },
  roleMain: { mn: 'Үндсэн', en: 'Main' },
  roleExtra: { mn: 'Нэмэлт', en: 'Extra' },
  roleIgnore: { mn: 'Ашиглахгүй', en: 'Skip' },
  preview: { mn: 'Урьдчилан харах', en: 'Preview' },
  previewCard: { mn: 'Жагсаалт дахь карт', en: 'Card in lists' },
  previewPage: { mn: 'Хуудас', en: 'Its page' },
  askAgain: { mn: 'Тэмдэглэл өөрчлөөд дахин бэлтгэх', en: 'Change notes and prepare again' },
  submit: { mn: 'Илгээх', en: 'Submit' },
  sending: { mn: 'Илгээж байна…', en: 'Sending…' },
  sent: { mn: 'Батлуулахаар илгээлээ ✅', en: 'Sent for approval ✅' },
  sentHint: { mn: 'Админ шалгаад баталснаар сайтад гарна.', en: 'It goes live once an admin checks and approves it.' },
  openPr: { mn: 'Хүсэлтийг харах (GitHub)', en: 'View the request (GitHub)' },
  openPreview: { mn: 'Урьдчилан харах холбоос', en: 'Preview link' },
  startNew: { mn: 'Шинээр эхлэх', en: 'Start something new' },
  startOver: { mn: 'Цуцлах', en: 'Cancel' },
  confirmStartOver: { mn: 'Одоогийн ажлыг устгах уу?', en: 'Discard the current work?' },
  errorTitle: { mn: 'Алдаа гарлаа', en: 'Something went wrong' },
  tryAgain: { mn: 'Дахин оролдох', en: 'Try again' },
  offline: { mn: 'Интернэт холболтоо шалгана уу.', en: 'Check your internet connection.' },
  heic: {
    mn: '{name}: энэ зургийн төрлийг уншиж чадсангүй. Утасны тохиргооноос “Most Compatible” (JPEG)-г сонгоно уу.',
    en: '{name}: this photo format can’t be read. Set the camera to “Most Compatible” (JPEG).',
  },
  tooMany: { mn: 'Хамгийн ихдээ {max} зураг.', en: 'At most {max} photos.' },
  langSwitch: { mn: 'EN', en: 'MN' },
} satisfies Record<string, Record<UiLang, string>>;

export type UiKey = keyof typeof strings;

export function makeT(lang: UiLang) {
  return (key: UiKey, vars?: Record<string, string | number>) => {
    const s: string = strings[key][lang];
    return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
  };
}

export type T = ReturnType<typeof makeT>;
