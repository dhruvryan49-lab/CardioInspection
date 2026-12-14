"""Model loading, default imputation, prediction, and SHAP attribution service."""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.schemas import (
    CLINICAL_DISCLAIMER,
    DEFAULT_MODELS_DIR,
    FeatureContribution,
    PredictResponse,
    RiskTier,
    TargetExplanation,
    TargetPrediction,
    VesselPredictions,
    load_metadata,
)
from ml.explain import explain_patient

REQUIRED_TARGETS: tuple[str, ...] = ("Cath", "LAD", "LCX", "RCA")
PREDICTION_THRESHOLD = 0.5


@dataclass(frozen=True)
class ArtifactBundle:
    """In-memory bundle of loaded pipelines, SHAP explainers, and metadata."""

    metadata: dict[str, Any]
    model_type: str
    feature_names: list[str]
    defaults: dict[str, Any]
    targets: tuple[str, ...]
    pipelines: dict[str, Any]
    explainers: dict[str, Any]


def _build_defaults(metadata: dict[str, Any]) -> dict[str, Any]:
    """Extract median/mode fallback defaults from metadata for partial payloads."""
    defaults: dict[str, Any] = {}
    features_meta = metadata["features"]
    for name in metadata["feature_names"]:
        spec = features_meta[name]
        if spec["dtype"] == "numerical":
            defaults[name] = float(spec["median"])
        elif spec["dtype"] == "categorical":
            defaults[name] = str(spec["mode"])
        else:
            raise ValueError(
                f"Unsupported dtype '{spec['dtype']}' for feature '{name}'."
            )
    return defaults


def load_artifacts(models_dir: Path = DEFAULT_MODELS_DIR) -> ArtifactBundle:
    """Load metadata.json and all four target pipelines and SHAP explainers."""
    models_dir = Path(models_dir)
    metadata = load_metadata(models_dir / "metadata.json")
    targets_meta = metadata["targets"]

    missing = [t for t in REQUIRED_TARGETS if t not in targets_meta]
    if missing:
        raise RuntimeError(
            f"Exported metadata missing required targets: {missing}"
        )

    pipelines: dict[str, Any] = {}
    explainers: dict[str, Any] = {}
    for target in REQUIRED_TARGETS:
        target_info = targets_meta[target]
        pipeline_path = models_dir / target_info["pipeline_file"]
        explainer_path = models_dir / target_info["explainer_file"]
        pipelines[target] = joblib.load(pipeline_path)
        explainers[target] = joblib.load(explainer_path)

    return ArtifactBundle(
        metadata=metadata,
        model_type=str(metadata["model_type"]),
        feature_names=list(metadata["feature_names"]),
        defaults=_build_defaults(metadata),
        targets=REQUIRED_TARGETS,
        pipelines=pipelines,
        explainers=explainers,
    )


def build_patient_dataframe(
    payload: dict[str, Any],
    bundle: ArtifactBundle,
) -> pd.DataFrame:
    """Construct a 1-row DataFrame with training defaults for omitted features."""
    row: dict[str, Any] = {}
    for name in bundle.feature_names:
        value = payload.get(name)
        row[name] = bundle.defaults[name] if value is None else value
    return pd.DataFrame([row], columns=bundle.feature_names)


def classify_risk_tier(probability: float) -> RiskTier:
    """Bucket a calibrated probability into low, moderate, or high risk."""
    if probability < 0.30:
        return "low"
    if probability < 0.70:
        return "moderate"
    return "high"


def predict_patient(
    payload: dict[str, Any],
    bundle: ArtifactBundle,
) -> PredictResponse:
    """Run all 4 target models and return predictions plus aggregated SHAP."""
    patient_df = build_patient_dataframe(payload, bundle)

    predictions: dict[str, TargetPrediction] = {}
    explanations: dict[str, TargetExplanation] = {}

    for target in bundle.targets:
        result = explain_patient(
            pipeline=bundle.pipelines[target],
            explainer=bundle.explainers[target],
            patient_df=patient_df,
            raw_feature_names=bundle.feature_names,
        )
        prob = min(max(float(result["probability"]), 0.0), 1.0)
        predictions[target] = TargetPrediction(
            probability=prob,
            prediction=int(prob >= PREDICTION_THRESHOLD),
            risk_tier=classify_risk_tier(prob),
        )
        explanations[target] = TargetExplanation(
            base_value=float(result["base_value"]),
            features=[
                FeatureContribution(
                    name=item["feature"],
                    value=item["value"],
                    shap_value=float(item["shap_value"]),
                )
                for item in result["contributions"]
            ],
        )

    return PredictResponse(
        overall_cad=predictions["Cath"],
        vessels=VesselPredictions(
            LAD=predictions["LAD"],
            LCX=predictions["LCX"],
            RCA=predictions["RCA"],
        ),
        explanations=explanations,  # type: ignore[arg-type]
        disclaimer=CLINICAL_DISCLAIMER,
    )
