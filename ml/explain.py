import numpy as np
import scipy.sparse as sp


def transform_for_shap(pipeline, input_df):
    """Run fitted preprocessor and return a dense float64 matrix for SHAP."""
    preprocessor = pipeline.named_steps["preprocessor"]
    transformed = preprocessor.transform(input_df)
    if sp.issparse(transformed):
        return transformed.toarray().astype(np.float64)
    return np.asarray(transformed, dtype=np.float64)


def build_feature_groups(preprocessor, raw_feature_names):
    """Map transformed ColumnTransformer slices back to raw clinical features."""
    feature_slices = {}
    offset = 0

    for name, transformer, cols in preprocessor.transformers_:
        if name == "remainder" and transformer == "drop":
            continue

        if hasattr(transformer, "named_steps") and "onehot" in transformer.named_steps:
            ohe = transformer.named_steps["onehot"]
            for col, cats in zip(cols, ohe.categories_):
                width = len(cats)
                feature_slices[col] = slice(offset, offset + width)
                offset += width
        else:
            for col in cols:
                feature_slices[col] = slice(offset, offset + 1)
                offset += 1

    missing = [col for col in raw_feature_names if col not in feature_slices]
    if missing:
        raise ValueError(
            f"Preprocessor did not map raw features: {missing}"
        )

    expected_width = len(preprocessor.get_feature_names_out())
    if offset != expected_width:
        raise RuntimeError(
            f"Transformed feature width mismatch: mapped {offset}, "
            f"expected {expected_width}."
        )

    return [(col, feature_slices[col]) for col in raw_feature_names]


def get_raw_margin(pipeline, X_dense):
    """Return raw log-odds margin for the fitted classifier."""
    model = pipeline.named_steps["model"]
    if hasattr(model, "decision_function"):
        return np.asarray(model.decision_function(X_dense), dtype=np.float64)
    return np.asarray(
        model.predict(X_dense, output_margin=True),
        dtype=np.float64,
    )


def extract_base_value(explainer):
    """Normalize SHAP expected_value to a scalar float for positive class."""
    ev = explainer.expected_value
    arr = np.asarray(ev, dtype=np.float64).ravel()
    if arr.size == 1:
        return float(arr[0])
    if arr.size == 2:
        return float(arr[1])
    raise ValueError(f"Unexpected SHAP expected_value shape: {np.shape(ev)}")


def _extract_positive_shap_row(raw_shap):
    """Normalize shap_values output for 1 row into a 1-D vector."""
    if isinstance(raw_shap, list):
        arr = np.asarray(raw_shap[-1], dtype=np.float64)
    else:
        arr = np.asarray(raw_shap, dtype=np.float64)

    if arr.ndim == 3 and arr.shape[-1] == 2:
        arr = arr[:, :, 1]
    if arr.ndim == 2:
        if arr.shape[0] != 1:
            raise ValueError(f"Expected 1 sample row, got {arr.shape[0]}.")
        return arr[0]
    if arr.ndim == 1:
        return arr
    raise ValueError(f"Unexpected SHAP values shape: {arr.shape}")


def _to_python_scalar(value):
    """Convert pandas/numpy scalars to clean JSON-compatible Python values."""
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return None
    if hasattr(value, "item"):
        return value.item()
    return value


def explain_patient(pipeline, explainer, patient_df, raw_feature_names):
    """Compute prediction and 54-feature aggregated SHAP explanation for 1 row."""
    if len(patient_df) != 1:
        raise ValueError(
            f"explain_patient expects exactly 1 row, got {len(patient_df)}."
        )

    ordered_df = patient_df[list(raw_feature_names)]
    probability = float(pipeline.predict_proba(ordered_df)[:, 1][0])

    X_dense = transform_for_shap(pipeline, ordered_df)
    raw_margin = float(get_raw_margin(pipeline, X_dense)[0])

    # Compute SHAP values before reading expected_value: shap.TreeExplainer
    # updates expected_value lazily on its first shap_values() call.
    raw_shap = explainer.shap_values(X_dense)
    base_value = extract_base_value(explainer)
    shap_row = _extract_positive_shap_row(raw_shap)

    preprocessor = pipeline.named_steps["preprocessor"]
    feature_groups = build_feature_groups(preprocessor, raw_feature_names)

    aggregated_shap = {}
    for feature_name, col_slice in feature_groups:
        val = float(np.sum(shap_row[col_slice]))
        if np.isnan(val):
            raise ValueError(
                f"NaN SHAP contribution computed for '{feature_name}'."
            )
        aggregated_shap[feature_name] = val

    row_series = ordered_df.iloc[0]
    contributions = [
        {
            "feature": name,
            "value": _to_python_scalar(row_series[name]),
            "shap_value": aggregated_shap[name],
        }
        for name in sorted(
            raw_feature_names,
            key=lambda f: abs(aggregated_shap[f]),
            reverse=True,
        )
    ]

    return {
        "probability": probability,
        "raw_margin": raw_margin,
        "base_value": base_value,
        "shap_values": aggregated_shap,
        "contributions": contributions,
    }
