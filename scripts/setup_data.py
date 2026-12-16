"""Download and verify the public UCI Extension of Z-Alizadeh Sani CAD dataset."""

from __future__ import annotations

import argparse
import hashlib
import io
import shutil
import tempfile
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATASET_PATH = (
    PROJECT_ROOT / "data" / "raw" / "extention of Z-Alizadeh sani dataset.xlsx"
)
EXPECTED_SHA256 = (
    "739343245c2ba578b541370217531750d8e936022f928b83e0d91756caa3ff0b"
)
UCI_DATASET_URLS = (
    "https://archive.ics.uci.edu/static/public/411/extention+of+z+alizadeh+sani+dataset.zip",
    "https://archive.ics.uci.edu/static/public/411/extension+of+z+alizadeh+sani+dataset.zip",
)
EXPECTED_ROWS = 303
EXPECTED_COLS = 59
REQUIRED_TARGETS = ("Cath", "LAD", "LCX", "RCA")
CONSTANT_COLUMN = "Exertional CP"
EXPECTED_FEATURES = 54


def compute_sha256(path: Path) -> str:
    """Return lowercase hexadecimal SHA-256 digest for a file."""
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_dataset(path: Path, strict_hash: bool = False) -> dict[str, object]:
    """Validate dataset existence, Excel schema, dimensions, and optional hash."""
    if not path.exists():
        raise FileNotFoundError(f"Dataset not found at: {path}")
    if path.stat().st_size == 0:
        raise ValueError(f"Dataset file is empty: {path}")

    sha256 = compute_sha256(path)
    hash_matches = sha256.lower() == EXPECTED_SHA256.lower()
    if strict_hash and not hash_matches:
        raise ValueError(
            f"SHA-256 mismatch for {path}: expected {EXPECTED_SHA256}, got {sha256}"
        )

    df = pd.read_excel(path)
    rows, cols = df.shape
    if rows != EXPECTED_ROWS or cols != EXPECTED_COLS:
        raise ValueError(
            f"Unexpected dataset shape {df.shape}; expected ({EXPECTED_ROWS}, {EXPECTED_COLS})."
        )

    missing_targets = [c for c in REQUIRED_TARGETS if c not in df.columns]
    if missing_targets:
        raise ValueError(f"Missing required target columns: {missing_targets}")
    if CONSTANT_COLUMN not in df.columns:
        raise ValueError(f"Missing expected constant column: {CONSTANT_COLUMN}")

    usable_features = len(df.columns) - len(REQUIRED_TARGETS) - 1
    if usable_features != EXPECTED_FEATURES:
        raise ValueError(
            f"Expected {EXPECTED_FEATURES} usable clinical features, got {usable_features}."
        )

    return {
        "path": str(path),
        "rows": rows,
        "cols": cols,
        "usable_features": usable_features,
        "sha256": sha256,
        "hash_matches": hash_matches,
    }


def download_dataset(dest_path: Path, timeout_seconds: int = 60) -> None:
    """Download the UCI zip archive and extract the Excel dataset atomically."""
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    last_error: Exception | None = None

    for url in UCI_DATASET_URLS:
        try:
            print(f"Downloading UCI Z-Alizadeh Sani Extension dataset from:\n  {url}")
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "CardioInspection-Setup/1.0"},
            )
            with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
                archive_bytes = resp.read()

            with zipfile.ZipFile(io.BytesIO(archive_bytes)) as zf:
                xlsx_members = [
                    name
                    for name in zf.namelist()
                    if name.lower().endswith(".xlsx") and "__macosx" not in name.lower()
                ]
                if not xlsx_members:
                    raise RuntimeError(
                        f"No .xlsx file found inside archive from {url}: {zf.namelist()}"
                    )
                preferred = next(
                    (m for m in xlsx_members if "ext" in m.lower()),
                    xlsx_members[0],
                )
                with tempfile.NamedTemporaryFile(
                    delete=False, dir=dest_path.parent, suffix=".xlsx.tmp"
                ) as tmp_file:
                    tmp_path = Path(tmp_file.name)
                try:
                    with zf.open(preferred) as src, open(tmp_path, "wb") as dst:
                        shutil.copyfileobj(src, dst)
                    shutil.move(str(tmp_path), str(dest_path))
                finally:
                    if tmp_path.exists():
                        tmp_path.unlink(missing_ok=True)
            print(f"Extracted dataset to: {dest_path}")
            return
        except (urllib.error.URLError, TimeoutError, zipfile.BadZipFile, RuntimeError) as exc:
            last_error = exc
            print(f"Download attempt failed ({exc}); trying fallback URL if available...")

    raise RuntimeError(
        "Failed to download Extension of Z-Alizadeh Sani dataset from UCI. "
        f"Download manually from https://archive.ics.uci.edu/dataset/411 and place at {dest_path}."
    ) from last_error


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Fetch (if missing) and verify the CardioInspection CAD Excel dataset."
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_DATASET_PATH,
        help="Destination Excel path (default: data/raw/extention of Z-Alizadeh sani dataset.xlsx).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Re-download the archive even if the Excel file already exists locally.",
    )
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Verify the existing dataset file without attempting network downloads.",
    )
    parser.add_argument(
        "--strict-hash",
        action="store_true",
        help="Fail if SHA-256 differs from the reference snapshot hash.",
    )
    args = parser.parse_args()

    if args.force or (not args.output.exists() and not args.check_only):
        download_dataset(args.output)

    info = verify_dataset(args.output, strict_hash=args.strict_hash)
    print(
        f"Dataset verified: {info['rows']} patients x {info['cols']} columns "
        f"({info['usable_features']} usable features) | SHA-256: {info['sha256']}"
    )
    if not info["hash_matches"]:
        print(
            "Note: SHA-256 differs from reference snapshot "
            f"({EXPECTED_SHA256}), though schema/shape validation passed."
        )


if __name__ == "__main__":
    main()
