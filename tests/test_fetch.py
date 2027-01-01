import pathlib
import sys
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "pipeline"))
import fetch_test  # noqa: E402


def fake(robots, page):
    return lambda url: (200, robots if url.endswith("robots.txt") else page)


class FetchTest(unittest.TestCase):
    def test_readable_page(self):
        with mock.patch.object(fetch_test, "get", fake(b"", b"Recruitment <a href=a.pdf>")):
            self.assertTrue(fetch_test.check("https://x.test/careers")[0])

    def test_robots_disallow(self):
        with mock.patch.object(fetch_test, "get", fake(b"User-agent: *\nDisallow: /", b"recruit")):
            self.assertEqual(fetch_test.check("https://x.test/careers"), (False, "disallowed by robots.txt"))

    def test_empty_shell_is_not_readable(self):
        with mock.patch.object(fetch_test, "get", fake(b"", b"<div id=app></div>")):
            self.assertFalse(fetch_test.check("https://x.test/careers")[0])


if __name__ == "__main__":
    unittest.main()
