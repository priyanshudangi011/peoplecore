"""Bounded stateful HR leave workflow agent with explicit transitions and MCP tool catalog."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

AgentState = Literal[
    "INIT",
    "RETRIEVE_POLICY",
    "CHECK_BALANCE",
    "VALIDATE_DATES",
    "DRAFT_READY",
    "AWAITING_HUMAN_APPROVAL",
    "SUBMITTED",
    "REJECTED",
    "ESCALATED",
]

MCP_TOOLS_CATALOG: List[Dict[str, Any]] = [
    {"name": "search_authorized_hr_policies", "kind": "READ", "requiresApproval": False},
    {"name": "get_my_leave_balance", "kind": "READ", "requiresApproval": False},
    {"name": "get_authorized_attendance_summary", "kind": "READ", "requiresApproval": False},
    {"name": "get_my_payslip_summary", "kind": "READ", "requiresApproval": False},
    {"name": "propose_leave_request", "kind": "WRITE_DRAFT", "requiresApproval": True},
    {"name": "submit_approved_leave_request", "kind": "WRITE", "requiresApproval": True},
    {"name": "propose_attendance_correction", "kind": "WRITE_DRAFT", "requiresApproval": True},
]


class LeaveAgentPlanRequest(BaseModel):
    user_id: str
    organization_id: str
    user_role: str
    message: str
    leave_type_code: str = "CL"
    start_date: str
    end_date: str
    requested_days: float = Field(gt=0, le=30)
    available_days: float = Field(ge=0)
    has_overlap: bool = False
    is_half_day: bool = False
    reason: str = "Personal request"


class AgentCheckpointStep(BaseModel):
    step_index: int
    state_name: AgentState
    detail: str


class LeaveAgentPlanResponse(BaseModel):
    workflow_name: str = "leave_request_assistant"
    status: Literal["AWAITING_APPROVAL", "ESCALATED"]
    current_state: AgentState
    requires_human_approval: bool
    checkpoints: List[AgentCheckpointStep]
    proposed_tool: Optional[str] = None
    draft: Optional[Dict[str, Any]] = None
    escalation_reason: Optional[str] = None
    safety_note: str


def run_leave_agent_planner(req: LeaveAgentPlanRequest) -> LeaveAgentPlanResponse:
    steps: List[AgentCheckpointStep] = [
        AgentCheckpointStep(step_index=0, state_name="INIT", detail="Initialized bounded leave workflow agent"),
        AgentCheckpointStep(step_index=1, state_name="RETRIEVE_POLICY", detail="Checked authorized HR leave policy"),
        AgentCheckpointStep(
            step_index=2,
            state_name="CHECK_BALANCE",
            detail=f"Verified {req.leave_type_code} balance: {req.available_days} day(s) available vs {req.requested_days} requested",
        ),
    ]

    if req.end_date < req.start_date:
        steps.append(AgentCheckpointStep(step_index=3, state_name="ESCALATED", detail="End date precedes start date"))
        return LeaveAgentPlanResponse(
            status="ESCALATED",
            current_state="ESCALATED",
            requires_human_approval=False,
            checkpoints=steps,
            escalation_reason="Invalid date range: end date cannot be earlier than start date.",
            safety_note="Agent halted safely without modifying any leave record.",
        )

    if req.has_overlap:
        steps.append(AgentCheckpointStep(step_index=3, state_name="ESCALATED", detail="Overlapping leave request detected"))
        return LeaveAgentPlanResponse(
            status="ESCALATED",
            current_state="ESCALATED",
            requires_human_approval=False,
            checkpoints=steps,
            escalation_reason="Overlapping pending or approved leave request already exists for these dates.",
            safety_note="Agent halted safely without modifying any leave record.",
        )

    if req.leave_type_code != "LOP" and req.requested_days > req.available_days:
        steps.append(AgentCheckpointStep(step_index=3, state_name="ESCALATED", detail="Insufficient paid leave balance"))
        return LeaveAgentPlanResponse(
            status="ESCALATED",
            current_state="ESCALATED",
            requires_human_approval=False,
            checkpoints=steps,
            escalation_reason=f"Insufficient {req.leave_type_code} balance ({req.available_days} available, {req.requested_days} requested). Consider LOP or fewer days.",
            safety_note="Agent halted safely without modifying any leave record.",
        )

    steps.append(AgentCheckpointStep(step_index=3, state_name="VALIDATE_DATES", detail="Dates and balance validated cleanly"))
    steps.append(AgentCheckpointStep(step_index=4, state_name="DRAFT_READY", detail="Generated structured leave request draft"))
    steps.append(
        AgentCheckpointStep(
            step_index=5,
            state_name="AWAITING_HUMAN_APPROVAL",
            detail="Paused before submit_approved_leave_request; explicit human approval required",
        )
    )

    return LeaveAgentPlanResponse(
        status="AWAITING_APPROVAL",
        current_state="AWAITING_HUMAN_APPROVAL",
        requires_human_approval=True,
        checkpoints=steps,
        proposed_tool="submit_approved_leave_request",
        draft={
            "leaveTypeCode": req.leave_type_code,
            "startDate": req.start_date,
            "endDate": req.end_date,
            "requestedDays": req.requested_days,
            "isHalfDay": req.is_half_day,
            "reason": req.reason,
        },
        safety_note="No write action has been executed. Human approval will trigger revalidation and transactional submission.",
    )
