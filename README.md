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
    node --test tests/test_match.mjs

`python3 site/build.py data.json --production` refuses sample data.

Not built yet: notice reader, review form, email reminders.
