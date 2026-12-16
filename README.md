# CardioInspection

[![CI](https://github.com/dhruvryan49-lab/CardioInspection/actions/workflows/ci.yml/badge.svg)](https://github.com/dhruvryan49-lab/CardioInspection/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white)
![XGBoost](https://img.shields.io/badge/XGBoost-2.0%2B-EC5928)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-R3F-000000?logo=threedotjs&logoColor=white)

- **Live Interactive Dashboard:** [https://cardio-inspection.vercel.app](https://cardio-inspection-xr4j.vercel.app/)
- **Live FastAPI Swagger Docs:** [https://cardioinspections.onrender.com/docs](https://cardioinspections.onrender.com/docs)

> *Note: The FastAPI inference backend runs on Render's free tier and typically takes ~45–60 seconds to spin up on the first request after idle.*

**CardioInspection** is an interactive clinical decision-support and educational web application that estimates **Overall Coronary Artery Disease (`Cath`)** probability alongside vessel-specific stenosis risk (**`LAD`**, **`LCX`**, **`RCA`**), computes exact **per-patient SHAP feature attributions** mapped back to all 54 clinical inputs, and visualizes territorial risk on an interactive **WebGL 3D coronary heart model**.

> **Clinical Safety Notice**  
> Predictions represent model-estimated probabilities trained on retrospective clinical data (`N = 303`). They are intended strictly for **research, educational, and decision-support demonstration** and **do not** constitute a medical diagnosis or localize physical lesions from imaging. Always defer to formal diagnostic coronary angiography and physician evaluation.

---

## System Architecture

```text
React 19 + R3F 3D Bento UI (frontend/ :5173)
        │  VITE_API_BASE_URL (default http://127.0.0.1:8000)
        │  GET /health · GET /schema · POST /predict
        ▼
FastAPI Inference Service (backend/main.py :8000)
        │  CORS_ORIGINS env · backend/schemas.py (Pydantic v2 + leakage rejection)
        │  backend/inference.py + ml/explain.py (shared preprocessing + SHAP)
        ▼
Production Artifacts (models/)
        ├── {Cath,LAD,LCX,RCA}_pipeline.joblib   (ColumnTransformer + XGBoost)
        ├── {Cath,LAD,LCX,RCA}_explainer.joblib  (SHAP TreeExplainer)
        └── metadata.json                        (54 feature specs + target priors)
```

### Core Highlights
- **Zero Train/Serve Skew & Leakage Guards (`ml/` & `backend/`)**: Excludes all angiography targets (`Cath`, `LAD`, `LCX`, `RCA`) and constant `Exertional CP` from model inputs (`54` features: `34` numerical, `20` categorical) in both offline training and Pydantic v2 API validation.
- **54-Feature SHAP Explainability (`ml/explain.py`)**: Sums one-hot encoded TreeExplainer/LinearExplainer attributions back to the original 54 raw clinical variables and surfaces additive log-odds decomposition (`Base Log-Odds + Risk Push + Protective Pull → Posterior Probability`).
- **Interactive 3D Coronary Viewer (`frontend/`)**: Loads `frontend/public/models/heart.glb` (with procedural coronary fallback), overlays a distinct lateral `LCX` circumflex branch alongside `LAD` and `RCA`, supports camera territory presets, translucent `X-Ray` myocardium mode, pulse-synced animation, and a 54-feature `Patient Profile` slide-over drawer.

---

## Model Performance & Calibration Summary (XGBoost)

Evaluated via **5×5 repeated stratified cross-validation** (`N = 303` unique patients, strictly inside-fold preprocessing). Calibration metrics (**Brier Score**, **ECE** with 5 equal-width bins) are computed separately per repeat (`N = 303` unique patients each, avoiding `5N` clustering) and summarized as `mean ± std`; **ROC-AUC 95% CIs** are patient-level percentile bootstraps (`2,000` resamples) conditioned on the 5-repeat aggregated OOF predictions.

| Target | Positive Prevalence (`N = 303`) | Repeated-CV ROC-AUC (`mean ± std`) | Aggregated OOF ROC-AUC `[95% CI]` | Primary Brier Score (`mean ± std`) | Primary ECE, 5 bins (`mean ± std`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Overall CAD (`Cath`)** | 71.3% (`216 / 303`) | `0.9111 ± 0.0029` | `0.9153 [0.8754, 0.9498]` | `0.0996 ± 0.0039` | `0.0345 ± 0.0110` |
| **LAD Stenosis** | 58.4% (`177 / 303`) | `0.8279 ± 0.0127` | `0.8383 [0.7914, 0.8815]` | `0.1660 ± 0.0075` | `0.0573 ± 0.0140` |
| **LCX Stenosis** | 39.3% (`119 / 303`) | `0.7405 ± 0.0146` | `0.7553 [0.7002, 0.8084]` | `0.2062 ± 0.0076` | `0.0734 ± 0.0252` |
| **RCA Stenosis** | 37.6% (`114 / 303`) | `0.6985 ± 0.0159` | `0.7095 [0.6511, 0.7672]` | `0.2202 ± 0.0076` | `0.1101 ± 0.0111` |

See [Experiment & Calibration Log](docs/EXPERIMENTS.md) for full **Logistic Regression vs. XGBoost** benchmarks, PR-AUC, F1, calibration slope/intercept (CITL), and methodological design details.

---

## Fresh-Clone Setup & Local Run

### Prerequisites
- **Python** `3.11+`
- **Node.js** `20+` and **npm**

### Option A — One-Command Setup

**Windows (PowerShell):**
```powershell
.\setup.ps1
```

**macOS / Linux (`make`):**
```bash
make setup
```

Both setup scripts install Python & frontend dependencies, run `scripts/setup_data.py` to download and SHA-256/schema-verify the public UCI Extension of Z-Alizadeh Sani CAD dataset into `data/raw/`, run `python -m ml.train` to export all 4 XGBoost pipelines + SHAP explainers + `models/metadata.json`, and verify that all 9 artifacts exist in `models/`.

### Option B — Start Backend & Frontend Locally

1. **Start the FastAPI inference server** (terminal 1):
   ```bash
   uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
   ```
   OpenAPI interactive docs are served at `http://127.0.0.1:8000/docs`.

2. **Start the 3D React dashboard** (terminal 2):
   ```bash
   cd frontend
   npm run dev
   ```
   Open `http://localhost:5173/`.

### Option C — Docker Compose

Run both FastAPI (`:8000`) and Vite (`:5173`) locally with one command:
```bash
docker compose up --build
```

### Environment Variables

| Variable | Component | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Frontend | `http://127.0.0.1:8000` | Base URL for `/health`, `/schema`, and `/predict` requests in cloud/Vercel deployments. |
| `CORS_ORIGINS` | Backend | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed browser origins for FastAPI CORS middleware. |
| `CARDIO_MODELS_DIR` | Backend | `models/` | Directory containing trained `.joblib` artifacts and `metadata.json`. |

---

## Verification & Benchmarks

```bash
# Run API & schema integration test suite
python -m pytest -v

# Re-run 5x5 repeated-CV evaluation and repeat-aware calibration
python -m ml.evaluate --target Cath
python -m ml.calibration --target Cath

# Verify TypeScript compilation & Vite production bundle
cd frontend
npx tsc --noEmit
npm run build
```

---

## Limitations & Clinical Caveats

1. **Small Single-Center Cohort (`N = 303`) & Lack of External Validation**:  
   With 303 retrospective patients evaluated over 54 predictors, validation estimates carry noticeable sampling variance—reflected in wider confidence intervals on lower-prevalence vessels (`LCX`: `[0.700, 0.808]`, `RCA`: `[0.651, 0.767]`) and calibration slope shrinkage (< 1.0) on territorial targets. Prospective, multi-center external validation is required before any clinical deployment.
2. **Downstream Echocardiographic Markers Included as Features**:  
   Features such as **Ejection Fraction (`EF-TTE`)** and **Regional Wall Motion Abnormality (`Region RWMA`)** reflect downstream functional myocardial consequences of ischemia rather than pre-symptomatic early screening predictors. Strong SHAP weights on these markers confirm consistency with established coronary pathophysiology, but limit generalization to outpatient settings where echocardiography has not yet been performed.

---

## Documentation
- [Experiment & Calibration Log](docs/EXPERIMENTS.md)
- [System Architecture & Clinical Safety](docs/ARCHITECTURE.md)
- [Literature & SOTA Notes](docs/SOTA.md)
