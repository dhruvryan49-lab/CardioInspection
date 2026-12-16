# CardioInspection — Experiment & Calibration Log

This document records the experimental methodology, leakage guards, feature engineering, repeated cross-validation benchmarks, and probability calibration results across all four clinical angiography targets (`Cath`, `LAD`, `LCX`, `RCA`).

---

## 1. Dataset & Leakage Controls

- **Source**: Extension of Z-Alizadeh Sani Coronary Artery Disease dataset (`data/raw/extention of Z-Alizadeh sani dataset.xlsx`, UCI Repository ID `411`).
- **Cohort Size**: `303` unique patients, `59` raw columns, zero missing values at raw load time.
- **Categorical Normalization**: `Sex` values are whitespace-trimmed and normalized in-pipeline (`"Fmale" -> "Female"`), preserving the raw file untouched.
- **Target-Leakage & Constant Exclusions**:
  - Excluded columns (`5`): `Cath`, `LAD`, `LCX`, `RCA` (concurrent angiography labels), and `Exertional CP` (zero variance / constant across all 303 patients).
  - Enforced via explicit assertions in `ml/evaluate.py` (`load_data`) and strict Pydantic `model_validator` rejection in `backend/schemas.py` (`422 Unprocessable Entity`).
- **Usable Input Features (`54`)**:
  - **Numerical (`34`)**: `SimpleImputer(strategy="median")` + `StandardScaler()`
  - **Categorical (`20`)**: `SimpleImputer(strategy="most_frequent")` + `OneHotEncoder(handle_unknown="ignore", sparse_output=True)`

### Target Definitions & Cohort Prevalence (`N = 303`)

| Target | Negative (`0`) | Positive (`1`) | Positive Count | Negative Count | Prevalence |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **`Cath`** (Overall CAD) | `Normal` | `CAD` | 216 | 87 | 71.29% |
| **`LAD`** (Left Anterior Descending) | `Normal` | `Stenotic` | 177 | 126 | 58.42% |
| **`LCX`** (Left Circumflex) | `Normal` | `Stenotic` | 119 | 184 | 39.27% |
| **`RCA`** (Right Coronary Artery) | `Normal` | `Stenotic` | 114 | 189 | 37.62% |

---

## 2. Evaluation & Split Design

### Cross-Validation Protocol (`ml/evaluate.py`)
- **Patient-Level Split Integrity**: The cohort contains strictly one observation per unique patient (`N = 303`, no multi-visit duplicates in tabular modeling), guaranteeing zero patient overlap between training and validation folds; repeated-CV outputs are additionally grouped by `repeat` (`1..5`) so calibration never pools correlated `5N` repeat observations.
- **Splitter**: `RepeatedStratifiedKFold(n_splits=5, n_repeats=5, random_state=42)` — 25 total fold fits per model per target, with each repeat producing exactly `N = 303` unique out-of-fold (OOF) predictions.
- **Zero Preprocessing Leakage**: `ColumnTransformer` (imputers, scalers, one-hot encoders) is instantiated and fit **strictly on each training fold (`X_train`)** and applied cleanly to `X_test`.
- **Primary Performance Metric**: Pooled OOF predictions computed **within each repeat** (`N = 303` per repeat) and reported as `mean ± sample std` across the `5` repeats.
- **Secondary Ensemble-Style OOF & Bootstrap Scope**:
  - Patient-level averaged OOF probabilities across the 5 repeats (`N = 303` unique rows) provide an ensemble-style estimate and 2,000-iteration percentile bootstrap 95% confidence intervals (`random_state=42`).
  - *Methodological caveat*: Conditioning bootstrap resampling on fixed OOF predictions captures test-set sampling variance across patients, **not** fold-level model refitting variance.

### Repeat-Aware Probability Calibration (`ml/calibration.py`)
- **Eliminating Patient Clustering (`5N` Fix)**: Rather than pooling all `1,515` (`5 × 303`) repeated-CV rows as independent observations, `validate_unique_patients()` asserts `df["index"].nunique() == len(df) == 303` before any calibration statistic is calculated.
- **Primary Calibration Analysis**: Brier score, equal-width 5-bin Expected Calibration Error (`ECE`), Calibration-in-the-Large (`CITL` — logistic intercept with slope fixed at `1.0` solved via Brent root-finding), and unpenalized maximum-likelihood Cox calibration slope (`logit(Y) ~ intercept + slope * logit(p)`) computed independently per repeat and reported as `mean ± std`.
- **Secondary Reliability Curves**: Generated from `*_aggregated_oof.csv` (`N = 303`) and saved to `data/processed/evaluation/calibration/{target}_calibration_curve.png`.

---

## 3. Model Configurations & Hyperparameters

Both candidate model families share identical inside-fold `ColumnTransformer` preprocessing (`random_state=42`):

| Model Family | Configuration | Notes |
| :--- | :--- | :--- |
| **Logistic Regression** | `LogisticRegression(max_iter=2000, random_state=42)` | L2-regularized (`C=1.0`) linear baseline with standardized numerical features. |
| **XGBoost** *(Production Default)* | `XGBClassifier(n_estimators=300, max_depth=3, learning_rate=0.03, subsample=0.8, colsample_bytree=0.8, objective="binary:logistic", eval_metric="logloss", scale_pos_weight=1.0, random_state=42)` | `scale_pos_weight=1.0` preserves natural prevalence under `binary:logistic` instead of distorting log-odds priors or adding inner-CV Platt variance on `N = 303`. |

> **Why `scale_pos_weight` Distortion Was Removed**: Prior exploratory runs (`ml/archive/train_xgboost.py`) applied inverse class weighting (`n_neg / n_pos`). Because `N = 303` is modest and predicted probabilities are surfaced directly to clinicians in the 3D viewer and territory gauges, keeping `scale_pos_weight=1.0` yields well-anchored probability priors (`CITL` close to `0`) without requiring a nested inner-CV Platt scaling split that reduces per-fold training sample size.

---

## 4. Repeated-CV Discrimination Benchmarks (`ml/evaluate.py`)

Primary metrics report `mean ± std` across the 5 repeats (`N = 303` OOF each). Aggregated OOF reports the ensemble-style 5-repeat patient mean with fixed-OOF bootstrap `[95% CI]`.

| Target | Model | CV ROC-AUC (`mean ± std`) | Agg OOF ROC-AUC `[95% CI]` | CV PR-AUC (`mean ± std`) | CV F1 (`mean ± std`) | CV Accuracy (`mean ± std`) | CV Sens / Spec |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`Cath`** | Logistic Regression | `0.9155 ± 0.0063` | `0.9211 [0.8859, 0.9504]` | `0.9649 ± 0.0032` | `0.8946 ± 0.0055` | `0.8502 ± 0.0083` | `0.8917 / 0.7471` |
| **`Cath`** | **XGBoost** | `0.9111 ± 0.0029` | `0.9153 [0.8754, 0.9498]` | `0.9563 ± 0.0023` | **`0.9111 ± 0.0063`** | **`0.8700 ± 0.0101`** | `0.9343 / 0.7103` |
| **`LAD`** | Logistic Regression | `0.8084 ± 0.0103` | `0.8170 [0.7653, 0.8663]` | `0.8510 ± 0.0093` | `0.7742 ± 0.0103` | `0.7373 ± 0.0076` | `0.7718 / 0.6889` |
| **`LAD`** | **XGBoost** | **`0.8279 ± 0.0127`** | **`0.8383 [0.7914, 0.8815]`** | **`0.8641 ± 0.0126`** | **`0.8061 ± 0.0137`** | **`0.7683 ± 0.0150`** | `0.8249 / 0.6889` |
| **`LCX`** | Logistic Regression | `0.6709 ± 0.0161` | `0.6835 [0.6211, 0.7397]` | `0.5577 ± 0.0219` | `0.5102 ± 0.0260` | `0.6429 ± 0.0167` | `0.4739 / 0.7522` |
| **`LCX`** | **XGBoost** | **`0.7405 ± 0.0146`** | **`0.7553 [0.7002, 0.8084]`** | **`0.5973 ± 0.0231`** | **`0.5696 ± 0.0179`** | **`0.6950 ± 0.0089`** | `0.5143 / 0.8120` |
| **`RCA`** | Logistic Regression | **`0.7107 ± 0.0146`** | **`0.7185 [0.6588, 0.7776]`** | **`0.5844 ± 0.0228`** | **`0.5271 ± 0.0222`** | `0.6594 ± 0.0092` | `0.5053 / 0.7524` |
| **`RCA`** | **XGBoost** | `0.6985 ± 0.0159` | `0.7095 [0.6511, 0.7672]` | `0.5578 ± 0.0234` | `0.5170 ± 0.0258` | **`0.6733 ± 0.0167`** | `0.4649 / 0.7989` |

---

## 5. Probability Calibration Results (`ml/calibration.py`)

All primary calibration metrics are computed strictly within each single-patient repeat (`N = 303`, zero duplicate patient IDs).

| Target | Model | Primary Brier (`mean ± std`) | Primary ECE, 5 bins (`mean ± std`) | Primary CITL (`mean ± std`) | Primary Cox Slope (`mean ± std`) | Secondary Agg Brier / ECE / Slope |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **`Cath`** | Logistic Regression | `0.1114 ± 0.0054` | `0.0657 ± 0.0040` | `+0.0944 ± 0.1227` | `0.6006 ± 0.0351` | `0.1044` / `0.0475` / `0.6882` |
| **`Cath`** | **XGBoost** | **`0.0996 ± 0.0039`** | **`0.0345 ± 0.0110`** | `-0.1648 ± 0.0466` | **`0.8792 ± 0.0158`** | `0.0955` / `0.0148` / `0.9550` |
| **`LAD`** | Logistic Regression | `0.1867 ± 0.0078` | `0.1040 ± 0.0168` | `+0.0562 ± 0.0775` | `0.4773 ± 0.0410` | `0.1772` / `0.0886` / `0.5509` |
| **`LAD`** | **XGBoost** | **`0.1660 ± 0.0075`** | **`0.0573 ± 0.0140`** | `-0.0679 ± 0.0544` | **`0.7356 ± 0.0621`** | `0.1597` / `0.0647` / `0.8229` |
| **`LCX`** | Logistic Regression | `0.2439 ± 0.0074` | `0.1388 ± 0.0172` | `+0.0116 ± 0.0554` | `0.3482 ± 0.0360` | `0.2343` / `0.1204` / `0.4181` |
| **`LCX`** | **XGBoost** | **`0.2062 ± 0.0076`** | **`0.0734 ± 0.0252`** | `+0.1336 ± 0.0517` | **`0.6398 ± 0.0571`** | `0.1989` / `0.0581` / `0.7440` |
| **`RCA`** | Logistic Regression | `0.2262 ± 0.0082` | `0.1266 ± 0.0124` | `-0.0119 ± 0.0316` | `0.4160 ± 0.0476` | `0.2161` / `0.1089` / `0.4828` |
| **`RCA`** | **XGBoost** | **`0.2202 ± 0.0076`** | **`0.1101 ± 0.0111`** | `+0.1250 ± 0.0218` | **`0.5092 ± 0.0475`** | `0.2131` / `0.0888` / `0.5941` |

---

## 6. Key Analytical Findings

1. **Calibration & Probability Accuracy**: Unweighted XGBoost (`scale_pos_weight=1.0`) outperforms Logistic Regression on **both Brier score and Expected Calibration Error across every single target (`Cath`, `LAD`, `LCX`, `RCA`)**, cutting primary ECE in half on `Cath` (`0.0345` vs. `0.0657`) and achieving a primary Cox calibration slope of `0.8792` (`0.9550` secondary aggregated).
2. **Non-Linear Territorial Advantage on `LAD` and `LCX`**: XGBoost delivers meaningful discrimination improvements over linear Logistic Regression on `LAD` (`0.8279` vs. `0.8084` ROC-AUC) and `LCX` (`0.7405` vs. `0.6709` ROC-AUC, `+0.0696`), reflecting non-linear clinical/echo interactions (e.g., `Age`, `Typical Chest Pain`, `EF-TTE`, `Region RWMA`, ECG `T Inversion`).
3. **RCA Predictability Ceiling in Tabular Features**: Right coronary artery (`RCA`) stenosis shows lower discrimination (`~0.70` ROC-AUC for both models) and greater overfitting/extremeness (`slope ~0.51`), motivating cautious probability interpretation in lower-signal vascular territories without coronary imaging.
4. **Repository Hygiene**: Earlier single-split/CV prototypes (`train_baseline.py`, `train_cv.py`, `train_xgboost.py`) are preserved in `ml/archive/` while production model training runs cleanly via `python -m ml.train`.
