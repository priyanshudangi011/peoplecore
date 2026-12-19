"""Unified deployable FastAPI service mounting Payroll Engine and Workforce Analytics/AI
while preserving strict logical module separation for free-tier cloud hosting quotas.
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from fastapi import FastAPI

ROOT = Path(__file__).resolve().parent
PAYROLL_DIR = ROOT / "payroll-engine"
ANALYTICS_DIR = ROOT / "workforce-analytics"

# Keep logical module separation cleanly
sys.path.insert(0, str(PAYROLL_DIR))
sys.path.insert(0, str(ANALYTICS_DIR))

def _load_module(name: str, file_path: Path):
    spec = importlib.util.spec_from_file_location(name, str(file_path))
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod

payroll_mod = _load_module("peoplecore_payroll_main", PAYROLL_DIR / "main.py")
analytics_mod = _load_module("peoplecore_analytics_main", ANALYTICS_DIR / "main.py")

app = FastAPI(
    title="PeopleCore Unified Python Service (Payroll + Analytics & AI)",
    version="1.0.0",
    description="Combines stateless Decimal payroll engine and workforce analytics/AI/RAG/agent modules for free-tier deployment.",
)

app.mount("/payroll", payroll_mod.app)
app.mount("/analytics", analytics_mod.app)

@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": "peoplecore-unified-python",
        "modules": ["payroll-engine", "workforce-analytics"],
    }

@app.get("/ready")
def ready() -> dict:
    return {"status": "ready", "modules": ["payroll-engine", "workforce-analytics"]}
