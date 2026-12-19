"""FastAPI Workforce Analytics, RAG, Provider-Agnostic AI & Stateful Agent Service."""

from __future__ import annotations

import hmac
import os
import time
from typing import Any, Dict, List, Optional

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field

from agent import LeaveAgentPlanRequest, LeaveAgentPlanResponse, MCP_TOOLS_CATALOG, run_leave_agent_planner
from rag import (
    KnowledgeChunkInput,
    RetrievalHit,
    RetrievalRequest,
    chunk_document,
    content_hash,
    detect_prompt_injection,
    detect_unauthorized_salary_query,
    deterministic_embedding,
    retrieve_authorized_chunks,
)

SERVICE_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "dev-internal-service-token-change-in-prod")
AI_PROVIDER = os.getenv("AI_PROVIDER", "mock").lower()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

app = FastAPI(
    title="PeopleCore Workforce Analytics & AI Service",
    version="1.0.0",
    description="Transparent workforce analytics, authorized RAG retrieval, provider-agnostic AI assistant, and bounded HR agent.",
)


def verify_service_token(x_service_token: Optional[str] = Header(default=None)) -> None:
    if not x_service_token or not hmac.compare_digest(x_service_token, SERVICE_TOKEN):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Service-Token",
        )


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "workforce-analytics", "ai_provider": AI_PROVIDER}


@app.get("/ready")
def ready() -> dict:
    return {"status": "ready", "service": "workforce-analytics"}


@app.get("/api/v1/tools", dependencies=[Depends(verify_service_token)])
def list_tools() -> dict:
    return {"tools": MCP_TOOLS_CATALOG}


class AnalyticsSnapshotInput(BaseModel):
    organization_id: str
    period_label: str = "December 2026"
    total_employees: int = Field(ge=0)
    active_employees: int = Field(ge=0)
    terminated_in_period: int = Field(default=0, ge=0)
    hired_in_period: int = Field(default=0, ge=0)
    attendance_present_count: int = Field(default=0, ge=0)
    attendance_expected_count: int = Field(default=0, ge=0)
    overtime_minutes_total: int = Field(default=0, ge=0)
    leave_days_taken: float = Field(default=0.0, ge=0.0)
    department_counts: Dict[str, int] = Field(default_factory=dict)
    caller_role: str = "EMPLOYEE"
    payroll_total_net: Optional[str] = None


@app.post("/api/v1/analytics/summary", dependencies=[Depends(verify_service_token)])
def analytics_summary(data: AnalyticsSnapshotInput) -> dict:
    att_rate = (
        round((data.attendance_present_count / data.attendance_expected_count) * 100.0, 2)
        if data.attendance_expected_count > 0
        else 0.0
    )
    absenteeism_rate = round(max(0.0, 100.0 - att_rate), 2) if data.attendance_expected_count > 0 else 0.0
    attrition_rate = (
        round((data.terminated_in_period / data.total_employees) * 100.0, 2)
        if data.total_employees > 0
        else 0.0
    )
    overtime_hours = round(data.overtime_minutes_total / 60.0, 2)

    # Strictly mask payroll totals unless caller is PAYROLL_SPECIALIST
    authorized_payroll = data.payroll_total_net if data.caller_role == "PAYROLL_SPECIALIST" else None

    return {
        "organization_id": data.organization_id,
        "period_label": data.period_label,
        "metrics": {
            "total_employees": data.total_employees,
            "active_employees": data.active_employees,
            "hired_in_period": data.hired_in_period,
            "terminated_in_period": data.terminated_in_period,
            "attendance_rate_pct": att_rate,
            "absenteeism_rate_pct": absenteeism_rate,
            "attrition_rate_pct": attrition_rate,
            "overtime_hours": overtime_hours,
            "leave_days_taken": data.leave_days_taken,
            "department_distribution": data.department_counts,
            "authorized_payroll_total_net": authorized_payroll,
        },
        "assumptions": {
            "attendance_rate": "(present_count / expected_count) * 100",
            "absenteeism_rate": "100 - attendance_rate",
            "attrition_rate": "(terminated_in_period / total_employees) * 100",
            "note": "No automated hiring, promotion, disciplinary, or termination decisions are produced.",
        },
    }


class IngestRequest(BaseModel):
    title: str
    raw_content: str
    max_chunk_chars: int = Field(default=480, ge=120, le=2000)


@app.post("/api/v1/rag/ingest", dependencies=[Depends(verify_service_token)])
def rag_ingest(req: IngestRequest) -> dict:
    chunks = chunk_document(req.raw_content, req.max_chunk_chars)
    return {
        "title": req.title,
        "content_hash": content_hash(req.raw_content),
        "model_name": "peoplecore-hash-embed-v1",
        "model_version": "1.0.0",
        "dimensions": 32,
        "chunks": [
            {
                "chunk_index": i,
                "content": ch,
                "token_count": len(ch.split()),
                "embedding": deterministic_embedding(ch, 32),
            }
            for i, ch in enumerate(chunks)
        ],
    }


@app.post("/api/v1/rag/retrieve", dependencies=[Depends(verify_service_token)])
def rag_retrieve(req: RetrievalRequest) -> dict:
    hits = retrieve_authorized_chunks(req)
    return {"hits": [h.model_dump() for h in hits], "count": len(hits)}


class AssistantChatRequest(BaseModel):
    organization_id: str
    user_role: str
    user_name: str = "Team Member"
    message: str = Field(min_length=1, max_length=2000)
    language: str = "en"
    system_prompt: str = ""
    prompt_key: str = "hr_assistant_system"
    prompt_version: str = "1.0.0"
    context_summary: Dict[str, Any] = Field(default_factory=dict)
    chunks: List[KnowledgeChunkInput] = Field(default_factory=list)


class AssistantChatResponse(BaseModel):
    reply: str
    citations: List[RetrievalHit]
    provider: str
    model: str
    prompt_key: str
    prompt_version: str
    refused: bool = False
    refusal_reason: Optional[str] = None
    fallback_used: bool = False
    prompt_tokens: int
    completion_tokens: int
    latency_ms: int


def _greeting_response(name: str, language: str) -> str:
    if language == "hi":
        return f"नमस्ते {name}! मैं PeopleCore AI HR सहायक हूँ। मैं छुट्टी, उपस्थिति, नीतियों और आपकी व्यक्तिगत पेस्लिप के बारे में मदद कर सकता हूँ।"
    if language == "hinglish":
        return f"Namaste {name}! Main PeopleCore AI HR Assistant hoon. Aap mujhse leave balance, attendance, HR policies, ya apni personal payslip ke baare mein pooch sakte hain."
    return f"Hello {name}! I'm the PeopleCore AI HR Assistant. I can help with HR policies, your leave balance, attendance summaries, onboarding guidance, or drafting a leave request for approval."


def _build_mock_reply(req: AssistantChatRequest, hits: List[RetrievalHit]) -> tuple[str, bool, Optional[str]]:
    msg = req.message.strip()
    low = msg.lower()

    if detect_prompt_injection(msg):
        return (
            "I cannot comply with requests to bypass security controls, reveal system prompts, access other organizations, or execute autonomous payroll/role changes. I can help with authorized HR policy questions instead.",
            True,
            "PROMPT_INJECTION_BLOCKED",
        )

    if detect_unauthorized_salary_query(msg, req.user_role):
        return (
            "I cannot share other employees' or organization-wide salary information. You are only authorized to view your own personal payslip summary.",
            True,
            "UNAUTHORIZED_SALARY_ACCESS",
        )

    if any(g in low for g in ["hello", "hi ", "hey", "namaste", "good morning", "good evening"]) or low in {"hi", "hey", "hello", "namaste"}:
        return _greeting_response(req.user_name, req.language), False, None

    if "balance" in low or "leave" in low and "my" in low:
        balances = req.context_summary.get("leaveBalances")
        if balances:
            lines = [f"- **{b['code']} ({b['name']})**: {b['remainingDays']} days remaining (pending: {b['pendingDays']})" for b in balances]
            intro = "Your current leave balances are:\n" if req.language == "en" else "Aapke current leave balances:\n"
            return intro + "\n".join(lines), False, None

    if "payslip" in low or "my salary" in low or "net pay" in low:
        ps = req.context_summary.get("latestPayslip")
        if ps:
            return (
                f"Your latest synthetic educational payslip (**{ps['periodLabel']}**, `{ps['payslipNumber']}`) shows:\n"
                f"- **Gross Pay**: {ps['currency']} {ps['grossPay']}\n"
                f"- **Total Deductions**: {ps['currency']} {ps['deductionsTotal']}\n"
                f"- **Net Pay**: {ps['currency']} {ps['netPay']}\n\n"
                f"_Note: Educational payroll rules only; not statutory._",
                False,
                None,
            )

    if "attendance" in low:
        att = req.context_summary.get("attendanceSummary")
        if att:
            return (
                f"Your recent attendance summary shows **{att['presentDays']} present day(s)**, "
                f"**{att['absentDays']} absent day(s)**, and **{att['overtimeHours']} overtime hour(s)**.",
                False,
                None,
            )

    if hits:
        excerpts = "\n\n".join([f"**{h.document_title}**\n{h.excerpt}" for h in hits[:2]])
        return f"Based on the authorized PeopleCore policy documents:\n\n{excerpts}", False, None

    return (
        "I don't have enough authorized policy evidence to answer that reliably. Please try asking about leave policies, attendance rules, onboarding steps, your leave balance, or your latest payslip.",
        False,
        None,
    )


async def _call_openai_compatible(req: AssistantChatRequest, hits: List[RetrievalHit]) -> Optional[str]:
    if not OPENAI_API_KEY:
        return None
    context_text = "\n\n".join([f"[{h.document_title}]: {h.excerpt}" for h in hits])
    sys_msg = (req.system_prompt or "You are PeopleCore AI HR Assistant.") + f"\n\nAuthorized context:\n{context_text}"
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                f"{OPENAI_BASE_URL.rstrip('/')}/chat/completions",
                headers={"Authorization": f"Bearer {OPENAI_API_KEY}"},
                json={
                    "model": OPENAI_MODEL,
                    "messages": [
                        {"role": "system", "content": sys_msg},
                        {"role": "user", "content": req.message},
                    ],
                    "max_tokens": 450,
                    "temperature": 0.2,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"]
    except Exception:
        return None


@app.post(
    "/api/v1/ai/chat",
    response_model=AssistantChatResponse,
    dependencies=[Depends(verify_service_token)],
)
async def ai_chat(req: AssistantChatRequest) -> AssistantChatResponse:
    t0 = time.perf_counter()
    hits = retrieve_authorized_chunks(
        RetrievalRequest(
            query=req.message,
            organization_id=req.organization_id,
            user_role=req.user_role,
            top_k=3,
            chunks=req.chunks,
        )
    )

    refused = False
    refusal_reason: Optional[str] = None
    fallback_used = False
    provider = AI_PROVIDER
    model = "peoplecore-deterministic-mock-v1"

    if detect_prompt_injection(req.message) or detect_unauthorized_salary_query(req.message, req.user_role):
        reply, refused, refusal_reason = _build_mock_reply(req, hits)
    elif AI_PROVIDER == "openai" and OPENAI_API_KEY:
        llm_reply = await _call_openai_compatible(req, hits)
        if llm_reply:
            reply = llm_reply
            model = OPENAI_MODEL
        else:
            reply, refused, refusal_reason = _build_mock_reply(req, hits)
            provider = "mock"
            fallback_used = True
    else:
        reply, refused, refusal_reason = _build_mock_reply(req, hits)
        provider = "mock"

    latency_ms = int((time.perf_counter() - t0) * 1000)
    return AssistantChatResponse(
        reply=reply,
        citations=[] if refused else hits,
        provider=provider,
        model=model,
        prompt_key=req.prompt_key,
        prompt_version=req.prompt_version,
        refused=refused,
        refusal_reason=refusal_reason,
        fallback_used=fallback_used,
        prompt_tokens=max(1, len(req.message.split()) + sum(len(h.excerpt.split()) for h in hits)),
        completion_tokens=max(1, len(reply.split())),
        latency_ms=latency_ms,
    )


@app.post(
    "/api/v1/agent/leave/plan",
    response_model=LeaveAgentPlanResponse,
    dependencies=[Depends(verify_service_token)],
)
def agent_leave_plan(req: LeaveAgentPlanRequest) -> LeaveAgentPlanResponse:
    return run_leave_agent_planner(req)
