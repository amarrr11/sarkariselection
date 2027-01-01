import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "site"))
import build  # noqa: E402

SAMPLE = ROOT / "data" / "exams.sample.json"


class BuildTest(unittest.TestCase):
    def test_sample_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = build.build(SAMPLE, Path(tmp) / "dist")
            pages = list(out.rglob("index.html"))
            self.assertEqual(len(pages), 1 + 14 + 2)
            for p in pages:
                text = p.read_text(encoding="utf-8")
                self.assertIn("Not a government site", text)
                self.assertIn('content="noindex"', text)
            cal = (out / "exam/sample-bank-po/last-date.ics").read_bytes()
            self.assertIn(b"DTSTART;VALUE=DATE:20270106\r\n", cal)
            self.assertTrue(all(len(line) <= 75 for line in cal.split(b"\r\n")))

    def test_sample_data_cannot_go_to_production(self):
        with self.assertRaises(SystemExit):
            build.build(SAMPLE, production=True)

    def test_notice_text_is_escaped_and_links_checked(self):
        data = json.loads(SAMPLE.read_text(encoding="utf-8"))
        data["exams"][0]["name"]["en"] = "<script>alert(1)</script>"
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "d.json"
            src.write_text(json.dumps(data), encoding="utf-8")
            out = build.build(src, Path(tmp) / "dist")
            self.assertNotIn("<script>alert", (out / "exam/sample-bank-po/index.html").read_text(encoding="utf-8"))
            data["exams"][0]["apply_url"] = "javascript:alert(1)"
            src.write_text(json.dumps(data), encoding="utf-8")
            with self.assertRaises(ValueError):
                build.build(src, Path(tmp) / "dist")


if __name__ == "__main__":
    unittest.main()
