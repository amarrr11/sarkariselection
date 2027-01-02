"""Builds the static site into site/dist.  python site/build.py [data file] [--production]"""
import html, json, os, shutil, sys
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from strings import S  # noqa: E402

REPORT_URL = "https://github.com/amarrr11/sarkariselection/issues/new"
MONTHS = "January February March April May June July August September October November December".split()
esc = lambda s: html.escape(str(s), quote=True)


def nice(iso):
    d = date.fromisoformat(iso)
    return f"{d.day} {MONTHS[d.month - 1]} {d.year}"


def t(key, tag="span", cls="", **v):
    """English text that app.js can swap to Hindi. Values ending in _date are formatted in the browser."""
    text = S[key][0]
    for name, val in v.items():
        text = text.replace("{%s}" % name.removesuffix("_date"), nice(val) if name.endswith("_date") else str(val))
    extra = f' data-v="{esc(json.dumps(v))}"' if v else ""
    klass = f' class="{cls}"' if cls else ""
    return f'<{tag}{klass} data-i18n="{key}"{extra}>{esc(text)}</{tag}>'


def page(title, body, root, sample):
    robots = '<meta name="robots" content="noindex">' if sample else ""
    banner = t("sample", "div", "sample") if sample else ""
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>{robots}
<link rel="icon" href="data:,">
<link rel="stylesheet" href="{root}style.css">
<script type="module" src="{root}app.js"></script>
</head>
<body data-root="{root}">
{banner}
<header class="top wrap">
  <a class="logo" href="{root}"><span class="ring" aria-hidden="true"></span>Sarkari Selection</a>
  <div class="lang" role="group" aria-label="Language"><button type="button" data-lang="en" lang="en">English</button><button type="button" data-lang="hi" lang="hi">हिन्दी</button></div>
</header>
{body}
<footer class="wrap foot">
  <p>{t("notgov")}</p>
  <nav><a href="{root}about/">{t("about")}</a> <a href="{root}privacy/">{t("privacy")}</a> <a href="{REPORT_URL}" rel="noopener">{t("report")}</a></nav>
</footer>
</body>
</html>
"""


def radios(name, values, prefix, checked):
    return "".join(
        f'<label class="chip"><input type="{"checkbox" if name == "families" else "radio"}" name="{name}" value="{v}"{" checked" if v in checked else ""}>{t(prefix + v)}</label>'
        for v in values)


def home():
    return f"""<main>
<section class="hero wrap">
  {t("headline", "h1", "serif")}
  {t("sub", "p", "sub")}
  <div id="bar" class="glass" hidden>
    <dl></dl>
    <button type="button" class="cta" id="edit">{t("edit")}<span class="beam" aria-hidden="true"></span></button>
  </div>
  <form id="details" class="glass" novalidate>
    <div class="datebox">{t("dob", "span", "lab")}
      <button type="button" class="datefield" aria-haspopup="true" aria-expanded="false">{t("pickdate")}<i aria-hidden="true"></i></button>
      <div class="calendar" hidden></div>
      <input type="hidden" name="dob">
    </div>
    <fieldset>{t("qual", "legend", "lab")}<div class="chips two">{radios("qual", ["10th", "12th", "diploma", "graduation", "pg", "professional"], "q_", ["graduation"])}</div>
      <label class="tick"><input type="checkbox" name="finalYear">{t("finalyear")}</label></fieldset>
    <fieldset>{t("category", "legend", "lab")}<div class="chips five">{radios("category", ["General", "EWS", "OBC", "SC", "ST"], "c_", ["General"])}</div>{t("obcnote", "p", "hint")}</fieldset>
    <fieldset>{t("exams", "legend", "lab")}<div class="chips two">{radios("families", ["banking", "insurance"], "f_", ["banking", "insurance"])}</div></fieldset>
    <details>{t("more", "summary")}
      <label class="field">{t("marks", "span", "lab")}<input type="number" name="marks" min="0" max="100" step="0.01" inputmode="decimal"></label>
      <label class="tick"><input type="checkbox" name="disability">{t("disability")}</label>
      <label class="tick"><input type="checkbox" name="exservice">{t("exservice")}</label>
    </details>
    <p id="formerror" role="alert" hidden data-i18n="needdob">{esc(S["needdob"][0])}</p>
    <button class="cta" type="submit">{t("show")}<span class="beam" aria-hidden="true"></span></button>
  </form>
  {t("private", "p", "hint center")}
</section>
<section id="results" class="wrap" hidden aria-live="polite"></section>
</main>"""


def reminder(e, site_key):
    """The form appears only once a Turnstile site key (a public value) is set for the build."""
    if not site_key:
        return t("remind_soon", "p", "night")
    return f"""<form id="remind" class="night" novalidate>
  {t("remind_title", "h2", "serif")}
  <input type="email" name="email" required maxlength="254" autocomplete="email" aria-label="Email" placeholder="you@example.com">
  <label class="tick"><input type="checkbox" name="adult" required>{t("adult")}</label>
  <div class="cf-turnstile" data-sitekey="{esc(site_key)}"></div>
  <button class="ghost" type="submit">{t("remind_btn")}</button>
  <p role="status" id="remindnote"></p>
  {t("remind_privacy", "p", "fine")}
</form>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>"""


def detail(e, site_key=""):
    unknown = t("unknown", "p")
    age = e.get("age") or {}
    if age.get("cutoff") and age.get("min") is not None and age.get("max") is not None:
        agebody = t("agerow", "p", min=age["min"], max=age["max"], on_date=age["cutoff"]) + "".join(
            t("relaxrow", "p", c=c, n=n) for c, n in (age.get("relax") or {}).items())
    else:
        agebody = unknown
    q = e.get("qualification")
    qualbody = "".join(t("q_" + a, "p") for a in q["accepts"]) if q else unknown
    if e.get("min_marks") is not None:
        qualbody += t("low_marks", "p", min=e["min_marks"])
    fee = e.get("fee")
    feebody = "".join(
        f'<p>{t("c_" + c)}: {"₹" + str(n) if n else t("nofee")}</p>' for c, n in fee.items()) if fee else unknown
    stages = e.get("stages")
    stagebody = "".join(
        f'<p data-en="{esc(en)}" data-hi="{esc(hi)}">{esc(en)}</p>' for en, hi in zip(stages["en"], stages["hi"])) if stages else unknown
    dates = (t("opens", "p", date_date=e["open_from"]) if e.get("open_from") else "") + t("closes", "p", date_date=e["last_date"])
    rows = "".join(f"<details>{t(k, 'summary')}{b}</details>" for k, b in
                   [("agelimit", agebody), ("qualrow", qualbody), ("feerow", feebody), ("stages", stagebody), ("dates", dates)])
    name = e["name"]
    return f"""<main class="narrow wrap" data-exam="{esc(e["id"])}">
<a class="back" href="../../">{t("back")}</a>
<div class="title">
  <h1 class="serif" data-en="{esc(name["en"])}" data-hi="{esc(name["hi"])}">{esc(name["en"])}</h1>
  <p class="pill">{t("closes", date_date=e["last_date"])}</p>
  {t("posts", "p", "hint", n=e["vacancies"]) if e.get("vacancies") is not None else ""}
</div>
<div id="verdict" class="glass">{t("adddetails", "p")}</div>
<div class="glass rows">{rows}</div>
<div id="actions">
  <a class="cta" href="{esc(e["apply_url"])}" rel="noopener">{t("apply")}<span class="beam" aria-hidden="true"></span></a>
  <div class="pair"><a class="ghost" href="{esc(e["notice_url"])}" rel="noopener">{t("notice")}</a><a class="ghost" href="last-date.ics" download="{esc(e["id"])}.ics">{t("calendar")}</a></div>
  <button type="button" id="share" class="ghost share">{t("share")}</button>
  <p id="sharenote" class="hint center" role="status"></p>
</div>
<p id="closed" class="pill" hidden data-i18n="closed">{esc(S["closed"][0])}</p>
{t("checked_hand" if e.get("checked_by_hand") else "checked_auto", "p", "hint center", date_date=e["checked_on"])}
{reminder(e, site_key)}
</main>"""


def ics(e, sample):
    def text(s):
        return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")

    def fold(line):  # calendar files allow at most 75 bytes per line
        out, cur = [], ""
        for ch in line:
            if len((cur + ch).encode()) > 74:
                out.append(cur)
                cur = " "
            cur += ch
        return "\r\n".join(out + [cur])

    day = date.fromisoformat(e["last_date"])
    title = ("SAMPLE: " if sample else "") + "Last date to apply: " + e["name"]["en"]
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Sarkari Selection//EN", "BEGIN:VEVENT",
             f"UID:{e['id']}@sarkariselection", f"DTSTAMP:{e['checked_on'].replace('-', '')}T000000Z",
             f"DTSTART;VALUE=DATE:{day:%Y%m%d}", f"DTEND;VALUE=DATE:{day + timedelta(1):%Y%m%d}",
             "SUMMARY:" + text(title), "DESCRIPTION:" + text("Official notice: " + e["notice_url"]),
             "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", "DESCRIPTION:" + text(title), "END:VALARM",
             "END:VEVENT", "END:VCALENDAR"]
    return "\r\n".join(map(fold, lines)) + "\r\n"


def check(data):
    seen = set()
    for e in data["exams"]:
        if not e["id"].replace("-", "").isalnum() or e["id"] in seen:
            raise ValueError(f"bad or repeated exam id: {e['id']}")
        seen.add(e["id"])
        date.fromisoformat(e["last_date"])
        for key in ("notice_url", "apply_url"):
            if not e[key].startswith("https://"):
                raise ValueError(f"{e['id']}: {key} must be an https link")


def build(data_file, out=HERE / "dist", production=False, site_key=""):
    data = json.loads(Path(data_file).read_text(encoding="utf-8"))
    sample = bool(data.get("sample"))
    if production and sample:
        raise SystemExit("Refusing to make a production build from sample data.")
    check(data)
    out = Path(out)
    shutil.rmtree(out, ignore_errors=True)
    shutil.copytree(HERE / "static", out)

    def write(path, content):
        (out / path).parent.mkdir(parents=True, exist_ok=True)
        (out / path).write_text(content, encoding="utf-8", newline="")

    write("index.html", page("Sarkari Selection: exams you can apply for", home(), "./", sample))
    for e in data["exams"]:
        write(f"exam/{e['id']}/index.html", page(f"{e['name']['en']} | Sarkari Selection", detail(e, site_key), "../../", sample))
        write(f"exam/{e['id']}/last-date.ics", ics(e, sample))
    for slug, key, parts in [("privacy", "privacy", ["p1", "p2"] + (["p3"] if site_key else [])), ("about", "about", ["a1", "a2", "a3"])]:
        body = f'<main class="narrow wrap prose">{t(key, "h1", "serif")}{"".join(t(p, "p") for p in parts)}</main>'
        write(f"{slug}/index.html", page(f"{S[key][0]} | Sarkari Selection", body, "../", sample))
    write("exams.json", json.dumps(data["exams"], ensure_ascii=False))
    write("strings.json", json.dumps(S, ensure_ascii=False))
    return out


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--production"]
    out = build(args[0] if args else HERE.parent / "data" / "exams.sample.json", production="--production" in sys.argv,
                site_key=os.environ.get("TURNSTILE_SITE_KEY", ""))
    print(f"Built {out}")
