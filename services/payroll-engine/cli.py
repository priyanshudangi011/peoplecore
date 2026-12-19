"""Offline CLI for PeopleCore deterministic payroll engine (JSON & CSV I/O)."""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
from typing import Any, List

from engine import (
    EmployeePayrollInput,
    PayrollBatchRequest,
    PayrollRuleConfig,
    calculate_batch_payroll,
)


def load_csv(path: Path) -> List[EmployeePayrollInput]:
    valid: List[EmployeePayrollInput] = []
    errors: List[dict[str, Any]] = []
    with path.open("r", encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        for idx, row in enumerate(reader, start=2):
            try:
                valid.append(EmployeePayrollInput(**row))
            except Exception as exc:
                errors.append({"row": idx, "employee_code": row.get("employee_code"), "error": str(exc)})
    if errors:
        report_path = path.with_suffix(".invalid.json")
        report_path.write_text(json.dumps(errors, indent=2), encoding="utf-8")
        raise SystemExit(f"Found {len(errors)} invalid rows; report written to {report_path}")
    return valid


def main() -> None:
    parser = argparse.ArgumentParser(description="PeopleCore Offline Payroll CLI")
    parser.add_argument("--input", required=True, help="Path to input JSON or CSV file")
    parser.add_argument("--output", required=True, help="Path to output JSON file")
    parser.add_argument("--org", default="cli-org")
    parser.add_argument("--year", type=int, default=2026)
    parser.add_argument("--month", type=int, default=12)
    args = parser.parse_args()

    in_path = Path(args.input)
    out_path = Path(args.output)

    if in_path.suffix.lower() == ".csv":
        emps = load_csv(in_path)
        req = PayrollBatchRequest(
            organization_id=args.org,
            period_year=args.year,
            period_month=args.month,
            rule=PayrollRuleConfig(),
            employees=emps,
        )
    else:
        data = json.loads(in_path.read_text(encoding="utf-8"))
        req = PayrollBatchRequest(**data)

    result = calculate_batch_payroll(req)
    out_path.write_text(result.model_dump_json(indent=2), encoding="utf-8")
    print(f"Calculated {result.employee_count} employees | Net Total: {result.total_net} | Hash: {result.input_snapshot_hash}")


if __name__ == "__main__":
    main()
