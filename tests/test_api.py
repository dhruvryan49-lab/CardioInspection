"""Integration tests for the CardioInspection FastAPI inference backend."""

from __future__ import annotations

import math
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.main import _parse_cors_origins, app
from ml.evaluate import load_data

TARGETS = ("Cath", "LAD", "LCX", "RCA")


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


def _assert_valid_prediction_response(body: dict) -> None:
    overall = body["overall_cad"]
    assert 0.0 <= overall["probability"] <= 1.0
    assert overall["prediction"] in (0, 1)
    assert overall["risk_tier"] in ("low", "moderate", "high")

    vessels = body["vessels"]
    for vessel in ("LAD", "LCX", "RCA"):
        v = vessels[vessel]
        assert 0.0 <= v["probability"] <= 1.0
        assert v["prediction"] in (0, 1)
        assert v["risk_tier"] in ("low", "moderate", "high")

    explanations = body["explanations"]
    assert set(explanations.keys()) == set(TARGETS)
    for target in TARGETS:
        exp = explanations[target]
        assert math.isfinite(exp["base_value"])
        features = exp["features"]
        assert len(features) == 54
        abs_shaps = []
        for item in features:
            assert isinstance(item["name"], str)
            assert math.isfinite(item["shap_value"])
            abs_shaps.append(abs(item["shap_value"]))
        assert abs_shaps == sorted(abs_shaps, reverse=True)

    disclaimer = body["disclaimer"].lower()
    assert "decision-support" in disclaimer or "educational" in disclaimer
    assert "diagnosis" in disclaimer


def test_health_endpoint(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["model_type"] in ("xgboost", "logistic_regression")
    assert data["targets"] == list(TARGETS)
    assert data["n_features"] == 54


def test_schema_endpoint(client: TestClient) -> None:
    response = client.get("/schema")
    assert response.status_code == 200
    data = response.json()
    assert data["n_features"] == 54
    assert len(data["feature_names"]) == 54
    assert len(data["features"]) == 54
    assert set(data["targets"].keys()) == set(TARGETS)
    for forbidden in ("Cath", "LAD", "LCX", "RCA", "Exertional CP"):
        assert forbidden not in data["features"]


def test_openapi_and_cors(client: TestClient) -> None:
    openapi_resp = client.get("/openapi.json")
    assert openapi_resp.status_code == 200
    assert "/predict" in openapi_resp.json()["paths"]

    cors_resp = client.options(
        "/predict",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert cors_resp.status_code == 200
    assert cors_resp.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_predict_partial_patient_payload(client: TestClient) -> None:
    payload = {
        "Age": 64,
        "Sex": "Male",
        "DM": 1,
        "HTN": 1,
        "Typical Chest Pain": 1,
        "Atypical": "N",
        "EF-TTE": 45,
        "Region RWMA": 2,
        "St Depression": 1,
        "Tinversion": 1,
        "VHD": "mild",
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 200
    body = response.json()
    _assert_valid_prediction_response(body)

    cath_values = {f["name"]: f["value"] for f in body["explanations"]["Cath"]["features"]}
    assert cath_values["Age"] == 64.0
    assert cath_values["Sex"] == "Male"
    assert cath_values["VHD"] == "mild"


def test_predict_full_patient_payload(client: TestClient) -> None:
    X, _ = load_data("Cath")
    sample_row = X.iloc[0].to_dict()
    payload = {
        k: (v.item() if hasattr(v, "item") else v)
        for k, v in sample_row.items()
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 200
    _assert_valid_prediction_response(response.json())


@pytest.mark.parametrize(
    "bad_payload",
    [
        {"Sex": "Unknown"},
        {"VHD": "Critical"},
        {"Age": "sixty"},
        {"Cath": "CAD"},
        {"Exertional CP": 0},
        {"unexpected_feature": 42},
    ],
)
def test_predict_invalid_payloads_return_422(
    client: TestClient,
    bad_payload: dict,
) -> None:
    response = client.post("/predict", json=bad_payload)
    assert response.status_code == 422


def test_parse_cors_origins_env_helper() -> None:
    parsed = _parse_cors_origins(
        " http://localhost:5173 , https://cardio.vercel.app , "
    )
    assert parsed == ["http://localhost:5173", "https://cardio.vercel.app"]
