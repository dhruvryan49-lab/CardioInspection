"""FastAPI application entrypoint for CardioInspection inference API."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from backend.inference import ArtifactBundle, load_artifacts, predict_patient
from backend.schemas import (
    DEFAULT_MODELS_DIR,
    HealthResponse,
    PatientInput,
    PredictResponse,
)

DEFAULT_CORS_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173"


def _parse_cors_origins(raw_origins: str) -> list[str]:
    """Parse comma-separated CORS origins from environment configuration."""
    return [origin.strip() for origin in raw_origins.split(",") if origin.strip()]


ALLOWED_ORIGINS = _parse_cors_origins(
    os.environ.get("CORS_ORIGINS", DEFAULT_CORS_ORIGINS)
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load model pipelines, SHAP explainers, and metadata once at startup."""
    models_dir = Path(os.environ.get("CARDIO_MODELS_DIR", DEFAULT_MODELS_DIR))
    app.state.bundle = load_artifacts(models_dir)
    try:
        yield
    finally:
        app.state.bundle = None


app = FastAPI(
    title="CardioInspection API",
    description=(
        "Clinical decision-support and educational CAD & vessel-specific "
        "stenosis risk prediction API with SHAP explainability."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _get_bundle(request: Request) -> ArtifactBundle:
    bundle = getattr(request.app.state, "bundle", None)
    if bundle is None:
        raise HTTPException(
            status_code=503,
            detail="Model artifacts are not loaded.",
        )
    return bundle


@app.get("/health", response_model=HealthResponse)
def health(request: Request) -> HealthResponse:
    """Return service readiness, active model family, and loaded targets."""
    bundle = _get_bundle(request)
    return HealthResponse(
        status="ok",
        model_type=bundle.model_type,
        targets=list(bundle.targets),
        n_features=len(bundle.feature_names),
    )


@app.get("/schema")
def schema(request: Request) -> dict[str, Any]:
    """Return exported models/metadata.json schema for dynamic frontend forms."""
    bundle = _get_bundle(request)
    return bundle.metadata


@app.post("/predict", response_model=PredictResponse)
def predict(patient: PatientInput, request: Request) -> PredictResponse:
    """Predict overall CAD and LAD/LCX/RCA stenosis risk with SHAP breakdowns."""
    bundle = _get_bundle(request)
    return predict_patient(patient.model_dump(), bundle)
