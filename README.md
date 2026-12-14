# CardioInspection

**CardioInspection** is an interactive clinical decision-support and educational web application that estimates overall **Coronary Artery Disease (`Cath`)** risk alongside vessel-specific stenosis probabilities (**`LAD`**, **`LCX`**, **`RCA`**), provides **per-patient SHAP feature attributions**, and maps model-estimated territory risk onto an interactive **3D coronary heart viewer**.

> **Clinical Safety Notice**  
> Predictions represent model-estimated probabilities trained on retrospective clinical data (`N = 303`). They are intended strictly for **research, educational, and decision-support demonstration** and **do not** constitute a medical diagnosis or localize physical lesions from imaging. Always defer to formal diagnostic angiography and physician evaluation.

---

## Key Capabilities

- **Multi-Target Tabular ML Pipeline (`ml/`)**: Trains leak-free preprocessing (`ColumnTransformer`) + classifier pipelines (`XGBoost` default, optional `LogisticRegression`) independently for `Cath`, `LAD`, `LCX`, and `RCA`.
- **Methodologically Rigorous Evaluation & Calibration**:
  - `ml/evaluate.py`: 5×5 repeated stratified cross-validation with inside-fold preprocessing, calibrated-prior XGBoost (`scale_pos_weight=1.0`), and patient-level OOF bootstrap confidence intervals.
  - `ml/calibration.py`: Repeat-aware calibration (`Brier score`, `ECE`, `Calibration-in-the-Large`, unpenalized `Cox calibration slope`) computed per repeat (`N = 303` unique patients) to avoid patient clustering, plus secondary aggregated OOF reliability plots.
- **Zero-Skew SHAP Explainability (`ml/explain.py`)**: Exact `TreeExplainer` / `LinearExplainer` attributions aggregated from one-hot encoded matrices back to all **54 raw clinical features**.
- **FastAPI Inference Service (`backend/`)**: Startup `lifespan` loading of `models/` artifacts serving strict Pydantic v2 validated `GET /health`, `GET /schema`, and `POST /predict` endpoints (supporting partial payloads via training median/mode imputation and blocking leakage fields).
- **Interactive React + 3D WebGL Dashboard (`frontend/`)**:
  - **3D Coronary Anatomy Map** (`@react-three/fiber` + `@react-three/drei` + `three`) featuring clickable **LAD**, **LCX**, and **RCA** epicardial vessels dynamically color-coded from emerald (`<30%`) to amber (`30–69%`) to crimson (`>=70%`), `OrbitControls`, `PR`-driven heartbeat animation, WebGL fallback, and modular geometry ready for `.glb` anatomical mesh drop-in.
  - **Dynamic 54-Feature Patient Form** populated directly from `GET /schema`, grouped into collapsible clinical sections (`Key Vitals & Symptoms`, `ECG & Echocardiography`, `Demographics & Medical History`, `Laboratory Biomarkers`) with feature search and `High-Risk` / `Low-Risk` / `Medians` presets.
  - **Diverging SHAP Attribution Chart** synced bidirectionally with the 3D vessels and summary risk cards.

---

## System Architecture

```text
React + R3F 3D Dashboard (frontend/ :5173)
        │  GET /health, GET /schema, POST /predict (via /api proxy)
        ▼
FastAPI Inference Service (backend/main.py :8000)
        │  backend/schemas.py  ──► Pydantic v2 validation & leakage rejection
        │  backend/inference.py + ml/explain.py  ──► shared preprocessing + SHAP
        ▼
Exported Model Artifacts (models/)
        ├── {Cath,LAD,LCX,RCA}_pipeline.joblib
        ├── {Cath,LAD,LCX,RCA}_explainer.joblib
        └── metadata.json (54 feature specs + target metadata)
```

---

## Repository Structure

```text
CardioInspection/
├── backend/
│   ├── main.py              # FastAPI app, lifespan artifact loader, CORS, endpoints
│   ├── inference.py         # Model loading, imputation, risk tiers & SHAP inference
│   └── schemas.py           # Dynamic Pydantic v2 schemas generated from metadata.json
├── frontend/
│   ├── src/
│   │   ├── api/             # Typed API client & target-leakage payload sanitizer
│   │   ├── components/      # HeartViewer (3D), PatientInputPanel, ShapChart, RiskSummaryCards
│   │   ├── data/            # Clinical feature grouping & High/Low-risk presets
│   │   ├── types/           # TypeScript contracts mirroring backend/schemas.py
│   │   └── utils/           # Continuous risk color scale & badge helpers
│   ├── package.json
│   └── vite.config.ts       # /api dev proxy to http://127.0.0.1:8000
├── ml/
│   ├── train.py             # Production trainer & exporter for all 4 targets -> models/
│   ├── explain.py           # Shared SHAP transform & one-hot feature aggregation
│   ├── evaluate.py          # 5×5 repeated stratified CV evaluation pipeline
│   ├── calibration.py       # Repeat-aware calibration metrics & reliability curves
│   └── ...                  # Earlier exploratory baseline/CV scripts
├── tests/
│   └── test_api.py          # FastAPI TestClient integration tests (11 checks)
├── scripts/
│   ├── inspect_data.py
│   └── visualize.py
├── docs/
│   ├── ARCHITECTURE.md      # Detailed system design, clinical safety & roadmap
│   └── SOTA.md              # Literature & modality comparison notes
├── data/                    # Git-ignored raw/processed datasets
├── models/                  # Git-ignored trained .joblib models & metadata.json
└── requirements.txt
```

---

## Dataset & Leakage Prevention

- **Source**: Extended Z-Alizadeh Sani Coronary Artery Disease dataset (`data/raw/extention of Z-Alizadeh sani dataset.xlsx`, `303` patients, `59` columns).
- **Target Columns**: `Cath` (Overall CAD), `LAD`, `LCX`, `RCA`.
- **Excluded Columns**: All four target columns (`Cath`, `LAD`, `LCX`, `RCA`) plus constant `Exertional CP` are excluded from `X` at both training and API validation time, leaving **54 clinical input features**.
- **Normalization**: `Sex` values are cleaned in-pipeline (`Fmale` -> `Female`) without modifying the raw Excel file.

---

## Getting Started

### Prerequisites

- **Python** `3.11+`
- **Node.js LTS** (`20+` / `22+`) and **npm**
- Dataset placed at `data/raw/extention of Z-Alizadeh sani dataset.xlsx` (excluded from Git via `.gitignore`)

### 1. Install Python Dependencies & Train Production Models

```powershell
python -m pip install -r requirements.txt
python ml/train.py
```

By default, `ml/train.py` trains XGBoost pipelines and SHAP `TreeExplainer` artifacts for `Cath`, `LAD`, `LCX`, and `RCA`, writing outputs to `models/`. To export Logistic Regression models instead:

```powershell
python ml/train.py --model logistic_regression
```

### 2. Start the FastAPI Backend

```powershell
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Interactive OpenAPI docs are available at `http://127.0.0.1:8000/docs`.

### 3. Install & Start the 3D Frontend

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173/` in your browser. Vite proxies `/api/*` requests directly to `http://127.0.0.1:8000`. To point to a custom backend URL instead, set `VITE_API_BASE_URL`.

---

## API Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Returns readiness status (`ok`), loaded `model_type`, `targets`, and `n_features` (`54`). |
| `GET` | `/schema` | Returns exported `models/metadata.json` (feature names, dtypes, medians/min/max, categories/modes). |
| `POST` | `/predict` | Accepts full or partial `PatientInput` JSON; returns `overall_cad`, `vessels` (`LAD`, `LCX`, `RCA`), sorted 54-feature `explanations`, and `disclaimer`. Rejects leakage keys (`422`). |

---

## Evaluation, Calibration & Verification

### ML Evaluation & Repeat-Aware Calibration

```powershell
python ml/evaluate.py --target Cath
python ml/calibration.py --target Cath
```

Outputs are saved under `data/processed/evaluation/` and `data/processed/evaluation/calibration/`. Both scripts support `--target` (`Cath`, `LAD`, `LCX`, `RCA`), and `calibration.py` accepts `--n-bins`.

### Automated Tests & Frontend Build

```powershell
# Backend API integration suite
python -m pytest -v tests/test_api.py

# Frontend TypeScript & production bundle verification
cd frontend
npx tsc --noEmit
npm run build
```

---

## Further Documentation

- [System Architecture & Clinical Safety](docs/ARCHITECTURE.md)
- [Literature & SOTA Notes](docs/SOTA.md)
