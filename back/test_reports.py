from fastapi.testclient import TestClient

from back.api import create_app
from back.ledger import Ledger


def test_reports_export_and_clear(tmp_path):
    with TestClient(create_app(tmp_path / "main.sqlite3"), base_url="http://localhost") as client:
        for day in ("2026-12-17", "2027-01-17"):
            assert client.post("/api/entries", json={
                "day": day, "description": "=Cobrança fictícia", "cents": -2990,
            }).status_code == 201
        month = "/api/month?month=2027-01"
        assert client.put(month, json={"@meta": 100000, "Alimentação": 90000}).status_code == 200
        assert client.get(month).json()["subscriptions"][0]["cents"] == -2990
        assert "'=Cobrança fictícia;-29,90" in client.get("/api/export.csv?month=2027-01").text
        snapshot = tmp_path / "snapshot.sqlite3"
        snapshot.write_bytes(client.get("/api/backup").content)
        assert client.delete("/api/data").status_code == 204
        assert client.get(month).json() == {"budgets": {}, "subscriptions": []}
        assert len(Ledger(snapshot).month("2027-01")) == 1


def test_monitored_folder_and_import(tmp_path):
    inbox = tmp_path / "entrada"
    inbox.mkdir()
    (inbox / "ficticio.csv").write_text("data;descrição;valor\n14/01/2027;Feira fictícia;-86,40", encoding="utf-8")
    with TestClient(create_app(tmp_path / "test.db", inbox_dir=inbox), base_url="http://localhost") as client:
        assert client.get("/api/inbox").json() == {"enabled": True, "files": ["ficticio.csv"]}
        assert client.get("/api/inbox/file", params={"name": "../test.db"}).status_code == 404
        payload = client.get("/api/inbox/file", params={"name": "ficticio.csv"}).json()
        assert client.post("/api/import", json=payload).json()[0]["cents"] == -8640
        assert client.post("/api/import?commit=true", json=payload).status_code == 200
        assert len(client.get("/api/entries?month=2027-01").json()) == 1
