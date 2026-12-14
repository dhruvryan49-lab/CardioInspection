import argparse
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.optimize import brentq, minimize
from scipy.special import expit
from sklearn.metrics import brier_score_loss


EVALUATION_DIR = Path("data/processed/evaluation")
CALIBRATION_DIR = EVALUATION_DIR / "calibration"

TARGETS = ["Cath", "LAD", "LCX", "RCA"]

MODEL_SPECS = {
    "Logistic Regression": "logistic_regression",
    "XGBoost": "xgboost",
}


def validate_unique_patients(
    df,
    expected_patient_count=None,
    context="calibration",
):
    """Validate and assert that every row represents a unique patient."""
    if df.empty:
        raise ValueError(f"Empty DataFrame provided for {context}.")
    if df["index"].isna().any():
        raise ValueError(
            f"Missing patient indices detected in {context}."
        )

    patient_counts = df.groupby("index", dropna=False).size()
    duplicated = patient_counts[patient_counts != 1].index.tolist()

    assert not df["index"].duplicated().any(), (
        f"Duplicate patient indices detected in {context}: {duplicated}"
    )
    assert df["index"].nunique() == len(df), (
        f"Patient count mismatch in {context}: "
        f"{df['index'].nunique()} unique vs {len(df)} rows."
    )
    if expected_patient_count is not None:
        assert len(df) == expected_patient_count, (
            f"Expected {expected_patient_count} unique patients in {context}, "
            f"found {len(df)}."
        )


def calibration_in_the_large(y_true, probability):
    """Calibration-in-the-large: logistic intercept with slope fixed at 1.

    Positive value -> predictions tend to underestimate risk.
    Negative value -> predictions tend to overestimate risk.
    """
    p = np.clip(np.asarray(probability, dtype=float), 1e-6, 1.0 - 1e-6)
    y = np.asarray(y_true, dtype=float)
    logit_p = np.log(p / (1.0 - p))

    observed_rate = float(np.mean(y))
    if observed_rate == 0.0:
        return float("-inf")
    if observed_rate == 1.0:
        return float("inf")

    # The score equation is monotonic; brentq solves the fixed-slope
    # likelihood equation robustly without unstable Newton steps.
    def score(alpha):
        return float(np.mean(expit(logit_p + alpha)) - observed_rate)

    return float(brentq(score, -100.0, 100.0))


def calibration_slope(y_true, probability):
    """Cox calibration regression: logit(Y) ~ intercept + slope * logit(p).

    Estimated via unpenalized binomial maximum likelihood.
    """
    eps = 1e-6
    p = np.clip(np.asarray(probability, dtype=float), eps, 1.0 - eps)
    y = np.asarray(y_true, dtype=float)
    logit_p = np.log(p / (1.0 - p))

    def neg_log_likelihood(params):
        intercept, slope = params
        eta = intercept + slope * logit_p
        return float(np.sum(np.logaddexp(0.0, eta) - y * eta))

    def grad(params):
        intercept, slope = params
        diff = expit(intercept + slope * logit_p) - y
        return np.array(
            [np.sum(diff), np.sum(diff * logit_p)],
            dtype=float,
        )

    result = minimize(
        neg_log_likelihood,
        x0=np.array([0.0, 1.0]),
        jac=grad,
        method="BFGS",
        options={"gtol": 1e-6},
    )
    if not result.success or not np.isfinite(result.x).all():
        result = minimize(
            neg_log_likelihood,
            x0=np.array([0.0, 1.0]),
            jac=grad,
            method="L-BFGS-B",
        )
    if not result.success or not np.isfinite(result.x).all():
        raise RuntimeError(
            f"Cox calibration optimization failed: {result.message}"
        )

    intercept, slope = result.x
    return float(slope), float(intercept)


def calculate_ece(y_true, probability, n_bins=5):
    """Compute equal-width Expected Calibration Error (ECE) and bin table."""
    if n_bins < 2:
        raise ValueError(f"n_bins must be >= 2, got {n_bins}.")

    y_true = np.asarray(y_true, dtype=float)
    probability = np.asarray(probability, dtype=float)
    bin_edges = np.linspace(0.0, 1.0, n_bins + 1)

    ece = 0.0
    total = len(y_true)
    rows = []

    for i in range(n_bins):
        bin_lower = float(bin_edges[i])
        bin_upper = float(bin_edges[i + 1])

        if i == n_bins - 1:
            mask = (probability >= bin_lower) & (probability <= bin_upper)
        else:
            mask = (probability >= bin_lower) & (probability < bin_upper)

        count = int(np.sum(mask))
        if count == 0:
            continue

        mean_probability = float(np.mean(probability[mask]))
        observed_fraction = float(np.mean(y_true[mask]))
        abs_error = abs(mean_probability - observed_fraction)
        ece += (count / total) * abs_error

        rows.append(
            {
                "bin": i + 1,
                "bin_lower": bin_lower,
                "bin_upper": bin_upper,
                "count": count,
                "mean_predicted_probability": mean_probability,
                "observed_positive_fraction": observed_fraction,
                "absolute_calibration_error": abs_error,
            }
        )

    return float(ece), pd.DataFrame(rows)


def _load_csv_with_columns(path, required_columns):
    """Load CSV and verify required schema columns are present."""
    if not path.exists():
        raise FileNotFoundError(f"Expected prediction file not found: {path}")

    df = pd.read_csv(path)
    missing = set(required_columns) - set(df.columns)
    if missing:
        raise ValueError(
            f"Missing required columns in {path}: {sorted(missing)}"
        )
    return df


def load_oof(path):
    """Load per-fold/per-repeat OOF predictions CSV."""
    return _load_csv_with_columns(
        path,
        {"repeat", "fold", "index", "y_true", "probability"},
    )


def load_aggregated_oof(path):
    """Load patient-level aggregated OOF predictions CSV (N unique rows)."""
    df = _load_csv_with_columns(
        path,
        {"index", "y_true", "probability"},
    )
    validate_unique_patients(df, context=f"aggregated OOF ({path.name})")
    return df


def compute_calibration_metrics(
    df,
    n_bins=5,
    expected_patient_count=None,
    context="calibration",
):
    """Compute calibration metrics after asserting one row per unique patient."""
    validate_unique_patients(
        df,
        expected_patient_count=expected_patient_count,
        context=context,
    )

    y = df["y_true"].to_numpy(dtype=float)
    p = df["probability"].to_numpy(dtype=float)

    if np.isnan(y).any() or np.isnan(p).any():
        raise ValueError(f"NaN values encountered in {context}.")
    if np.any((p < 0.0) | (p > 1.0)):
        raise ValueError(
            f"Predicted probabilities outside [0, 1] in {context}."
        )

    brier = float(brier_score_loss(y, p))
    intercept = calibration_in_the_large(y, p)
    slope, unconstrained_intercept = calibration_slope(y, p)
    ece, bins = calculate_ece(y, p, n_bins=n_bins)

    metrics = {
        "samples": int(len(df)),
        "n_bins": int(n_bins),
        "brier_score": brier,
        "calibration_in_the_large": intercept,
        "calibration_slope": slope,
        "unconstrained_intercept": unconstrained_intercept,
        "ece": ece,
        "mean_predicted_probability": float(np.mean(p)),
        "observed_positive_fraction": float(np.mean(y)),
    }
    return metrics, bins


def patient_bootstrap(df, n_bootstrap=2000, seed=42, expected_patient_count=None):
    """Patient-level bootstrap conditioned on fixed per-repeat OOF predictions.

    Note: Resampling is performed with replacement across unique patients within
    one repeat; resulting CIs capture test-set sampling variance conditioned on
    fixed OOF predictions, not model refitting variance.
    """
    validate_unique_patients(
        df,
        expected_patient_count=expected_patient_count,
        context="bootstrap input repeat",
    )

    rng = np.random.default_rng(seed)
    patients = df["index"].to_numpy()
    n_patients = len(patients)
    indexed_df = df.set_index("index")

    results = []
    for _ in range(n_bootstrap):
        sampled_patients = rng.choice(
            patients,
            size=n_patients,
            replace=True,
        )
        sampled = indexed_df.loc[sampled_patients]
        y = sampled["y_true"].to_numpy(dtype=float)
        p = sampled["probability"].to_numpy(dtype=float)

        if len(np.unique(y)) < 2:
            continue

        slope, _ = calibration_slope(y, p)
        results.append(
            {
                "brier_score": float(brier_score_loss(y, p)),
                "calibration_slope": slope,
                "calibration_in_the_large": calibration_in_the_large(y, p),
            }
        )

    return pd.DataFrame(results)


def summarize(values):
    """Return mean, sample std (ddof=1), min, and max across repeats."""
    arr = np.asarray(values, dtype=float)
    return {
        "mean": float(np.mean(arr)),
        "std": float(np.std(arr, ddof=1)),
        "min": float(np.min(arr)),
        "max": float(np.max(arr)),
    }


def plot_calibration_curves(secondary_results, target, n_bins, output_path):
    """Plot secondary ensemble-style calibration curves from aggregated OOF."""
    fig, ax = plt.subplots(figsize=(7.5, 6.5))

    ax.plot(
        [0.0, 1.0],
        [0.0, 1.0],
        linestyle="--",
        color="gray",
        linewidth=1.2,
        label="Perfect calibration",
    )

    n_patients = None
    for model_name, result in secondary_results.items():
        bins_df = result["bins"]
        metrics = result["metrics"]
        n_patients = metrics["samples"]

        label = (
            f"{model_name} "
            f"(Brier={metrics['brier_score']:.3f}, "
            f"CITL={metrics['calibration_in_the_large']:+.3f}, "
            f"Slope={metrics['calibration_slope']:.2f}, "
            f"ECE={metrics['ece']:.3f})"
        )
        ax.plot(
            bins_df["mean_predicted_probability"],
            bins_df["observed_positive_fraction"],
            marker="o",
            linewidth=2.0,
            markersize=6,
            label=label,
        )

    ax.set_xlim(0.0, 1.0)
    ax.set_ylim(0.0, 1.0)
    ax.set_xlabel("Mean predicted probability")
    ax.set_ylabel("Observed positive fraction")
    ax.set_title(
        f"{target} — Calibration Curves (Secondary Ensemble-Style Analysis)\n"
        f"5-repeat averaged OOF predictions per patient (N = {n_patients}, {n_bins} bins)"
    )
    ax.grid(True, alpha=0.3)
    ax.legend(loc="lower right", fontsize=8.5, frameon=True)

    fig.text(
        0.5,
        0.01,
        "Note: Curve uses averaged OOF probabilities (ensemble-style); "
        "primary calibration metrics are computed per repeat.",
        ha="center",
        fontsize=8,
        color="dimgray",
    )

    plt.tight_layout(rect=[0, 0.03, 1, 1])
    plt.savefig(output_path, dpi=150, bbox_inches="tight")
    plt.close(fig)


def _evaluate_primary_repeats(model_name, safe_name, target, oof_df, n_bins):
    """Run primary per-repeat calibration analysis and per-repeat bootstrap."""
    repeats = sorted(oof_df["repeat"].unique())
    expected_patients = int(oof_df["index"].nunique())

    if len(oof_df) != len(repeats) * expected_patients:
        raise ValueError(
            f"{model_name}: expected {len(repeats) * expected_patients} rows "
            f"({len(repeats)} repeats x {expected_patients} patients), "
            f"found {len(oof_df)}."
        )

    print(f"Patients (N)     : {expected_patients}")
    print(f"Repeats          : {len(repeats)}")
    print(f"Total OOF rows   : {len(oof_df)} (never pooled for metrics)")

    repeat_results = []
    all_bins = []
    bootstrap_results = []

    for repeat in repeats:
        repeat_df = oof_df[oof_df["repeat"] == repeat].copy()
        metrics, bins = compute_calibration_metrics(
            repeat_df,
            n_bins=n_bins,
            expected_patient_count=expected_patients,
            context=f"{model_name} repeat {repeat}",
        )
        metrics["repeat"] = int(repeat)
        repeat_results.append(metrics)

        bins["repeat"] = int(repeat)
        bins["n_bins"] = int(n_bins)
        bins["analysis_scope"] = "primary_per_repeat"
        all_bins.append(bins)

        print(f"\nRepeat {repeat} (N = {metrics['samples']})")
        print("-" * 40)
        print(f"Brier score              : {metrics['brier_score']:.6f}")
        print(
            "Calibration-in-the-large : "
            f"{metrics['calibration_in_the_large']:.6f}"
        )
        print(
            f"Calibration slope        : "
            f"{metrics['calibration_slope']:.6f}"
        )
        print(f"ECE ({n_bins} bins)             : {metrics['ece']:.6f}")

    results_df = pd.DataFrame(repeat_results)

    print("\n" + "-" * 70)
    print("PRIMARY REPEAT-WISE SUMMARY (mean ± std across 5 repeats)")
    print("-" * 70)

    metric_cols = [
        "brier_score",
        "calibration_in_the_large",
        "calibration_slope",
        "unconstrained_intercept",
        "ece",
        "mean_predicted_probability",
        "observed_positive_fraction",
    ]
    summary_stats = {}
    for col in metric_cols:
        summary_stats[col] = summarize(results_df[col])

    for col in [
        "brier_score",
        "calibration_in_the_large",
        "calibration_slope",
        "ece",
    ]:
        s = summary_stats[col]
        print(
            f"{col:28}: "
            f"{s['mean']:.6f} ± {s['std']:.6f} "
            f"(range {s['min']:.6f}–{s['max']:.6f})"
        )

    print("\nPATIENT-LEVEL BOOTSTRAP PER REPEAT (95% CI, fixed OOF predictions)")
    print("-" * 70)

    for idx, repeat in enumerate(repeats):
        repeat_df = oof_df[oof_df["repeat"] == repeat].copy()
        repeat_metrics = repeat_results[idx]

        boot = patient_bootstrap(
            repeat_df,
            n_bootstrap=2000,
            seed=42 + int(repeat),
            expected_patient_count=expected_patients,
        )

        for col in [
            "brier_score",
            "calibration_slope",
            "calibration_in_the_large",
        ]:
            lower = float(boot[col].quantile(0.025))
            upper = float(boot[col].quantile(0.975))
            estimate = repeat_metrics[col]
            print(
                f"Repeat {repeat} | {col:24}: "
                f"{estimate:.6f} [{lower:.6f}, {upper:.6f}]"
            )

        boot["repeat"] = int(repeat)
        bootstrap_results.append(boot)

    repeatwise_path = CALIBRATION_DIR / f"{target}_{safe_name}_repeatwise.csv"
    repeat_bins_path = (
        CALIBRATION_DIR / f"{target}_{safe_name}_repeatwise_bins.csv"
    )
    bootstrap_path = CALIBRATION_DIR / f"{target}_{safe_name}_bootstrap.csv"

    results_df.to_csv(repeatwise_path, index=False)
    pd.concat(all_bins, ignore_index=True).to_csv(repeat_bins_path, index=False)
    pd.concat(bootstrap_results, ignore_index=True).to_csv(
        bootstrap_path,
        index=False,
    )

    print(f"\nSaved primary repeat-wise CSV : {repeatwise_path}")
    print(f"Saved primary bin-level CSV   : {repeat_bins_path}")
    print(f"Saved repeat bootstrap CSV    : {bootstrap_path}")

    return expected_patients, summary_stats


def _evaluate_secondary_aggregated(
    model_name,
    safe_name,
    target,
    agg_df,
    expected_patients,
    n_bins,
):
    """Run secondary ensemble-style calibration on aggregated OOF (N rows)."""
    metrics, bins = compute_calibration_metrics(
        agg_df,
        n_bins=n_bins,
        expected_patient_count=expected_patients,
        context=f"{model_name} secondary aggregated OOF",
    )

    bins["n_bins"] = int(n_bins)
    bins["analysis_scope"] = "secondary_aggregated_ensemble"

    agg_bins_path = (
        CALIBRATION_DIR
        / f"{target}_{safe_name}_aggregated_calibration_bins.csv"
    )
    bins.to_csv(agg_bins_path, index=False)

    print("\n" + "-" * 70)
    print(
        "SECONDARY ANALYSIS — 5-repeat averaged OOF predictions "
        f"(Ensemble-Style, N = {metrics['samples']})"
    )
    print("-" * 70)
    print(f"Brier score              : {metrics['brier_score']:.6f}")
    print(
        "Calibration-in-the-large : "
        f"{metrics['calibration_in_the_large']:.6f}"
    )
    print(f"Calibration slope        : {metrics['calibration_slope']:.6f}")
    print(f"ECE ({n_bins} bins)             : {metrics['ece']:.6f}")
    print(f"Saved secondary bin CSV  : {agg_bins_path}")

    return metrics, bins


def _build_summary_rows(model_key, target, expected_patients, n_bins, summary_stats, sec_metrics):
    """Build primary (mean/std across repeats) and secondary summary rows."""
    metric_keys = [
        "brier_score",
        "calibration_in_the_large",
        "calibration_slope",
        "unconstrained_intercept",
        "ece",
        "mean_predicted_probability",
        "observed_positive_fraction",
    ]

    mean_row = {
        "model": model_key,
        "target": target,
        "analysis_scope": "primary_repeatwise_mean",
        "samples": expected_patients,
        "n_bins": n_bins,
    }
    std_row = {
        "model": model_key,
        "target": target,
        "analysis_scope": "primary_repeatwise_std",
        "samples": expected_patients,
        "n_bins": n_bins,
    }
    for key in metric_keys:
        mean_row[key] = summary_stats[key]["mean"]
        std_row[key] = summary_stats[key]["std"]

    sec_row = {
        "model": model_key,
        "target": target,
        "analysis_scope": "secondary_aggregated_ensemble",
        "samples": sec_metrics["samples"],
        "n_bins": n_bins,
    }
    for key in metric_keys:
        sec_row[key] = sec_metrics[key]

    return [mean_row, std_row, sec_row]


def main():
    parser = argparse.ArgumentParser(
        description="Repeat-aware calibration analysis for CardioInspection"
    )
    parser.add_argument(
        "--target",
        type=str,
        default="Cath",
        choices=TARGETS,
        help="The prediction target to evaluate.",
    )
    parser.add_argument(
        "--n-bins",
        type=int,
        default=5,
        help="Number of equal-width calibration bins for ECE and curves.",
    )
    args = parser.parse_args()

    if args.n_bins < 2:
        parser.error("--n-bins must be >= 2.")

    target = args.target
    n_bins = args.n_bins

    print("=" * 70)
    print("CARDIOINSPECTION — REPEAT-AWARE CALIBRATION")
    print(f"TARGET: {target} | N_BINS: {n_bins}")
    print("=" * 70)

    CALIBRATION_DIR.mkdir(parents=True, exist_ok=True)

    summary_rows = []
    secondary_results = {}

    for model_name, safe_name in MODEL_SPECS.items():
        print("\n" + "=" * 70)
        print(model_name.upper())
        print("=" * 70)

        oof_path = EVALUATION_DIR / f"{target}_{safe_name}_oof_predictions.csv"
        agg_path = EVALUATION_DIR / f"{target}_{safe_name}_aggregated_oof.csv"

        oof_df = load_oof(oof_path)
        agg_df = load_aggregated_oof(agg_path)

        expected_patients, summary_stats = _evaluate_primary_repeats(
            model_name,
            safe_name,
            target,
            oof_df,
            n_bins=n_bins,
        )

        sec_metrics, sec_bins = _evaluate_secondary_aggregated(
            model_name,
            safe_name,
            target,
            agg_df,
            expected_patients=expected_patients,
            n_bins=n_bins,
        )

        secondary_results[model_name] = {
            "metrics": sec_metrics,
            "bins": sec_bins,
        }
        summary_rows.extend(
            _build_summary_rows(
                safe_name,
                target,
                expected_patients,
                n_bins,
                summary_stats,
                sec_metrics,
            )
        )

    summary_path = CALIBRATION_DIR / f"{target}_calibration_summary.csv"
    pd.DataFrame(summary_rows).to_csv(summary_path, index=False)

    plot_path = CALIBRATION_DIR / f"{target}_calibration_curve.png"
    plot_calibration_curves(secondary_results, target, n_bins, plot_path)

    print("\n" + "=" * 70)
    print(f"Saved unified calibration summary : {summary_path}")
    print(f"Saved calibration curve plot      : {plot_path}")
    print("REPEAT-AWARE CALIBRATION COMPLETE")
    print("=" * 70)


if __name__ == "__main__":
    main()
