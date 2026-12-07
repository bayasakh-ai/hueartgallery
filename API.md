# Public API for the mobile app

Read-only JSON files, made from the CMS content every time the site is built
(`scripts/app-api.ts`). No key or login is needed. They update a minute or two
after staff save something in the admin.

    GET /api/v1/index.json          gallery info, counts, generated_at
    GET /api/v1/exhibitions.json    { "exhibitions": [...] }, newest first
    GET /api/v1/artists.json        { "artists": [...] }
    GET /api/v1/artworks.json       { "artworks": [...] }
    POST /api/v1/enquiry            send a price enquiry or message to the gallery

Base address: `https://hueartgallery.mn` (also in `index.json` as `site_url`).
The old `hueartgallery.bayasakhenkhtsetseg.workers.dev` address still answers
for now, but the app should use only the new one.
Image, video and page paths in the files start with `/` and are relative to it.

## Rules

- **Texts** are `{ "en": "...", "mn": "..." }`. If staff filled in only one
  language, both hold that one. Lists (education, awards) work the same way.
- **Ids** are the CMS file names and don't change when a title is edited. Items
  point at each other by id (`artist_id`, `artwork_ids`, ...).
- **Dates** are `YYYY-MM-DD`. Work out upcoming / on now / ended in the app.
- **Caching**: `generated_at` in `index.json` changes on every rebuild. Fetch
  `index.json` first and reload the rest only if it changed.
- **Missing item**: the site answers unknown paths with its home page, so check
  that a response is JSON before parsing it.
- **Versioning**: v1 only ever gains fields. A breaking change gets `/api/v2/`.

## Gallery info (`index.json` → `gallery`)

```json
{
  "name": { "en": "Hue Art Gallery", "mn": "HUE Арт Галерей" },
  "tagline": { "en": "...", "mn": "..." },
  "address": { "en": "...", "mn": "..." },
  "hours": { "en": "Monday-Saturday open, Sunday is closed", "mn": "..." },
  "hours_note": { "en": "11:00 to 18:00", "mn": "11:00-18:00" },
  "location": { "lat": 47.9012, "lng": 106.9123 },
  "opening_hours": {
    "timezone": "Asia/Ulaanbaatar",
    "weekly": {
      "mon": { "open": "11:00", "close": "18:00" },
      "tue": { "open": "11:00", "close": "18:00" },
      "wed": { "open": "11:00", "close": "18:00" },
      "thu": { "open": "11:00", "close": "18:00" },
      "fri": { "open": "11:00", "close": "18:00" },
      "sat": { "open": "11:00", "close": "18:00" },
      "sun": null
    },
    "special_days": [
      { "date": "2027-02-06", "closed": true, "open": null, "close": null,
        "note": { "en": "Tsagaan Sar", "mn": "Цагаан сар" } }
    ]
  },
  "admission": { "free": true, "price": null, "currency": "MNT", "note": { "en": "", "mn": "" } },
  "email": "...", "phone": "...", "instagram": "https://...", "facebook": "https://..."
}
```

`hours` and `hours_note` are the free text the website shows. The fields below
were added later (admin: Site Settings); each is `null` until staff fill it in,
so keep a fallback for every one.

**`location`**: the gallery's map pin, decimal degrees (WGS 84). `null`: open
the map app with an address search instead.

**`opening_hours`**, for an "Open now" badge. `null`: show the text `hours`.

- Times are `HH:MM`, 24-hour, local time in `timezone` (Mongolia, UTC+8, no
  daylight saving). Compare with the current time *in that zone*, not the
  phone's own zone.
- `weekly`: one entry per day, `mon` to `sun`. `null` = closed all day.
  Open when `open <= now < close`.
- `special_days`: dates that override `weekly` (holidays, late openings),
  oldest first. Look up today's date there first. `closed: true` = closed all
  day, else use its `open` / `close`. Past dates stay in the list until staff
  remove them.

**`admission`**: `null` = not set, show nothing.

| `free`  | show                                          |
|---------|-----------------------------------------------|
| `true`  | "Entry is free / Үзэх нь үнэгүй"              |
| `false` | `price` ₮ if set, else nothing about the price |
| `null`  | only the `note`                               |

`note` is an optional line to show under it (e.g. "Children under 12 free").

## Artwork

```json
{
  "id": "aura",
  "title": { "en": "Aura", "mn": "Аура" },
  "artist_id": "batjin-b",
  "exhibition_ids": ["hues-of-time-solo-exhibition-by-artist-batjin-b"],
  "images": ["/images/img_1931.jpg"],
  "status": "available",
  "price": { "display": "enquire", "amount": null, "currency": "MNT" },
  "year": 2025, "width_cm": 80, "height_cm": 200,
  "medium": { "en": "Acrylic on canvas", "mn": "Зотон, акрилик" },
  "description": { "en": "", "mn": "" },
  "frame": { "en": "Framed", "mn": "Жаазтай" },
  "signature": { "en": "Yes", "mn": "Тийм" },
  "authenticity": { "en": "...", "mn": "..." },
  "url": "/paintings/aura",
  "qr_url": "/p/aura"
}
```

`status`: `available` (for sale), `reserved` or `sold`.

`price.display`:

| value     | when                                                          | show                                   |
|-----------|---------------------------------------------------------------|----------------------------------------|
| `show`    | for sale, has a price, "Price display" = Show price           | `amount` ₮                             |
| `enquire` | for sale, and no price or "Price display" = Enquire for price | "Price on request / Үнийг лавлана уу"  |
| `none`    | reserved or sold                                              | no price                               |

`amount` is only filled in for `show`.

## QR codes

Each artwork's QR code holds `https://hueartgallery.mn/p/<id>` (`site_url` +
`qr_url`). In a browser it opens
the painting's page. Once the app is published, it can claim `/p/*` links
(iOS universal links / Android app links) and open the artwork itself. To find
the artwork, take the last part of the path and look it up in `artworks.json`.

Deleting a painting in the admin and adding it again can give it a different
id, which breaks QR codes already printed for it. Edit it instead.

## Enquiries (`POST /api/v1/enquiry`)

For the "Enquire for price" / "Үнийг лавлах" button and a general contact form. The
gallery gets it as an email and answers the visitor by email (or phone, if given).

```http
POST https://hueartgallery.mn/api/v1/enquiry
Content-Type: application/json

{
  "name": "Bat",
  "email": "bat@example.com",
  "phone": "99112233",
  "message": "Hello, I'm interested in \"Aura\" by Batjin.B.",
  "artwork_id": "aura",
  "lang": "mn",
  "source": "app",
  "website": ""
}
```

| field        | required | notes                                                                 |
|--------------|----------|-----------------------------------------------------------------------|
| `name`       | yes      | up to 100 characters                                                  |
| `email`      | yes      | the visitor's address; staff reply to it                              |
| `message`    | yes      | up to 5000 characters                                                 |
| `phone`      | no       | up to 40 characters                                                   |
| `artwork_id` | no       | an `artworks.json` id. Makes it a price enquiry: the email shows the title, status, price and link |
| `lang`       | no       | `"en"` or `"mn"`, the language the visitor used                       |
| `source`     | no       | `"app"` from the app (the website sends `"web"`)                      |
| `website`    | no       | spam trap: always send `""`. If it isn't empty the message is dropped (the answer still says ok) |

Answers (JSON):

| status | body                                                        | show the visitor |
|--------|-------------------------------------------------------------|------------------|
| 200    | `{ "ok": true }`                                            | "Thank you / Баярлалаа", the gallery will reply |
| 400    | `{ "ok": false, "error": "invalid", "message": "..." }`     | a field is missing or the email looks wrong |
| 429    | `{ "ok": false, "error": "rate_limited", ... }`             | "Please wait a minute" (limit: 3 a minute per IP address) |
| 503 / 502 | `{ "ok": false, "error": "unavailable" / "send_failed", ... }` | offer to email the gallery (`gallery.email` in `index.json`) |

`message` in an error is English, for logs; show your own bilingual text. Prefill the
message from the artwork, like the website does ("Сайн байна уу, Б.Батжин зураачийн
"Аура" бүтээлийг сонирхож байна."). Browsers on other sites may call it too (CORS is open).

## Exhibition

```json
{
  "id": "hue-joint-exhibition",
  "title": { "en": "\"HUE\" joint exhibition", "mn": "..." },
  "description": { "en": "...", "mn": "..." },
  "location": { "en": "", "mn": "" },
  "start_date": "2025-06-27", "end_date": "2025-08-01",
  "cover": "/images/unknown.jpg",
  "photos": ["/images/..."],
  "youtube": { "id": "abcdefghijk", "url": "https://www.youtube.com/watch?v=abcdefghijk", "vertical": false },
  "video": null,
  "artist_ids": ["tsegmed"],
  "artwork_ids": ["aura"],
  "floor_plan": {
    "image": "/images/floor-plan.jpg",
    "pins": [{ "artwork_id": "aura", "x": 0.4215, "y": 0.312 }]
  },
  "url": "/events/hue-joint-exhibition"
}
```

`youtube`, `video` and `floor_plan` are `null` when not set.

**Floor plan**: staff upload a picture of the room and drag the exhibition's
paintings onto it in the admin. `x` and `y` are fractions (0 to 1) of the
picture's width and height, measured from its top-left corner, so a pin goes at
`left = x × shown width`, `top = y × shown height`. Paintings that are hung but
not pinned simply have no pin.

## Artist

```json
{
  "id": "batjin-b",
  "name": { "en": "Batjin.B", "mn": "Б.Батжин" },
  "photo": "/images/...",
  "style": { "en": "", "mn": "" },
  "bio": { "en": "", "mn": "" },
  "statement": { "en": "", "mn": "" },
  "education": { "en": ["..."], "mn": ["..."] },
  "awards": { "en": [], "mn": [] },
  "url": "/painters/batjin-b"
}
```

`photo` is the artist's own photo, else one of their paintings, else `null`.

## Known gaps

- Photos are JPEG, PNG or WebP. iPhone `.heic` uploads are turned into JPEG
  automatically after each admin save (`.github/workflows/convert-heic.yml`).
