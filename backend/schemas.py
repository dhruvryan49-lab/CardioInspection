"""Pydantic v2 request and response schemas for CardioInspection API."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Annotated, Any, Literal, Optional, Union

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    create_model,
    model_validator,
)

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MODELS_DIR = Path(
    os.environ.get("CARDIO_MODELS_DIR", PROJECT_ROOT / "models")
)
DEFAULT_METADATA_PATH = DEFAULT_MODELS_DIR / "metadata.json"

EXCLUDED_LEAKAGE_FIELDS: tuple[str, ...] = (
    "Cath",
    "LAD",
    "LCX",
    "RCA",
    "Exertional CP",
)

CLINICAL_DISCLAIMER = (
    "Clinical Decision-Support & Educational Use Only: Predictions represent "
    "model-estimated probabilities trained on retrospective clinical data and "
    "do not constitute a definitive medical diagnosis or replace clinical "
    "judgment, coronary angiography, or physician evaluation."
)

RiskTier = Literal["low", "moderate", "high"]
TargetName = Literal["Cath", "LAD", "LCX", "RCA"]


def load_metadata(metadata_path: Path = DEFAULT_METADATA_PATH) -> dict[str, Any]:
    """Load exported model metadata schema from disk."""
    with open(metadata_path, "r", encoding="utf-8") as f:
        return json.load(f)


class PatientInputBase(BaseModel):
    """Base model enforcing strict payload keys and blocking leakage columns."""

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="before")
    @classmethod
    def reject_leakage_fields(cls, data: Any) -> Any:
        if isinstance(data, dict):
            leaked = [k for k in EXCLUDED_LEAKAGE_FIELDS if k in data]
            if leaked:
                raise ValueError(
                    "Target-leakage / excluded fields are not permitted in "
                    f"inference payloads: {leaked}"
                )
        return data


def build_patient_input_model(metadata: dict[str, Any]) -> type[PatientInputBase]:
    """Build a Pydantic v2 request model dynamically from models/metadata.json."""
    features_meta = metadata["features"]
    feature_names = metadata["feature_names"]

    field_definitions: dict[str, tuple[Any, Any]] = {}
    for name in feature_names:
        spec = features_meta[name]
        if spec["dtype"] == "numerical":
            field_type = Annotated[
                Optional[float],
                Field(
                    default=None,
                    allow_inf_nan=False,
                    description=(
                        f"Numerical clinical feature (training median={spec['median']}, "
                        f"range=[{spec['min']}, {spec['max']}])."
                    ),
                ),
            ]
            field_definitions[name] = (field_type, None)
        elif spec["dtype"] == "categorical":
            categories = tuple(spec["categories"])
            literal_type = Literal[categories]  # type: ignore[valid-type]
            field_type = Annotated[
                Optional[literal_type],
                Field(
                    default=None,
                    description=(
                        f"Categorical clinical feature (allowed={list(categories)}, "
                        f"default mode='{spec['mode']}')."
                    ),
                ),
            ]
            field_definitions[name] = (field_type, None)
        else:
            raise ValueError(
                f"Unsupported dtype '{spec['dtype']}' for feature '{name}'."
            )

    return create_model(
        "PatientInput",
        __base__=PatientInputBase,
        **field_definitions,
    )


PatientInput = build_patient_input_model(load_metadata())


class HealthResponse(BaseModel):
    """Response model for GET /health."""

    status: Literal["ok"]
    model_type: str
    targets: list[str]
    n_features: int


class TargetPrediction(BaseModel):
    """Binary classification probability, label, and risk tier for a target."""

    probability: float = Field(ge=0.0, le=1.0)
    prediction: int = Field(ge=0, le=1)
    risk_tier: RiskTier


class VesselPredictions(BaseModel):
    """Per-vessel stenosis risk predictions for LAD, LCX, and RCA."""

    LAD: TargetPrediction
    LCX: TargetPrediction
    RCA: TargetPrediction


class FeatureContribution(BaseModel):
    """Aggregated raw-feature SHAP attribution entry."""

    name: str
    value: Union[float, int, str, None]
    shap_value: float = Field(allow_inf_nan=False)


class TargetExplanation(BaseModel):
    """SHAP baseline and sorted per-feature attributions for one target."""

    base_value: float = Field(allow_inf_nan=False)
    features: list[FeatureContribution]


class PredictResponse(BaseModel):
    """Full CAD + vessel-specific prediction and SHAP response contract."""

    overall_cad: TargetPrediction
    vessels: VesselPredictions
    explanations: dict[TargetName, TargetExplanation]
    disclaimer: str = CLINICAL_DISCLAIMER
