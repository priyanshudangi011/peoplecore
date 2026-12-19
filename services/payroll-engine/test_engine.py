from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from engine import (
    EmployeePayrollInput,
    PayrollBatchRequest,
    PayrollRuleConfig,
    calculate_batch_payroll,
    get_calendar_days,
    round_money,
)
from main import SERVICE_TOKEN, app

client = TestClient(app)


def test_rounding_boundaries_half_up():
    assert str(round_money(Decimal("100.005"))) == "100.01"
    assert str(round_money(Decimal("100.004"))) == "100.00"
    assert str(round_money(Decimal("1234.565"))) == "1234.57"


def test_leap_year_calendar_days():
    assert get_calendar_days(2024, 2) == 29
    assert get_calendar_days(2026, 2) == 28
    assert get_calendar_days(2026, 12) == 31


def test_deterministic_payroll_and_hash_invariance():
    emp_a = EmployeePayrollInput(
        employee_id="e-2",
        employee_code="PC-0002",
        base_salary_monthly="60000.00",
        hra_allowance="18000.00",
        transport_allowance="3000.00",
        other_allowance="2000.00",
        overtime_minutes=90,
        overtime_hourly_rate="400.00",
        unpaid_leave_days="1.50",
        fixed_deduction="1000.00",
    )
    emp_b = EmployeePayrollInput(
        employee_id="e-1",
        employee_code="PC-0001",
        base_salary_monthly="90000.00",
        hra_allowance="27000.00",
        bonus_pay="5000.00",
    )
    r1 = calculate_batch_payroll(
        PayrollBatchRequest(organization_id="org-1", period_year=2026, period_month=2, employees=[emp_a, emp_b])
    )
    r2 = calculate_batch_payroll(
        PayrollBatchRequest(organization_id="org-1", period_year=2026, period_month=2, employees=[emp_b, emp_a])
    )
    assert r1.input_snapshot_hash == r2.input_snapshot_hash
    assert r1.total_gross == r2.total_gross
    assert r1.total_net == r2.total_net


def test_exact_overtime_and_unpaid_leave_math():
    req = PayrollBatchRequest(
        organization_id="org-1",
        period_year=2024,  # leap year February = 29 days
        period_month=2,
        rule=PayrollRuleConfig(overtime_multiplier=Decimal("1.50"), edu_deduction_rate=Decimal("0.05")),
        employees=[
            EmployeePayrollInput(
                employee_id="e-1",
                employee_code="PC-0001",
                base_salary_monthly="29000.00",  # exact 1000/day in leap Feb
                overtime_minutes=120,  # 2 hrs
                overtime_hourly_rate="200.00",  # 2 * 200 * 1.5 = 600.00
                unpaid_leave_days="2.00",  # 2 * 1000 = 2000.00
                fixed_deduction="500.00",
            )
        ],
    )
    res = calculate_batch_payroll(req)
    e = res.entries[0]
    assert e.gross_pay == "29600.00"
    assert e.overtime_pay == "600.00"
    assert e.unpaid_leave_deduction == "2000.00"
    assert e.edu_deduction == "1480.00"  # 5% of 29600
    assert e.deductions_total == "3980.00"
    assert e.net_pay == "25620.00"


def test_invalid_inputs_rejected():
    with pytest.raises(ValueError):
        EmployeePayrollInput(
            employee_id="e-1",
            employee_code="PC-0001",
            base_salary_monthly="-100.00",
        )
    with pytest.raises(ValueError):
        EmployeePayrollInput(
            employee_id="e-1",
            employee_code="PC-0001",
            base_salary_monthly=100.5,  # type: ignore[arg-type] # float must be rejected
        )


def test_unpaid_leave_exceeding_calendar_days_rejected():
    req = PayrollBatchRequest(
        organization_id="org-1",
        period_year=2026,
        period_month=2,
        employees=[
            EmployeePayrollInput(
                employee_id="e-1",
                employee_code="PC-0001",
                base_salary_monthly="30000.00",
                unpaid_leave_days="30.00",
            )
        ],
    )
    with pytest.raises(ValueError):
        calculate_batch_payroll(req)


def test_api_requires_service_token():
    res = client.post(
        "/api/v1/calculate",
        json={
            "organization_id": "org-1",
            "period_year": 2026,
            "period_month": 12,
            "employees": [
                {"employee_id": "e1", "employee_code": "PC-1", "base_salary_monthly": "50000.00"}
            ],
        },
    )
    assert res.status_code == 401


def test_api_calculate_and_benchmark():
    res = client.post(
        "/api/v1/calculate",
        headers={"X-Service-Token": SERVICE_TOKEN},
        json={
            "organization_id": "org-1",
            "period_year": 2026,
            "period_month": 12,
            "employees": [
                {
                    "employee_id": "e1",
                    "employee_code": "PC-1",
                    "base_salary_monthly": "50000.00",
                    "hra_allowance": "15000.00",
                }
            ],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["gross_pay"] if "gross_pay" in body else body["total_gross"] == "65000.00"
    assert body["total_deductions"] == "3250.00"
    assert body["total_net"] == "61750.00"

    bench = client.post("/api/v1/benchmark?count=200", headers={"X-Service-Token": SERVICE_TOKEN})
    assert bench.status_code == 200
    assert bench.json()["employee_count"] == 200
