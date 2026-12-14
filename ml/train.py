import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import shap

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from ml.evaluate import (
    CONSTANT_COLUMNS,
    DATASET,
    RANDOM_STATE,
    TARGET_COLUMNS,
    TARGETS,
    build_logistic_pipeline,
    build_xgboost_pipeline,
    load_data,
)
from ml.explain import transform_for_shap


DEFAULT_MODELS_DIR = PROJECT_ROOT / "models"

TARGET_LABELS = {
    "Cath": "Overall CAD (Cath)",
    "LAD": "LAD Stenosis",
    "LCX": "LCX Stenosis",
    "RCA": "RCA Stenosis",
}


def build_feature_schema(X):
    """Build per-feature metadata schema matching evaluate.py dtypes."""
    categorical_cols = set(
        X.select_dtypes(include=["object", "string", "category"]).columns
    )
    numerical_cols = set(X.select_dtypes(include=["number"]).columns)

    uncovered = [
        col for col in X.columns
        if col not in categorical_cols and col not in numerical_cols
    ]
    if uncovered:
        raise ValueError(
            f"Unsupported feature dtypes for columns: {uncovered}"
        )

    schema = {}
    for col in X.columns:
        series = X[col]
        if col in numerical_cols:
            schema[col] = {
                "dtype": "numerical",
                "median": float(series.median()),
                "min": float(series.min()),
                "max": float(series.max()),
            }
        else:
            non_null = series.dropna().astype(str)
            if non_null.empty:
                raise ValueError(
                    f"Categorical feature '{col}' has no non-null values."
                )
            schema[col] = {
                "dtype": "categorical",
                "categories": sorted(non_null.unique().tolist()),
                "mode": str(non_null.mode().iloc[0]),
            }

    return schema


def build_pipeline(model_type, X):
    """Instantiate production preprocessing + classifier pipeline."""
    if model_type == "xgboost":
        return build_xgboost_pipeline(X)
    if model_type == "logistic_regression":
        return build_logistic_pipeline(X)
    raise ValueError(f"Unsupported model_type: {model_type}")


def build_explainer(model_type, fitted_pipeline, X):
    """Fit SHAP explainer on the preprocessed full-dataset feature matrix."""
    fitted_model = fitted_pipeline.named_steps["model"]
    X_dense = transform_for_shap(fitted_pipeline, X)
    if model_type == "xgboost":
        explainer = shap.TreeExplainer(fitted_model)
        # Trigger lazy expected_value initialization before serializing.
        explainer.shap_values(X_dense[:1])
        return explainer
    if model_type == "logistic_regression":
        return shap.LinearExplainer(fitted_model, X_dense)
    raise ValueError(f"Unsupported model_type: {model_type}")


def train_and_export(model_type="xgboost", output_dir=DEFAULT_MODELS_DIR):
    """Train final models for all 4 targets and export artifacts + metadata."""
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    print("=" * 70)
    print("CARDIOINSPECTION — PRODUCTION MODEL TRAINING")
    print(f"MODEL TYPE : {model_type}")
    print(f"OUTPUT DIR : {output_dir}")
    print("=" * 70)

    feature_names = None
    feature_schema = None
    n_samples = None
    targets_metadata = {}

    for target, mapping in TARGETS.items():
        print("\n" + "-" * 70)
        print(f"TRAINING TARGET: {target}")
        print("-" * 70)

        X, y = load_data(target)

        if feature_names is None:
            feature_names = list(X.columns)
            feature_schema = build_feature_schema(X)
            n_samples = int(len(X))
        else:
            if list(X.columns) != feature_names:
                raise RuntimeError(
                    f"Feature mismatch across targets for '{target}'."
                )

        pipeline = build_pipeline(model_type, X)
        pipeline.fit(X, y)

        explainer = build_explainer(model_type, pipeline, X)

        pipeline_filename = f"{target}_pipeline.joblib"
        explainer_filename = f"{target}_explainer.joblib"

        pipeline_path = output_dir / pipeline_filename
        explainer_path = output_dir / explainer_filename

        joblib.dump(pipeline, pipeline_path)
        joblib.dump(explainer, explainer_path)

        pos_label = next(k for k, v in mapping.items() if v == 1)
        neg_label = next(k for k, v in mapping.items() if v == 0)
        pos_count = int((y == 1).sum())
        neg_count = int((y == 0).sum())

        targets_metadata[target] = {
            "label": TARGET_LABELS[target],
            "class_mapping": dict(mapping),
            "positive_class": pos_label,
            "negative_class": neg_label,
            "positive_count": pos_count,
            "negative_count": neg_count,
            "prevalence": float(pos_count / len(y)),
            "pipeline_file": pipeline_filename,
            "explainer_file": explainer_filename,
        }

        print(f"Saved pipeline  : {pipeline_path}")
        print(f"Saved explainer : {explainer_path}")

    metadata = {
        "model_type": model_type,
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "random_state": RANDOM_STATE,
        "dataset": DATASET.as_posix(),
        "n_samples": n_samples,
        "n_features": len(feature_names),
        "excluded_columns": TARGET_COLUMNS + CONSTANT_COLUMNS,
        "feature_names": feature_names,
        "features": feature_schema,
        "targets": targets_metadata,
    }

    metadata_path = output_dir / "metadata.json"
    with open(metadata_path, "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    print("\n" + "=" * 70)
    print(f"Saved metadata  : {metadata_path}")
    print("PRODUCTION TRAINING COMPLETE")
    print("=" * 70)

    return metadata_path


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Train final CardioInspection models for Cath, LAD, LCX, and RCA "
            "and export pipelines, SHAP explainers, and metadata."
        )
    )
    parser.add_argument(
        "--model",
        type=str,
        default="xgboost",
        choices=["xgboost", "logistic_regression"],
        help="Model family to train and export (default: xgboost).",
    )
    parser.add_argument(
        "--output-dir",
        type=str,
        default=str(DEFAULT_MODELS_DIR),
        help="Directory to write exported model artifacts and metadata.json.",
    )
    args = parser.parse_args()

    train_and_export(
        model_type=args.model,
        output_dir=Path(args.output_dir),
    )


if __name__ == "__main__":
    main()
