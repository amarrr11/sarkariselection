import json, pathlib, sys, unittest
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "pipeline"))
import read_notice as rn

PAGE = ("Recruitment of Probationary Officers. Last date to apply online: 25th February 2027. "
        "Online registration starts on 01.02.2027. Age: minimum 20 years and maximum 30 years as on 01/04/2027. "
        "Application fee: SC/ST Nil, others Rs. 1,000. Total vacancies 1,200. ") + "Read all instructions carefully. " * 5


def answer(**fields):
    empty = {"value": None, "quote": None, "page": None}
    return {k: ({"value": fields[k][0], "quote": fields[k][1], "page": 1} if k in fields else empty) for k in rn.FIELDS}


GOOD = dict(
    last_date=("2027-02-25", "Last date to apply online: 25th February 2027."),
    open_from=("2027-02-01", "Online registration starts on 01.02.2027."),
    age_max=("30", "maximum 30 years"),
    fee_sc=("0", "SC/ST Nil"),
    vacancies=("1200", "Total vacancies 1,200."),
)


def run(first, second=None, pages=(PAGE,)):
    answers = iter([first, second or first])
    return rn.read(list(pages), lambda instructions, document: next(answers))


class ReadNotice(unittest.TestCase):
    def test_agreed_and_quoted_values_are_kept(self):
        result = run(answer(**GOOD))
        values = {k: v["value"] for k, v in result["values"].items() if v}
        self.assertEqual(values, {"last_date": "2027-02-25", "open_from": "2027-02-01", "age_max": 30, "fee_sc": 0, "vacancies": 1200})
        self.assertIn("age_min", result["review"])

    def test_disagreement_invented_quote_and_wrong_number_are_not_published(self):
        second = answer(**{**GOOD, "age_max": ("32", "maximum 30 years")})
        self.assertIsNone(run(answer(**GOOD), second)["values"]["age_max"])
        for bad in [("30", "upper age limit is 30 years"), ("35", "maximum 30 years")]:
            self.assertIsNone(run(answer(age_max=bad))["values"]["age_max"])
        self.assertIsNone(run(answer(last_date=("2027-02-26", GOOD["last_date"][1])))["values"]["last_date"])

    def test_scanned_notice_is_not_sent_to_the_model(self):
        result = rn.read(["", " "], lambda *a: self.fail("model was called"))
        self.assertFalse(any(result["values"].values()))
        self.assertIn("scanned", result["review"]["last_date"])

    def test_only_official_https_links(self):
        self.assertTrue(rn.is_official("https://www.ibps.in/notice.pdf"))
        self.assertFalse(rn.is_official("http://www.ibps.in/notice.pdf"))
        self.assertFalse(rn.is_official("https://ibps.in.example.com/x.pdf"))
        self.assertFalse(rn.is_official("https://evilibps.in/x.pdf"))


if __name__ == "__main__":
    unittest.main()
