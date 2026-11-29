# Tap & Pat

_skincare-routine-checker_

**Live:** https://skincare-routine-checker.onrender.com/

_It runs on Render's free tier, which goes to sleep when idle, so the first load can take up to a minute._

Paste a product's ingredient list, see which known skincare actives it contains and where each explanation comes from, then plan your morning and evening routines and see which combinations are often advised to be used at different times.

![The home page after analysing a sample ingredient list: seven known actives found and marked in the pasted list, one expandable item per active, and the searchable Known Actives list on the right](docs/home-results.png)

## The Problem

Ingredient lists on skincare labels are long, written in INCI names, and hard to read. Online advice about which products "cannot be mixed" is full of myths, and it rarely says where a claim comes from. This app reads a pasted ingredient list, picks out the active ingredients it recognises, and explains each one in a sentence with a link to its source. Signed-in users can build morning and evening routines and see warnings only for combinations backed by a source that was actually opened.

## Features

- **Ingredient analyser (no login needed):** paste a label in almost any format (commas, semicolons, line breaks, bullets, or run-on text without separators) and get one expandable item per known active with a short summary, its family and a source link. The pasted list is shown back with each active underlined. Keyboard friendly, and it respects reduced-motion settings.
- **57 sourced actives:** a searchable Known Actives list (search also matches INCI aliases). Each item opens to show its family, one sentence, a suggested time of day when a source gives one, and the source.
- **Save products with a type:** after analysing, logged-in users name the list and save it as a product (cleanser, serum, moisturiser...), then add it to Morning or Evening from a toast. Products can be edited and deleted. Guests keep their list in the browser tab through sign-up.
- **Morning and evening routines, sorted by type:** steps follow a common order (cleanse, treat, moisturise, sunscreen), with the AAD's wording for the part that has a source. Products suggested for the other time of day can be moved with one button.
- **Per-day schedule and week view:** choose which days each product is used, and see the whole week at a glance (Mon to Sun, Morning and Evening, today marked).
- **Conflict checks by day:** combinations are compared between different products and only on days they meet, with a one-sentence reason and a link to the source. Cards for the same rule are merged.
- **Suggestions with sources:** "Suggested: Evening" and "Suggested for This Routine" appear only where a DermNet, AAD or PubMed Central page says so; otherwise the app says "No Set Time". It never claims a product suits both routines.
- **Accounts:** register and log in with an email and password (with a Show/Hide button), optionally save a skin type, change the password, or delete the account.
- **JSON API:** `POST /api/analyze` (public) and `GET /healthz` (for the host's health check).

| Routines | Week view |
|---|---|
| ![The evening routine with four steps, per-day schedules and a merged conflict card](docs/routines.png) | ![The week view: seven day cards, each with its Morning and Evening products and conflict notes](docs/week-view.png) |

## Tech Stack

Node.js 22, Express 5, EJS templates, PostgreSQL (Neon) through `pg`, Passport (local strategy) with `bcryptjs`, `express-session` with `connect-pg-simple`, plain JavaScript in the browser (no front-end framework), the built-in `node:test` runner, and GitHub Actions for CI.

## How Sources Are Handled

The data is in [`data/actives.json`](data/actives.json) (57 actives) and [`data/rules.json`](data/rules.json) (4 rules). Every `sourceUrl` is a page that was actually opened and names that exact ingredient or combination; nothing was added from memory, and a test checks that each link is an `https` URL. Sources are DermNet NZ and the American Academy of Dermatology where they have a page, and peer-reviewed articles on PubMed Central otherwise. Summaries say only what the page says ("A review says ...", "A lab study ..."), a source written or paid for by an ingredient maker is not used, and an alias is added only where the source covers that form of the ingredient. Time-of-day suggestions and conflict rules follow the same rule, and a candidate with no acceptable source is left out and listed in the pull request instead.

- Rules cover AHA + retinoid, AHA + benzoyl peroxide, salicylic acid + retinoid and salicylic acid + benzoyl peroxide, from the American Academy of Dermatology and DermNet NZ. Each reason is worded to say no more than its source does.

**Popular claims that were not added:**

- Niacinamide + vitamin C: no evidence found that they cancel each other out.
- Benzoyl peroxide + retinol or retinal: no source. Adapalene with benzoyl peroxide is a marketed combination, so there is no blanket retinoid rule either.
- AHA + BHA, vitamin C + retinoid, vitamin C + benzoyl peroxide, and two retinoids together: no source.
- Niacinamide + retinol, and hyaluronic acid + vitamin C: no source.

## Run It Locally

You need Node.js 22 and a PostgreSQL database (a free Neon branch works).

```bash
npm install
cp .env.example .env              # then set DATABASE_URL and SESSION_SECRET
psql "$DATABASE_URL" -f db/schema.sql   # on an empty database
npm run dev                       # http://localhost:3000 (set PORT to change it)
npm test                          # no database or .env needed
```

In production, set `DATABASE_URL`, `SESSION_SECRET` and `NODE_ENV=production`, run `npm start`, and point the health check at `/healthz`. That endpoint only shows the process is up: it does not check the database.

Optional: `TRUST_PROXY_HOPS` (a whole number from 1 to 10, default 3) is how many proxies sit in front of the app in production. It decides which IP address the rate limits see (see Security Choices). The default is right for Render and needs no setting there.

## Security Choices

- CSRF protection on every form that posts (login, register, logout, products, routines), with a signed double-submit cookie (`csrf-csrf`). Each form carries a hidden `_csrf` field that must equal the `csrf` cookie (`__Host-csrf` in production: `HttpOnly`, `Secure`, `SameSite=Lax`), and its hmac must match a secret derived from `SESSION_SECRET` and the visitor's session. Guests have no session (the app writes none until login), so their token is tied to a constant instead and nothing is stored in the database; a logged-in user's token is tied to their session id, so a token from another session is refused, and logging in or out makes old tokens stop working. A refused form gets a 403 page that says to reload and try again (login and register keep what was typed, never the password). The check runs before the rate limiters, so a request with a bad token does not use up the login limit: a forged cross-site form must not be able to lock someone out. `/api/analyze` and `/healthz` are outside it: they take no cookies. I looked at `csrf-sync` (token kept in the session) too, but it would write a session row to Postgres for every visitor who opens the login page.
- Rate limiting: `POST /login` and `POST /register` allow 10 attempts per 15 minutes per IP address (`express-rate-limit`). Login counts only failed attempts; register counts every attempt. Past the limit the form comes back with status 429, the email still filled in and how long to wait. The counters live in memory, so they reset whenever the app restarts, redeploys or wakes up from sleep, and they do not work across multiple instances (each instance counts on its own). Behind a proxy the limit is only per visitor if `TRUST_PROXY_HOPS` matches the real number of proxies: too low and everyone shares one limit, too high and a visitor can fake their address with an `X-Forwarded-For` header. On Render the `X-Forwarded-For` chain was checked in production and is `[client, Cloudflare, Render's internal proxy]`. Render appends to the header without clearing it, so anything a visitor sends stays on the left; trusting exactly 3 hops makes Express take the client from the first address it did not add itself, and values to the left of it are ignored. That is why the default is 3 and not 1 (with 1, the limiter saw a rotating internal proxy instead of the visitor). This depends on Render's current setup, which Render does not document: re-check it if the platform changes (for example by logging the chain once and finding your own IP in it).
- Passwords are hashed with bcrypt at cost 12, must be 8 to 72 characters, and are never trimmed.
- An unknown email still runs a bcrypt comparison against a dummy hash, and a wrong password and an unknown email give the same message, so login does not reveal which emails exist.
- Sessions are stored in Postgres. The browser only holds a signed session id in an `httpOnly`, `sameSite=lax` cookie (`secure` in production). The password hash is never loaded into `req.user`.
- Ownership checks on every query: products and routines are always filtered by the logged-in user's id, never by an id taken from the request. Another user's product id gives a 404, and the app checks ownership itself when adding a product to a routine because the schema does not.
- The public analyser API is mounted before the session middleware, so it never touches the session store or the database. Input is size-limited, results are built with `textContent`, and only `https` links are rendered.
- Tests never touch a database: they use pure functions and a fake connection pool.

## Known Limitations

- The CSRF token is not single-use and stops working when the session changes (another tab that logged out shows a 403 and a reload fixes it), a browser that blocks cookies cannot log in or register, the rate limit is per IP only (no limit per email, and people who share an IP share one limit), and registration reveals whether an email is already registered.
- Only 57 actives and 4 rules, matched by exact name (no fuzzy matching), so "no known actives found" does not mean a product has none, and "no warning" does not mean a routine suits you.
- Warnings work on actives, not on formulas: concentration, pH and how a product is made are not considered, and alternate-day routines are not modelled.
- Routine steps cannot be reordered by hand (they follow the product type), the week is only a list of days (no alternate-day or multi-week schedules), and there is no limit or paging on products.
- Analysing a list needs JavaScript, and only the first 5,000 characters of a list are checked.

## Not Medical Advice

For general information only. This is not medical advice. Check with a doctor or pharmacist before changing your skincare, especially if you use prescription treatments.
