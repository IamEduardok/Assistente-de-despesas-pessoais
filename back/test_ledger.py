from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from back.ledger import Ledger


class LedgerTest(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.ledger = Ledger(Path(directory.name) / "test.db")
        self.entry = {"day": "2027-01-14", "description": "Padaria fictícia", "cents": -995}

    def test_create_edit_filter_and_remove(self):
        entry_id = self.ledger.save(self.entry)
        self.assertEqual(self.ledger.month("2027-01")[0]["cents"], -995)
        self.ledger.save(dict(self.entry, day="2027-02-01", category="Alimentação"), entry_id)
        self.assertEqual(self.ledger.month("2027-01"), [])
        self.assertEqual(self.ledger.month("2027-02")[0]["category"], "Alimentação")
        self.ledger.remove(entry_id)
        self.assertEqual(self.ledger.month("2027-02"), [])

    def test_rejects_fractional_cents(self):
        with self.assertRaises(ValueError):
            self.ledger.save(dict(self.entry, cents=9.95))
