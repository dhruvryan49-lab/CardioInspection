<#
.SYNOPSIS
Fresh-clone setup script for CardioInspection on Windows.
Installs Python + frontend dependencies, fetches/verifies the UCI Z-Alizadeh Sani
Extension dataset, trains production XGBoost + SHAP artifacts, and verifies models/.
#>

param(
    [switch]$SkipFrontend
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $RepoRoot

function Invoke-Step {
    param(
        [string]$Label,
        [scriptblock]$Action
    )
    Write-Host "`n==> $Label" -ForegroundColor Cyan
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "Step failed ($LASTEXITCODE): $Label"
    }
}

$PythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $PythonCmd) {
    throw "Python 3.11+ was not found on PATH."
}

Invoke-Step "Installing Python dependencies (requirements.txt)" {
    & python -m pip install -r requirements.txt
}

Invoke-Step "Fetching and verifying UCI CAD dataset" {
    & python scripts/setup_data.py
}

Invoke-Step "Training production XGBoost & SHAP models for Cath, LAD, LCX, RCA" {
    & python -m ml.train
}

Invoke-Step "Verifying exported model artifacts in models/" {
    $expected = @(
        "metadata.json",
        "Cath_pipeline.joblib", "Cath_explainer.joblib",
        "LAD_pipeline.joblib",  "LAD_explainer.joblib",
        "LCX_pipeline.joblib",  "LCX_explainer.joblib",
        "RCA_pipeline.joblib",  "RCA_explainer.joblib"
    )
    foreach ($file in $expected) {
        $fullPath = Join-Path (Join-Path $RepoRoot "models") $file
        if (-not (Test-Path $fullPath) -or ((Get-Item $fullPath).Length -eq 0)) {
            throw "Expected artifact missing or empty: $fullPath"
        }
    }
    Write-Host "Verified all 9 model artifacts in models/." -ForegroundColor Green
}

if (-not $SkipFrontend) {
    $NpmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $NpmCmd) {
        $NpmCmd = Get-Command npm -ErrorAction SilentlyContinue
    }
    if (-not $NpmCmd) {
        throw "npm was not found on PATH. Install Node.js 20+ or re-run with -SkipFrontend."
    }

    Invoke-Step "Installing frontend npm dependencies" {
        Push-Location (Join-Path $RepoRoot "frontend")
        try {
            & $NpmCmd.Source install
        } finally {
            Pop-Location
        }
    }
}

Write-Host "`nSetup complete!" -ForegroundColor Green
Write-Host "Next steps:" -ForegroundColor White
Write-Host "  1. Verify backend tests : python -m pytest -v"
Write-Host "  2. Start FastAPI backend: python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000"
Write-Host "  3. Start 3D frontend    : cd frontend; npm run dev"
