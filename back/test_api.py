from fastapi.testclient import TestClient

from back.api import create_app


def test_local_entries(tmp_path):
    with TestClient(create_app(tmp_path / "test.db"), base_url="http://localhost") as client:
        entry = {"day": "2027-01-14", "description": "Feira fictícia", "cents": -8640}
        assert client.post("/api/entries", json=entry, headers={"Origin": "http://external.invalid"}).status_code == 403
        response = client.post("/api/entries", json=entry)
        assert response.status_code == 201
        address = f"/api/entries/{response.json()['id']}"
        assert client.get("/api/entries?month=2027-01").json()[0]["cents"] == -8640
        assert client.put(address, json=dict(entry, category="Alimentação")).status_code == 200
        assert client.delete(address).status_code == 204
        assert client.delete(address).status_code == 404
        assert client.get("/api/entries?month=2027-01", headers={"Host": "external.invalid"}).status_code == 400
