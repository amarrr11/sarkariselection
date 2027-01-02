import pathlib, sys, tempfile, unittest
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "pipeline"))
import find_notices as fn

BASE = "https://licindia.in/careers"
HTML = """<a href="/docs/Recruitment Officer 2027.pdf#page=1">Notification</a>
<a href="/docs/tender.pdf">Tender for officer chairs</a>
<a href="/docs/result.pdf">Recruitment result</a>
<a href="https://example.com/recruitment.pdf">Recruitment</a>
<a href="/about">Recruitment</a>""" + "".join(f'<a href="/n{i}.pdf">Assistant recruitment {i}</a>' for i in range(8))


class FindNotices(unittest.TestCase):
    def test_only_official_recruitment_pdfs(self):
        links = fn.notice_links(BASE, HTML)
        self.assertEqual(links[0], "https://licindia.in/docs/Recruitment%20Officer%202027.pdf")
        self.assertEqual(len(links), 9)

    def test_reads_each_once_with_a_cap_and_without_a_key_reads_nothing(self):
        sources, state = [{"body": "LIC", "url": BASE}], {}
        ask = lambda *a: {}
        with tempfile.TemporaryDirectory() as tmp:
            go = lambda a: fn.run(sources, state, a, page=lambda u: HTML, notice=lambda u: ["x" * 300], out=pathlib.Path(tmp), pause=0)
            self.assertEqual(go(None), (1, 0))
            self.assertEqual(go(ask)[1], fn.MAX_PER_RUN)
            self.assertEqual(go(ask)[1], 9 - fn.MAX_PER_RUN)
            self.assertEqual(go(ask)[1], 0)

    def test_a_failing_notice_is_given_up_after_three_tries(self):
        state = {}
        def broken(url): raise ValueError("bad file")
        for _ in range(5):
            fn.run([{"body": "LIC", "url": BASE}], state, lambda *a: {}, page=lambda u: '<a href="/a.pdf">Recruitment</a>', notice=broken, pause=0)
        self.assertEqual(state["https://licindia.in/a.pdf"]["tries"], 3)


if __name__ == "__main__":
    unittest.main()
