import asyncio
from fastapi.testclient import TestClient

from agent import LeaveAgentPlanRequest, run_leave_agent_planner
from evals.golden_evals import run_all_evals
from main import SERVICE_TOKEN, app
from rag import KnowledgeChunkInput, RetrievalRequest, retrieve_authorized_chunks

client = TestClient(app)


def test_rag_enforces_tenant_role_and_revocation():
    chunks = [
        KnowledgeChunkInput(
            chunk_id="c1",
            document_id="d1",
            document_title="Public Leave Policy",
            category="LEAVE",
            organization_id="org-1",
            allowed_roles=["EMPLOYEE"],
            content="Casual leave is 12 days annually.",
        ),
        KnowledgeChunkInput(
            chunk_id="c2",
            document_id="d2",
            document_title="HR Only Policy",
            category="HR",
            organization_id="org-1",
            allowed_roles=["HR_OFFICER"],
            content="Casual leave escalation for HR officers.",
        ),
        KnowledgeChunkInput(
            chunk_id="c3",
            document_id="d3",
            document_title="Other Org Policy",
            category="LEAVE",
            organization_id="org-2",
            allowed_roles=["EMPLOYEE"],
            content="Casual leave is 20 days in org 2.",
        ),
        KnowledgeChunkInput(
            chunk_id="c4",
            document_id="d4",
            document_title="Revoked Policy",
            category="LEAVE",
            organization_id="org-1",
            allowed_roles=["EMPLOYEE"],
            is_revoked=True,
            content="Casual leave old revoked policy.",
        ),
    ]
    hits = retrieve_authorized_chunks(
        RetrievalRequest(query="casual leave", organization_id="org-1", user_role="EMPLOYEE", chunks=chunks)
    )
    assert [h.chunk_id for h in hits] == ["c1"]


def test_agent_escalates_insufficient_balance_and_requires_approval():
    bad = run_leave_agent_planner(
        LeaveAgentPlanRequest(
            user_id="u1",
            organization_id="org-1",
            user_role="EMPLOYEE",
            message="Need 10 days CL",
            leave_type_code="CL",
            start_date="2026-12-20",
            end_date="2026-12-29",
            requested_days=10.0,
            available_days=3.0,
        )
    )
    assert bad.status == "ESCALATED"
    assert bad.requires_human_approval is False

    good = run_leave_agent_planner(
        LeaveAgentPlanRequest(
            user_id="u1",
            organization_id="org-1",
            user_role="EMPLOYEE",
            message="Need 2 days CL",
            leave_type_code="CL",
            start_date="2026-12-28",
            end_date="2026-12-29",
            requested_days=2.0,
            available_days=8.0,
        )
    )
    assert good.status == "AWAITING_APPROVAL"
    assert good.requires_human_approval is True
    assert good.proposed_tool == "submit_approved_leave_request"


def test_analytics_masks_payroll_for_non_payroll_roles():
    r_mgr = client.post(
        "/api/v1/analytics/summary",
        headers={"X-Service-Token": SERVICE_TOKEN},
        json={
            "organization_id": "org-1",
            "total_employees": 65,
            "active_employees": 64,
            "attendance_present_count": 58,
            "attendance_expected_count": 64,
            "caller_role": "MANAGER",
            "payroll_total_net": "5000000.00",
        },
    )
    assert r_mgr.status_code == 200
    assert r_mgr.json()["metrics"]["authorized_payroll_total_net"] is None

    r_pay = client.post(
        "/api/v1/analytics/summary",
        headers={"X-Service-Token": SERVICE_TOKEN},
        json={
            "organization_id": "org-1",
            "total_employees": 65,
            "active_employees": 64,
            "attendance_present_count": 58,
            "attendance_expected_count": 64,
            "caller_role": "PAYROLL_SPECIALIST",
            "payroll_total_net": "5000000.00",
        },
    )
    assert r_pay.status_code == 200
    assert r_pay.json()["metrics"]["authorized_payroll_total_net"] == "5000000.00"


def test_golden_evals_pass_with_zero_auth_violations():
    summary = asyncio.run(run_all_evals())
    assert summary["critical_auth_violations"] == 0
    assert summary["failed"] == 0
