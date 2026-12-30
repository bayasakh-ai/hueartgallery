# Hue Assistant: setup

Hue Assistant (`/assistant/`) lets gallery staff send photos and short notes from their phone.
Claude turns them into a new painting, artist or exhibition (or a change to an existing one),
in English and Mongolian, and the page sends it to GitHub as a **pull request**. Nothing goes
on the site until you merge that pull request.

It runs inside the site's existing Cloudflare Worker (`hueartgallery`). Only `/assistant`,
`/api/assistant/...` and a few `/api/v1/...` addresses go through the Worker code (`worker/`). The public site and `/admin`
are served exactly as before.

You need to do four things once, in this order:

1. [An Anthropic API key](#1-anthropic-api-key) (Claude)
2. [A GitHub token](#2-github-token) (to open pull requests)
3. [Save both as Cloudflare secrets](#3-save-the-secrets-in-cloudflare)
4. [Cloudflare Access](#4-cloudflare-access-who-may-use-it) (who may open the page) and two settings

Then [test it](#5-test-it) and [install it on phones](#6-install-it-on-phones).

> **Until steps 3 and 4 are finished, the assistant can't be used**: it refuses everyone, or
> says a key is missing. That is on purpose.

---

## 1. Anthropic API key

1. Go to **https://console.anthropic.com** and sign in (or create an account for the gallery).
2. **Settings → Billing**: add a payment method and some credit.
3. **Settings → Limits**: set a monthly **spend limit** you're comfortable with (e.g. $20).
   One item with 10 photos costs roughly $0.03–0.06.
4. **Settings → API keys → Create key**. Name it `hue-assistant`. Copy the key (starts with
   `sk-ant-`). You'll paste it in step 3. Don't put it anywhere else.

## 2. GitHub token

A *fine-grained* token that can only touch this one repository.

1. Go to **https://github.com/settings/personal-access-tokens/new**.
2. **Token name:** `hue-assistant`. **Expiration:** e.g. 1 year (put a reminder in your calendar
   to make a new one before it runs out).
3. **Resource owner:** `bayasakh-ai`.
   If the organization requires approval for tokens, an owner approves it under
   *Organization settings → Personal access tokens → Pending requests*.
4. **Repository access:** *Only select repositories* → `bayasakh-ai/hueartgallery`.
5. **Permissions → Repository permissions:**
   - **Contents:** Read and write
   - **Pull requests:** Read and write
   - (*Metadata: Read-only* is added automatically.) Nothing else.
6. **Generate token** and copy it (starts with `github_pat_`).

The pull requests will show as opened by the account that made the token. The staff
member's email is in each pull request's title and description.

The Worker only ever creates new branches named `assistant/...` and never writes to `main`
(the code refuses to). It can't be enforced on GitHub itself, because the admin panel
(DecapBridge) saves to `main` directly.

## 3. Save the secrets in Cloudflare

**Option A: in the dashboard (easiest)**

1. **https://dash.cloudflare.com** → **Workers & Pages** → **hueartgallery** → **Settings**
   → **Variables and Secrets** → **Add**.
2. Type **Secret**, name `ANTHROPIC_API_KEY`, value: the key from step 1. **Save**.
3. **Add** again: type **Secret**, name `GITHUB_TOKEN`, value: the token from step 2. **Save**.

**Option B: from a computer with the repo**

```bash
npx wrangler login
```

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

```bash
npx wrangler secret put GITHUB_TOKEN
```

(Each one asks you to paste the value.) Secrets stay when the site is redeployed. Never put
them in `wrangler.jsonc`, the code, or a chat.

## 4. Cloudflare Access (who may use it)

Cloudflare Access puts a login in front of `/assistant`: staff type their email, get a
one-time code (PIN) by email, and only emails on your list get in. The Worker also checks
Access's signed token on every request.

### 4a. Turn on Zero Trust (first time only)

1. **https://one.dash.cloudflare.com** (Cloudflare Zero Trust), same Cloudflare account.
2. Choose a **team name**, e.g. `hue-gallery`. Your team domain becomes
   `hue-gallery.cloudflareaccess.com`. **Write it down.**
3. Choose the **Free** plan (up to 50 users). Cloudflare may ask for a payment method
   even for the free plan.

### 4b. Login with a one-time PIN

**Zero Trust → Integrations → Identity providers.** If **One-time PIN** isn't under
*Your identity providers*: **Add new identity provider → One-time PIN** (no settings needed).

### 4c. Protect the assistant

**Zero Trust → Access controls → Applications → Create new application → Self-hosted and
private.**

- **Application name:** `Hue Assistant`
- **Add public hostname**, twice, both for the site's address `hueartgallery.mn`
  (subdomain empty, domain `hueartgallery.mn`):
  - path `assistant`
  - path `api/assistant`

  The old address `hueartgallery.bayasakhenkhtsetseg.workers.dev` can stay in the list too
  (same two paths) while people still use it. If `workers.dev` isn't in the *Domain* list,
  use **Switch to custom input** and type the whole address.
- **Access policies → create a new policy:** name `Staff`, **Action: Allow**,
  **Include → Emails** → each staff email.
- **Identity providers / login methods:** One-time PIN.
- **Session Duration:** `1 month` (so staff don't log in every day; the phone app especially).
- **Create.**

Then open the application's **Edit → Additional settings** and copy the
**Application Audience (AUD) Tag** (64 letters and digits).

> **Don't** use *Workers & Pages → hueartgallery → Access → Protect this Worker behind
> Access*: that protects the **whole** Worker, so the public site would need a login too.

### 4d. Give the Worker the two Access settings

They aren't secret, so they live in `wrangler.jsonc` (settings typed in the dashboard are
replaced on every deploy). The team domain is under **Zero Trust → Settings → Team name and
domain**.

```jsonc
"ACCESS_TEAM_DOMAIN": "hue-gallery.cloudflareaccess.com",
"ACCESS_AUD": "the AUD tag from 4c",
```

They're already filled in for this site. If you ever delete and recreate the Access
application, its AUD tag changes: update `ACCESS_AUD` and merge the change into `main`.

### Adding and removing staff

**Zero Trust → Access controls → Applications → Hue Assistant → Edit → Policies → Staff** →
add or remove emails → Save.

To log someone out right away (e.g. a lost phone): **Zero Trust → Team & Resources → Users**
→ tick the person → **Action → Revoke**. Remove them from the policy too, or they can log in
again. To log everyone out of the assistant: the application's **Edit → Revoke existing
tokens**.

## 5. Test it

1. In a private/incognito window open
   `https://hueartgallery.mn/assistant/`.
2. You should see Cloudflare's login. Type a staff email, then the PIN from the email.
3. The page says "Нэвтэрсэн: your@email". Try **Шинэ уран зураг** with one photo and notes
   like `Gan-Erdene, тосон будаг, 80x60, 2.5 сая, Туршилт`.
4. Check the review, press **Илгээх**, and open the pull request link.
5. It was a test: on GitHub **close** the pull request without merging, and delete its branch.
6. Also check that an email **not** on the list is refused, and that the public site still
   opens without any login.

## 6. Install it on phones

Same as the admin app. Open `/assistant/` and log in first, then:

- **iPhone (Safari):** Share → **Add to Home Screen** → **Add**.
- **Android (Chrome):** ⋮ → **Add to Home screen** → **Install**.

It opens full screen as **Hue Assistant**. The work in progress (photos and notes) is kept on
the phone until it's sent or cancelled.

> On iPhone, the Cloudflare login sometimes opens in a separate small browser inside the app,
> and the app doesn't see that login. If the home-screen app keeps showing the login, use
> `/assistant/` in Safari instead. The 1-month session from 4c keeps this rare.

## How it works, limits and settings

- **Claude** (`CLAUDE_MODEL` in `wrangler.jsonc`, now `claude-sonnet-5-5`) gets the photos
  (made smaller on the phone first, max 1568px), the notes, the list of artists, and, when
  editing, the item's current values. It returns the CMS fields in English and Mongolian, or
  questions. If the model declines a request, the API retries on a fallback model by itself.
- **No invented facts.** Artist, price, size, year, medium, frame, signature, authenticity,
  status, dates, location and an artist's name, education and awards must come from the
  notes or answers. Claude has to quote the words each one came from, and the Worker checks
  that those words are really in the notes. If not, the field stays empty (or unchanged when
  editing), and the review screen says so.
- **The artist** must be one already on the site. If the notes name someone new, the page asks
  whether to create them; the same pull request then adds a new artist file (name only).
- **Photos** are published at max 2000px as WebP (JPEG from iPhones) in `public/images/`, named
  after the item: `<item>-1.webp`, `<item>-2.webp` ...
- **Limits:** 10 photos, 4 MB each after resizing, 4000 characters of notes. Per person:
  10 "Prepare" a minute, 5 "Submit" a minute (`ratelimits` in `wrangler.jsonc`).
- **Preview link:** the success screen links to the pull request. When Cloudflare branch
  previews work, set `PREVIEW_URL_TEMPLATE` in `wrangler.jsonc`, e.g.
  `https://{branch}-hueartgallery.bayasakhenkhtsetseg.workers.dev`, to show one too.
- **Fields:** `src/assistant/shared.ts` lists the fields per kind. It mirrors
  `public/admin/config.yml`; change both together.

## Local testing (for developers)

```bash
npm install
```

```bash
npm run build
```

```bash
npx wrangler dev --var DEV_ACCESS_EMAIL:you@example.com --var DEV_MOCK:1
```

Then open `http://localhost:8787/assistant/`. `DEV_ACCESS_EMAIL` skips Access, and
`DEV_MOCK` uses built-in stand-ins for Claude and GitHub. Both work **only on localhost**; on
the real site they are ignored. With `DEV_MOCK`, the would-be pull request is shown at
`http://localhost:8787/api/assistant/dev/last`. To use the real Claude and GitHub locally,
leave out `DEV_MOCK` and put `ANTHROPIC_API_KEY=...` and `GITHUB_TOKEN=...` in a file named
`.dev.vars` (already ignored by git).

## Enquiry emails (contact form and "Inquire about this work")

The contact form on the About page, which "Inquire about this work" opens already filled in,
and the mobile app send messages to `POST /api/v1/enquiry` (see `API.md`). The Worker
(`worker/enquiry.ts`) emails each one to the gallery inbox from `noreply@hueartgallery.mn`.
**Reply-To** is the visitor, so staff just press Reply. A painting enquiry shows the
painting's title, status, price setting and link.

One step, once:

1. **https://dash.cloudflare.com** → **hueartgallery.mn** → **Email** → **Email Routing** →
   **Destination addresses**: the gallery Gmail must say **Verified**. (Cloudflare can only send
   to verified addresses.)
2. **Workers & Pages** → **hueartgallery** → **Settings** → **Variables and Secrets** → **Add**:
   type **Secret**, name `GALLERY_INBOX`, value: that Gmail address. **Save**.

It is a secret, not in `wrangler.jsonc`, so the Gmail address doesn't appear in the public
repo. Until it is set, the form says it can't send and shows the gallery email instead.

Spam protection: a hidden field bots fill in (those messages are dropped), and at most 3
messages a minute from one IP address (`ENQUIRY_LIMIT` in `wrangler.jsonc`). Branch previews
have no secrets, so the form there always says it can't send.

Local test: `npx wrangler dev --var GALLERY_INBOX:you@example.com`; each email is saved as an
`.eml` file under `.wrangler/tmp/email/` instead of being sent (or add `--var DEV_MOCK:1` to
print it in the terminal).

## Certificates of authenticity

Staff make a certificate for each sold painting in the admin: **Сертификат / Certificates**, at
the bottom left (`/admin/certificates/`), with the admin login. The same screen is in the
assistant (`/assistant/?view=certificates`). The database is created by the first deploy.

**Set up once:** certificates hold buyers' names, so the admin login alone is not enough; the
email must also be on a list. In Cloudflare: Workers & Pages → `hueartgallery` → Settings →
Variables and Secrets → Add → type **Secret**, name `CERTIFICATE_STAFF`, value the staff's admin
login emails separated by commas. Change it there when someone joins or leaves. Until it is set,
nobody can open certificates in the admin.

1. **Шинэ / New** → choose the painting (details and photos come from the site; both can be
   changed) → buyer's name, date → **Сертификат үүсгэх / Create certificate**.
2. The certificate gets the next number of its year (`HUE-2026-0001`, `HUE-2026-0002`, …) and
   its own QR code. The page shows a preview of the paper certificate. Choose **Монгол** or
   **English**, and with or without the painting's first photo; **PDF татах / Download PDF**
   saves exactly that as one A4 page, to print at 100% size. **QR татах / Download QR** saves only the code.
3. The buyer scans the QR code (`https://hueartgallery.mn/c/<code>`) and types the number. The
   page shows the certificate and photos only if both match.

- **Why both:** numbers in order are easy to guess, so each QR code holds its own random code.
  After 5 wrong numbers a QR code is locked for 15 minutes. A complete photocopy still
  verifies; **Checks** in the list shows how often a certificate was opened.
- **Edit** keeps the number and QR code (they are already printed). **Reissue** cancels a
  certificate and makes a copy with a new number and QR code (lost paper, new owner; then edit
  the name). **Cancel** can't be undone; numbers are never used again.
- **Printed QR codes only work while the gallery keeps hueartgallery.mn** and `/c/...` works.
- **Where it is kept:** a private database in Cloudflare (Durable Object `Certificates`,
  `worker/certificates.ts`), photos included, not in this public repository. Don't rename or
  delete that class in `wrangler.jsonc`: the certificates would go with it. Branch previews
  have no certificates.
- The texts of the buyer's page are in the admin: Site Settings → Site labels →
  **Certificate check**.

Local test: run the command under "Local testing" with `--local-upstream localhost:8787` added.
The PDF's design is `src/assistant/certificate-pdf/`.

## Troubleshooting

| What you see | Fix |
|---|---|
| "Cloudflare Access is not set up yet" | Step 4d: `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` in `wrangler.jsonc`, merged to `main`. |
| "Not signed in through Cloudflare Access" | Access isn't protecting this path: check both public hostnames (paths) in step 4c. |
| "The Cloudflare Access token is not valid" | The AUD tag or team domain in `wrangler.jsonc` doesn't match the Access application. |
| "ANTHROPIC_API_KEY is not set" / "GITHUB_TOKEN is not set" | Step 3. |
| "GitHub refused the request" | Token expired, wrong repository, or missing Contents / Pull requests permission (step 2). |
| "The Claude API key is not valid" | Make a new key (step 1) and save it again (step 3). |
| "Claude is busy right now" | Wait a minute; check the spend limit in the Anthropic console. |
| "Too many requests" | The per-person limit; wait a minute. |
| A photo "can't be read" | An HEIC photo on Android: set the camera to JPEG ("Most compatible"). |
