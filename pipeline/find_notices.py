"""Looks at the official pages, finds recruitment notices not read before, and reads them.

At most MAX_PER_RUN notices are read each time, so one run can never cost much.
What was read is remembered in data/notices.json; each result goes to data/read/.
"""
import hashlib, io, json, os, pathlib, re, sys, time
from html.parser import HTMLParser
from urllib.parse import urldefrag, urljoin, urlparse

import fetch_test
import read_notice as rn

ROOT = pathlib.Path(__file__).parent.parent
STATE = ROOT / "data" / "notices.json"
OUT = ROOT / "data" / "read"
MAX_PER_RUN = 5
MAX_TRIES = 3
WANTED = re.compile(r"recruit|vacanc|notification|advertisement|officer|assistant|clerk|apprentice|specialist|corrigendum", re.I)
UNWANTED = re.compile(r"tender|annual.?report|result|admit|call.?letter|syllabus|holiday|policy", re.I)


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links, self._href, self._text = [], None, []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self._href, self._text = dict(attrs).get("href"), []

    def handle_data(self, data):
        self._text.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self._href:
            self.links.append((self._href, " ".join("".join(self._text).split())))
            self._href = None


def notice_links(page_url, html):
    """Official PDF links that look like recruitment notices, in page order."""
    parser = Links()
    parser.feed(html)
    found = []
    for href, text in parser.links:
        url = urldefrag(urljoin(page_url, href.strip()))[0].replace(" ", "%20")
        label = f"{text} {urlparse(url).path}"
        if urlparse(url).path.lower().endswith(".pdf") and rn.is_official(url) and url not in found \
                and WANTED.search(label) and not UNWANTED.search(label):
            found.append(url)
    return found


def fetch_page(url):
    ok, note = fetch_test.allowed(url)
    if not ok:
        raise ValueError(note)
    return fetch_test.get(url)[1].decode("utf-8", "replace")


def fetch_notice(url):
    ok, note = fetch_test.allowed(url)
    if not ok:
        raise ValueError(note)
    return rn.pdf_pages(io.BytesIO(rn.download(url)))


def run(sources, state, ask, page=fetch_page, notice=fetch_notice, out=OUT, pause=2):
    """Reads new notices. Returns how many pages could be read and how many notices were read."""
    pages_ok, new = 0, []
    for source in sources:
        try:
            links = notice_links(source["url"], page(source["url"]))
            pages_ok += 1
        except Exception as error:
            print(f"{source['body']}: page not read ({error})")
            continue
        waiting = [u for u in links if not state.get(u, {}).get("read") and state.get(u, {}).get("tries", 0) < MAX_TRIES]
        print(f"{source['body']}: {len(links)} notice links, {len(waiting)} not read yet")
        new.append([(source["body"], u) for u in waiting])
        time.sleep(pause)

    # Take turns between the sites so one long page cannot use up the whole run.
    queue = [row[i] for i in range(max(map(len, new), default=0)) for row in new if i < len(row)]
    done = 0
    for body, url in queue[:MAX_PER_RUN] if ask else []:
        entry = state.setdefault(url, {"body": body, "tries": 0, "read": False})
        entry["tries"] += 1
        try:
            result = rn.read(notice(url), ask)
        except Exception as error:
            print(f"{body}: could not read {url} ({error})")
            continue
        result.update(url=url, body=body)
        file = out / f"{hashlib.sha256(url.encode()).hexdigest()[:16]}.json"
        out.mkdir(parents=True, exist_ok=True)
        file.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
        entry.update(read=True, file=file.name, to_check=len(result["review"]))
        done += 1
        print(f"{body}: read {url}; {len(result['review'])} values need checking")
        time.sleep(pause)
    return pages_ok, done


def main():
    key = os.environ.get("OPENAI_API_KEY")
    if not key:
        print("OPENAI_API_KEY is not set: listing notices only.")
    ask = rn.openai_ask(key, os.environ.get("OPENAI_MODEL") or rn.DEFAULT_MODEL) if key else None
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    pages_ok, done = run(json.loads((rn.HERE / "sources.json").read_text()), state, ask)
    STATE.parent.mkdir(exist_ok=True)
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n")
    print(f"{done} notices read.")
    return 0 if pages_ok else 1


if __name__ == "__main__":
    sys.exit(main())
