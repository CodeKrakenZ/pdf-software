from __future__ import annotations

from pathlib import Path


PACKAGE_ROOT = Path(__file__).resolve().parent
PROJECT_ROOT = PACKAGE_ROOT
ASSETS_ROOT = PACKAGE_ROOT / "assets"
STORAGE_ROOT = ASSETS_ROOT / "storage"
UPLOADS_ROOT = STORAGE_ROOT / "uploads"
THUMBS_ROOT = STORAGE_ROOT / "thumbs"
OUTPUTS_ROOT = STORAGE_ROOT / "outputs"
SESSIONS_ROOT = STORAGE_ROOT / "sessions"

for directory in (ASSETS_ROOT, STORAGE_ROOT, UPLOADS_ROOT, THUMBS_ROOT, OUTPUTS_ROOT, SESSIONS_ROOT):
    directory.mkdir(parents=True, exist_ok=True)
