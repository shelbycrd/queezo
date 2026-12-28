from fastapi.testclient import TestClient
from sqlalchemy import text

from app.gwa.main import app as gwa_app


def test_readiness_checks_shared_schema_and_liveness_survives_mismatch(anonymous_client):
    with TestClient(gwa_app) as gwa:
        assert anonymous_client.get("/api/ready").json() == {"status": "ready"}
        assert gwa.get("/api/gwa/ready").json() == {"status": "ready"}
        with anonymous_client.factory.begin() as db:
            db.execute(text("PRAGMA user_version = 0"))
        for client, path in [(anonymous_client, "/api/ready"), (gwa, "/api/gwa/ready")]:
            response = client.get(path)
            assert response.status_code == 503
            assert response.json() == {"status": "unavailable"}
        assert anonymous_client.get("/api/live").status_code == 200
        assert gwa.get("/api/gwa/health").status_code == 200
