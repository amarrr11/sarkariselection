"""Check which official sources can be read from the machine running this."""
import json
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request
import urllib.robotparser
from urllib.parse import urljoin

AGENT = "SarkariSelectionBot/0.1 (+https://github.com/amarrr11/sarkariselection)"


def get(url):
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.status, response.read(3_000_000)


def allowed(url):
    """Follow robots.txt. If it cannot be read, say so instead of guessing."""
    try:
        _, body = get(urljoin(url, "/robots.txt"))
    except urllib.error.HTTPError as error:
        return (True, "no robots.txt") if error.code == 404 else (False, f"robots.txt HTTP {error.code}")
    except Exception as error:
        return False, f"robots.txt unreadable: {type(error).__name__}"
    parser = urllib.robotparser.RobotFileParser()
    parser.parse(body.decode("utf-8", "replace").splitlines())
    return (True, "ok") if parser.can_fetch(AGENT, url) else (False, "disallowed by robots.txt")


def check(url):
    ok, note = allowed(url)
    if not ok:
        return False, note
    try:
        status, body = get(url)
    except urllib.error.HTTPError as error:
        return False, f"HTTP {error.code}"
    except Exception as error:
        return False, f"{type(error).__name__}: {error}"[:150]
    text = body.decode("utf-8", "replace")
    pdfs = len(re.findall(r"\.pdf", text, re.I))
    words = len(re.findall(r"recruit|vacanc|career", text, re.I))
    readable = status == 200 and (pdfs > 0 or words > 0)
    return readable, f"HTTP {status}, {len(body)} bytes, {pdfs} PDF mentions, {words} recruitment words"


def main():
    path = pathlib.Path(__file__).with_name("sources.json")
    failed = 0
    print("| Body | Readable | Detail |\n|---|---|---|")
    for source in json.loads(path.read_text()):
        readable, note = check(source["url"])
        failed += not readable
        print(f"| {source['body']} | {'yes' if readable else 'NO'} | {note.replace('|', '/')} |", flush=True)
        time.sleep(2)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
