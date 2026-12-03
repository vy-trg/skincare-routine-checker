# Tap & Pat

_skincare-routine-checker_

**Live:** https://skincare-routine-checker.onrender.com/ (Render's free tier sleeps when idle, so the first load can take up to a minute.)

Paste or scan a skincare ingredient list, see which known actives it holds and where each explanation comes from, then plan morning and evening routines.

![The home page after analysing a sample list: eight known actives marked in the pasted text, one expandable item per active, and the searchable Known Actives list](docs/home-results.png)

## Features

- **Analyse any label format.** Commas, semicolons, line breaks, bullets, run-on text with dots or spaces, and a trailing batch code are all read. No account needed.
- **Scan a Label.** Reads a photo of the list with in-browser OCR (Tesseract.js). The photo never leaves your device. You crop to the list, or the app finds the Ingredients section itself. The text lands in the box for you to check; nothing is analysed automatically.
- **83 recognised actives**, each with a one-sentence explanation, its family and a source link.
- **41 other common ingredients** (preservatives, thickeners, solvents...) named with the functions CosIng lists for them. Credit: CosIng, European Commission, CC BY 4.0.
- **Strength from the label.** A percentage printed next to an active (`Retinol 0.3%`, `Niacinamide 10%`) is shown beside it. We only read it; we never suggest a dose.
- **Conflict checks, day by day.** Two actives in different products are flagged only on days they meet, with a reason and a source.
- **Morning or evening suggestions only when a source says so** (3 actives today). Otherwise the app says "No Set Time".
- **Products** with a type, an optional Opened On date and Use Within months (the pack's open-jar symbol), with a note when the end date is near or has passed.
- **Routines in application order**, following the AAD's order for the part that has a source.
- **Per-day schedule** with a day view and a week view.
- **Account:** edit details, change password, delete account.

![Scan a Label: the photo with a box dragged around the ingredient list](docs/scan-crop.png)

| Routine | Week, day view |
|---|---|
| ![The evening routine with per-product days and a conflict](docs/routine.png) | ![Tuesday in full: morning and evening steps, one product marked with its days](docs/week-day.png) |

![Products with Opened On and Use Within notes](docs/products-use-by.png)

## Sources and Rules

Every explanation, time suggestion and conflict rule (4 today) links to a page that was actually opened: DermNet, the American Academy of Dermatology, or an independent review on PubMed Central. Sources written or paid for by an ingredient maker are rejected. A summary never says more than its source, an alias is added only for the forms the source covers, and there is no dosing advice. Candidates without an acceptable source are left out and listed in the pull request. The data is in [`data/`](data/).

## Popular Claims We Didn't Add

- Niacinamide + vitamin C: no source found that says they cancel each other out.
- Benzoyl peroxide + retinol: no source found (adapalene with benzoyl peroxide is even sold as one product).
- AHA + BHA: no source found.
- Vitamin C + retinoid: no source found.

## Tech

Node.js 22, Express 5, EJS, PostgreSQL on Neon (`pg`), Passport (local) with bcrypt, sessions in Postgres. CSRF tokens on every form, rate limiting on login and register, an ownership check on every query. Tesseract.js for OCR, served from `node_modules`. Tests run with `node --test` (674 tests, none touch a database), CI on GitHub Actions, hosting on Render.

## Security

- CSRF protection on every form (signed double-submit cookie, `csrf-csrf`).
- Rate limiting on login, register and password change.
- Ownership check on every query: another user's id gives a 404.
- bcrypt cost 12, and a dummy hash is compared for unknown emails, so login does not reveal which emails exist.
- Sessions are stored in Postgres, and the browser only holds a signed id in an `httpOnly` cookie.
- `TRUST_PROXY_HOPS=3` on Render, found by checking the real `X-Forwarded-For` chain (client, Cloudflare, Render's proxy), so the rate limit sees the visitor's IP.

## Run Locally

Needs Node.js 22 and a PostgreSQL database (a free Neon branch works).

```bash
npm install
cp .env.example .env     # set DATABASE_URL and SESSION_SECRET (placeholders only in the example)
psql "$DATABASE_URL" -f db/schema.sql    # on an empty database
npm run dev              # http://localhost:3000, or set PORT
npm test                 # needs no database or .env
```

In production set `DATABASE_URL`, `SESSION_SECRET` and `NODE_ENV=production`, run `npm start`, and point the health check at `/healthz` (it does not check the database). `TRUST_PROXY_HOPS` (default 3) is the number of proxies in front of the app; it decides which IP the rate limits see, and the default fits Render.

## Limitations

- Matching is by exact ingredient name, so "no known actives found" does not mean a product has none, and "no warning" does not mean a routine suits you.
- Conflicts work on actives, not formulas: concentration, pH and formulation are ignored, and alternate-day or multi-week schedules are not modelled.
- OCR makes mistakes (`EDTA` can become `EDT:`), reads small or curved print badly, and a photo with several text blocks may come out mixed. Check the text before analysing.
- Analysing needs JavaScript, and only the first 5,000 characters of a list are checked.
- Steps follow the product type and cannot be reordered by hand. There is no paging on products.
- Rate-limit counters live in memory (reset on restart, not shared between instances), and registration reveals whether an email is already used.
- A browser that blocks cookies cannot log in or register. A form left open after the session ends shows a 403 page.

## Not Medical Advice

For general information only. This is not medical advice. Check with a doctor or pharmacist before changing your skincare, especially if you use prescription treatments.
