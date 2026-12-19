"""FastAPI wrapper for the deterministic PeopleCore Python Payroll Engine."""

from __future__ import annotations

import hmac
import os
import time
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel

from engine import (
    EmployeePayrollInput,
    PayrollBatchRequest,
    PayrollBatchResult,
    PayrollRuleConfig,
    calculate_batch_payroll,
)

SERVICE_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "dev-internal-service-token-change-in-prod")

app = FastAPI(
    title="PeopleCore Payroll Calculation Engine",
    version="1.0.0",
    description="Deterministic Decimal-arithmetic educational payroll engine. Does not write directly to PostgreSQL.",
)


def verify_service_token(x_service_token: Optional[str] = Header(default=None)) -> None:
    if not x_service_token or not hmac.compare_digest(x_service_token, SERVICE_TOKEN):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Service-Token",
        )


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "payroll-engine", "arithmetic": "Decimal/ROUND_HALF_UP"}


@app.get("/ready")
def ready() -> dict:
    return {"status": "ready", "service": "payroll-engine"}


@app.post(
    "/api/v1/calculate",
    response_model=PayrollBatchResult,
    dependencies=[Depends(verify_service_token)],
)
def calculate(request: PayrollBatchRequest) -> PayrollBatchResult:
    try:
        return calculate_batch_payroll(request)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc


class BenchmarkResponse(BaseModel):
    employee_count: int
    duration_ms: float
    records_per_second: float
    total_net: str
    snapshot_hash: str


@app.post(
    "/api/v1/benchmark",
    response_model=BenchmarkResponse,
    dependencies=[Depends(verify_service_token)],
)
def benchmark(count: int = 500) -> BenchmarkResponse:
    bounded = max(1, min(count, 5000))
    emps = [
        EmployeePayrollInput(
            employee_id=f"bench-{i:05d}",
            employee_code=f"BN-{i:05d}",
            base_salary_monthly="75000.00",
            hra_allowance="22500.00",
            transport_allowance="4000.00",
            other_allowance="3500.00",
            overtime_minutes=(i % 5) * 30,
            overtime_hourly_rate="468.75",
            unpaid_leave_days="0.50" if i % 10 == 0 else "0.00",
            fixed_deduction="1500.00",
        )
        for i in range(bounded)
    ]
    req = PayrollBatchRequest(
        organization_id="benchmark-org",
        period_year=2026,
        period_month=12,
        rule=PayrollRuleConfig(),
        employees=emps,
    )
    t0 = time.perf_counter()
    result = calculate_batch_payroll(req)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    rps = (bounded / elapsed_ms) * 1000.0 if elapsed_ms > 0 else 0.0
    return BenchmarkResponse(
        employee_count=bounded,
        duration_ms=round(elapsed_ms, 2),
        records_per_second=round(rps, 2),
        total_net=result.total_net,
        snapshot_hash=result.input_snapshot_hash,
    )
