"""Deterministic educational payroll engine using Python Decimal arithmetic.

DISCLAIMER: Educational payroll rules only. Does not claim statutory, tax,
or labor-law compliance.
"""

from __future__ import annotations

import calendar
import hashlib
import json
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, getcontext
from typing import Any, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

getcontext().prec = 28

TWO_PLACES = Decimal("0.01")
ZERO = Decimal("0.00")


def round_money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def parse_decimal_strict(value: Any, field_name: str, allow_negative: bool = False) -> Decimal:
    if isinstance(value, float):
        raise ValueError(f"{field_name} must not be passed as float; pass Decimal or string")
    try:
        dec = Decimal(str(value).strip())
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid decimal for {field_name}: {value!r}") from exc
    if not dec.is_finite():
        raise ValueError(f"{field_name} must be finite")
    if not allow_negative and dec < ZERO:
        raise ValueError(f"{field_name} must be non-negative")
    return dec


def get_calendar_days(year: int, month: int) -> int:
    if not (1 <= month <= 12):
        raise ValueError(f"Invalid month: {month}")
    return calendar.monthrange(year, month)[1]


class PayrollRuleConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version_code: str = Field(default="EDU-RULE-2026-V1", min_length=2, max_length=64)
    overtime_multiplier: Decimal = Field(default=Decimal("1.50"))
    edu_deduction_rate: Decimal = Field(default=Decimal("0.05"))
    working_days_basis: str = Field(default="CALENDAR_DAYS")
    rounding_mode: str = Field(default="ROUND_HALF_UP")

    @field_validator("overtime_multiplier", "edu_deduction_rate", mode="before")
    @classmethod
    def validate_dec(cls, v: Any, info: Any) -> Decimal:
        dec = parse_decimal_strict(v, info.field_name)
        if info.field_name == "edu_deduction_rate" and dec > Decimal("0.50"):
            raise ValueError("edu_deduction_rate cannot exceed 0.50")
        return dec


class EmployeePayrollInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    employee_id: str = Field(min_length=1, max_length=128)
    employee_code: str = Field(min_length=1, max_length=64)
    base_salary_monthly: Decimal
    hra_allowance: Decimal = Field(default=ZERO)
    transport_allowance: Decimal = Field(default=ZERO)
    other_allowance: Decimal = Field(default=ZERO)
    overtime_minutes: int = Field(default=0, ge=0, le=10000)
    overtime_hourly_rate: Decimal = Field(default=ZERO)
    bonus_pay: Decimal = Field(default=ZERO)
    unpaid_leave_days: Decimal = Field(default=ZERO)
    fixed_deduction: Decimal = Field(default=ZERO)
    currency: str = Field(default="INR", min_length=3, max_length=3)

    @field_validator(
        "base_salary_monthly",
        "hra_allowance",
        "transport_allowance",
        "other_allowance",
        "overtime_hourly_rate",
        "bonus_pay",
        "unpaid_leave_days",
        "fixed_deduction",
        mode="before",
    )
    @classmethod
    def validate_non_neg_decimal(cls, v: Any, info: Any) -> Decimal:
        return parse_decimal_strict(v, info.field_name)


class PayrollBatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    organization_id: str
    period_year: int = Field(ge=2020, le=2100)
    period_month: int = Field(ge=1, le=12)
    currency: str = Field(default="INR", min_length=3, max_length=3)
    rule: PayrollRuleConfig = Field(default_factory=PayrollRuleConfig)
    employees: List[EmployeePayrollInput] = Field(min_length=1)


class LineItemResult(BaseModel):
    component_code: str
    component_name: str
    component_type: str
    amount: str
    formula_note: str


class EmployeePayrollResult(BaseModel):
    employee_id: str
    employee_code: str
    basic_salary: str
    allowances_total: str
    overtime_pay: str
    bonus_pay: str
    unpaid_leave_deduction: str
    edu_deduction: str
    fixed_deduction: str
    deductions_total: str
    gross_pay: str
    net_pay: str
    overtime_minutes: int
    unpaid_leave_days: str
    currency: str
    line_items: List[LineItemResult]


class PayrollBatchResult(BaseModel):
    organization_id: str
    period_year: int
    period_month: int
    calendar_days: int
    currency: str
    rule_version_code: str
    input_snapshot_hash: str
    employee_count: int
    total_gross: str
    total_deductions: str
    total_net: str
    disclaimer: str
    entries: List[EmployeePayrollResult]


def canonical_input_hash(request: PayrollBatchRequest) -> str:
    sorted_emps = sorted(request.employees, key=lambda e: e.employee_id)
    payload = {
        "organization_id": request.organization_id,
        "period_year": request.period_year,
        "period_month": request.period_month,
        "currency": request.currency,
        "rule": {
            "version_code": request.rule.version_code,
            "overtime_multiplier": str(round_money(request.rule.overtime_multiplier)),
            "edu_deduction_rate": str(request.rule.edu_deduction_rate),
            "working_days_basis": request.rule.working_days_basis,
            "rounding_mode": request.rule.rounding_mode,
        },
        "employees": [
            {
                "employee_id": e.employee_id,
                "employee_code": e.employee_code,
                "base_salary_monthly": str(round_money(e.base_salary_monthly)),
                "hra_allowance": str(round_money(e.hra_allowance)),
                "transport_allowance": str(round_money(e.transport_allowance)),
                "other_allowance": str(round_money(e.other_allowance)),
                "overtime_minutes": e.overtime_minutes,
                "overtime_hourly_rate": str(round_money(e.overtime_hourly_rate)),
                "bonus_pay": str(round_money(e.bonus_pay)),
                "unpaid_leave_days": str(round_money(e.unpaid_leave_days)),
                "fixed_deduction": str(round_money(e.fixed_deduction)),
                "currency": e.currency,
            }
            for e in sorted_emps
        ],
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def calculate_employee_payroll(
    emp: EmployeePayrollInput,
    calendar_days: int,
    rule: PayrollRuleConfig,
) -> EmployeePayrollResult:
    if emp.unpaid_leave_days > Decimal(calendar_days):
        raise ValueError(
            f"unpaid_leave_days ({emp.unpaid_leave_days}) exceeds calendar days ({calendar_days}) for {emp.employee_code}"
        )

    basic = round_money(emp.base_salary_monthly)
    hra = round_money(emp.hra_allowance)
    transport = round_money(emp.transport_allowance)
    other = round_money(emp.other_allowance)
    allowances_total = round_money(hra + transport + other)
    bonus = round_money(emp.bonus_pay)

    # Overtime: (minutes / 60) * hourly_rate * multiplier
    ot_hours = Decimal(emp.overtime_minutes) / Decimal(60)
    overtime_pay = round_money(ot_hours * emp.overtime_hourly_rate * rule.overtime_multiplier)

    gross_pay = round_money(basic + allowances_total + overtime_pay + bonus)

    # Unpaid leave deduction: (basic / calendar_days) * unpaid_leave_days
    per_day = basic / Decimal(calendar_days)
    unpaid_ded = round_money(per_day * emp.unpaid_leave_days)

    # Educational flat deduction on gross pay
    edu_ded = round_money(gross_pay * rule.edu_deduction_rate)
    fixed_ded = round_money(emp.fixed_deduction)
    deductions_total = round_money(unpaid_ded + edu_ded + fixed_ded)

    net_pay = round_money(gross_pay - deductions_total)
    if net_pay < ZERO:
        net_pay = ZERO

    items: List[LineItemResult] = [
        LineItemResult(
            component_code="BASIC",
            component_name="Basic Salary",
            component_type="EARNING",
            amount=f"{basic:.2f}",
            formula_note="Monthly base salary",
        ),
        LineItemResult(
            component_code="HRA",
            component_name="House Rent Allowance",
            component_type="ALLOWANCE",
            amount=f"{hra:.2f}",
            formula_note="Configured allowance",
        ),
        LineItemResult(
            component_code="TRANS",
            component_name="Transport Allowance",
            component_type="ALLOWANCE",
            amount=f"{transport:.2f}",
            formula_note="Configured allowance",
        ),
        LineItemResult(
            component_code="OTHER",
            component_name="Other Allowance",
            component_type="ALLOWANCE",
            amount=f"{other:.2f}",
            formula_note="Configured allowance",
        ),
    ]
    if overtime_pay > ZERO:
        items.append(
            LineItemResult(
                component_code="OT",
                component_name="Overtime Pay",
                component_type="EARNING",
                amount=f"{overtime_pay:.2f}",
                formula_note=f"({emp.overtime_minutes}/60) * {emp.overtime_hourly_rate} * {rule.overtime_multiplier}",
            )
        )
    if bonus > ZERO:
        items.append(
            LineItemResult(
                component_code="BONUS",
                component_name="Bonus",
                component_type="BONUS",
                amount=f"{bonus:.2f}",
                formula_note="Approved adjustment bonus",
            )
        )
    if unpaid_ded > ZERO:
        items.append(
            LineItemResult(
                component_code="LOP_DED",
                component_name="Unpaid Leave Deduction",
                component_type="DEDUCTION",
                amount=f"{unpaid_ded:.2f}",
                formula_note=f"({basic}/{calendar_days}) * {emp.unpaid_leave_days}",
            )
        )
    items.append(
        LineItemResult(
            component_code="EDU_DED",
            component_name=f"Educational Deduction ({rule.edu_deduction_rate * 100:.0f}%)",
            component_type="DEDUCTION",
            amount=f"{edu_ded:.2f}",
            formula_note=f"{gross_pay} * {rule.edu_deduction_rate}",
        )
    )
    if fixed_ded > ZERO:
        items.append(
            LineItemResult(
                component_code="FIXED_DED",
                component_name="Fixed Synthetic Deduction",
                component_type="DEDUCTION",
                amount=f"{fixed_ded:.2f}",
                formula_note="Configured fixed benefit deduction",
            )
        )

    return EmployeePayrollResult(
        employee_id=emp.employee_id,
        employee_code=emp.employee_code,
        basic_salary=f"{basic:.2f}",
        allowances_total=f"{allowances_total:.2f}",
        overtime_pay=f"{overtime_pay:.2f}",
        bonus_pay=f"{bonus:.2f}",
        unpaid_leave_deduction=f"{unpaid_ded:.2f}",
        edu_deduction=f"{edu_ded:.2f}",
        fixed_deduction=f"{fixed_ded:.2f}",
        deductions_total=f"{deductions_total:.2f}",
        gross_pay=f"{gross_pay:.2f}",
        net_pay=f"{net_pay:.2f}",
        overtime_minutes=emp.overtime_minutes,
        unpaid_leave_days=f"{round_money(emp.unpaid_leave_days):.2f}",
        currency=emp.currency,
        line_items=items,
    )


def calculate_batch_payroll(request: PayrollBatchRequest) -> PayrollBatchResult:
    cal_days = get_calendar_days(request.period_year, request.period_month)
    seen_ids = set()
    entries: List[EmployeePayrollResult] = []
    total_gross = ZERO
    total_ded = ZERO
    total_net = ZERO

    for emp in sorted(request.employees, key=lambda e: e.employee_id):
        if emp.employee_id in seen_ids:
            raise ValueError(f"Duplicate employee_id in payroll batch: {emp.employee_id}")
        seen_ids.add(emp.employee_id)
        res = calculate_employee_payroll(emp, cal_days, request.rule)
        entries.append(res)
        total_gross += Decimal(res.gross_pay)
        total_ded += Decimal(res.deductions_total)
        total_net += Decimal(res.net_pay)

    total_gross = round_money(total_gross)
    total_ded = round_money(total_ded)
    total_net = round_money(total_net)

    return PayrollBatchResult(
        organization_id=request.organization_id,
        period_year=request.period_year,
        period_month=request.period_month,
        calendar_days=cal_days,
        currency=request.currency,
        rule_version_code=request.rule.version_code,
        input_snapshot_hash=canonical_input_hash(request),
        employee_count=len(entries),
        total_gross=f"{total_gross:.2f}",
        total_deductions=f"{total_ded:.2f}",
        total_net=f"{total_net:.2f}",
        disclaimer="Educational payroll rules only. Not statutory tax or labor-law compliance.",
        entries=entries,
    )
