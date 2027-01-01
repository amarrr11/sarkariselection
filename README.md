# sarkariselection

A free website for people preparing for Indian banking and insurance exams. In development.

This is not a government website.

- `pipeline/` reads official notices. `sources.json` lists the official pages (not yet confirmed).
- `python pipeline/fetch_test.py` checks which of them can be read.

## Website

Bank and insurance exam eligibility check, in English and Hindi. It currently uses made-up sample data.

    python3 site/build.py                      # writes site/dist
    python3 -m http.server -d site/dist 8000   # open http://localhost:8000
    python3 -m unittest discover -s tests
    node --test tests/*.mjs

`python3 site/build.py data.json --production` refuses sample data.

Not built yet: review form, and joining the notice reader to the site data.

## Email reminders (not switched on)

The code is in `worker/`. Switching it on needs a domain and your own Cloudflare and Resend accounts:

1. `npx wrangler d1 create sarkariselection`, put the id in `wrangler.toml`, then `npx wrangler d1 execute sarkariselection --remote --file worker/schema.sql`
2. Fill `SITE_URL` and `MAIL_FROM` in `wrangler.toml`.
3. `npx wrangler secret put RESEND_API_KEY` (same for `TURNSTILE_SECRET` and `HASH_SALT`).
4. `TURNSTILE_SITE_KEY=... python3 site/build.py data.json --production`, then `npx wrangler deploy`.
