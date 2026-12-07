# Public API for the mobile app

Read-only JSON files, made from the CMS content every time the site is built
(`scripts/app-api.ts`). No key or login is needed. They update a minute or two
after staff save something in the admin.

    GET /api/v1/index.json          gallery info, counts, generated_at
    GET /api/v1/exhibitions.json    { "exhibitions": [...] }, newest first
    GET /api/v1/artists.json        { "artists": [...] }
    GET /api/v1/artworks.json       { "artworks": [...] }

Base address: the site's address, e.g. `https://hueartgallery.bayasakhenkhtsetseg.workers.dev`.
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

## Artwork

```json
{
  "id": "aura",
  "title": { "en": "Aura", "mn": "Аура" },
  "artist_id": "batjin-b",
  "exhibition_ids": ["hues-of-time-solo-exhibition-by-artist-batjin-b"],
  "images": ["/images/img_1931.heic"],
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

Each artwork's QR code holds `<site>/p/<id>` (`qr_url`). In a browser it opens
the painting's page. Once the app is published, it can claim `/p/*` links
(iOS universal links / Android app links) and open the artwork itself. To find
the artwork, take the last part of the path and look it up in `artworks.json`.

Deleting a painting in the admin and adding it again can give it a different
id, which breaks QR codes already printed for it. Edit it instead.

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

- A few photos are `.heic` (iPhone format). iOS shows them; Android and most
  browsers don't. Re-upload those as JPEG in the admin.
