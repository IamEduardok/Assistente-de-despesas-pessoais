from back.imports import parse_csv
from back.ledger import Ledger


def test_csv_duplicates_and_category_learning(tmp_path):
    ledger = Ledger(tmp_path / "test.db")
    entry = dict(day="2027-01-14", description="Feira fictícia", cents=-8640)
    entry_id = ledger.save(entry)
    ledger.save(dict(entry, category="Alimentação"), entry_id)
    data = parse_csv("data;descrição;valor\n14/01/2027;Feira fictícia;-86,40\n15/01/2027;feira fictícia;-10,15")
    preview = ledger.import_entries(data)
    assert preview[0]["duplicate"]
    assert preview[1]["category"] == "Alimentação"
    assert len(ledger.month("2027-01")) == 1
    ledger.import_entries(data, commit=True)
    assert len(ledger.month("2027-01")) == 2
    assert all(item["duplicate"] for item in ledger.import_entries(data, commit=True))
