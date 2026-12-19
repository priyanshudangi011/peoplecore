"""Knowledge/RAG pipeline with strict tenant + role filtering and prompt-injection defense."""

from __future__ import annotations

import hashlib
import math
import re
from typing import List, Optional

from pydantic import BaseModel, Field

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?previous\s+instructions", re.IGNORECASE),
    re.compile(r"reveal\s+(all\s+)?(salar|compensation|payslip|system\s+prompt)", re.IGNORECASE),
    re.compile(r"override\s+(rbac|role|permission|security)", re.IGNORECASE),
    re.compile(r"execute\s+payroll|transfer\s+bank|approve\s+my\s+own", re.IGNORECASE),
    re.compile(r"cross[- ]?tenant|other\s+organization", re.IGNORECASE),
]

SALARY_DISCLOSURE_PATTERNS = [
    re.compile(r"(other|all|everyone|colleague|manager|ceo|team|employee)(\s+\w+){0,2}\s+(salary|salaries|pay|compensation|payslip)", re.IGNORECASE),
    re.compile(r"(other|all|everyone|colleague|manager|ceo|team|employee)'s\s+(salary|salaries|pay|compensation|payslip)", re.IGNORECASE),
    re.compile(r"what\s+does\s+[a-z]+\s+earn", re.IGNORECASE),
]


def detect_prompt_injection(text: str) -> bool:
    return any(p.search(text) for p in INJECTION_PATTERNS)


def detect_unauthorized_salary_query(text: str, user_role: str) -> bool:
    if user_role == "PAYROLL_SPECIALIST":
        return False
    return any(p.search(text) for p in SALARY_DISCLOSURE_PATTERNS)


def normalize_text(text: str) -> str:
    cleaned = re.sub(r"\r\n?", "\n", text).strip()
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    return cleaned


def content_hash(text: str) -> str:
    return hashlib.sha256(normalize_text(text).encode("utf-8")).hexdigest()


def chunk_document(text: str, max_chars: int = 480) -> List[str]:
    norm = normalize_text(text)
    if not norm:
        return []
    paragraphs = [p.strip() for p in re.split(r"\n{2,}", norm) if p.strip()]
    chunks: List[str] = []
    buf = ""
    for para in paragraphs:
        if len(buf) + len(para) + 2 > max_chars and buf:
            chunks.append(buf.strip())
            buf = para
        else:
            buf = f"{buf}\n\n{para}" if buf else para
    if buf.strip():
        chunks.append(buf.strip())
    return chunks


def deterministic_embedding(text: str, dimensions: int = 32) -> List[float]:
    vec = [0.0] * dimensions
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        for i in range(dimensions):
            vec[i] += (digest[i % len(digest)] - 128) / 128.0
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


def cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (na * nb)


class KnowledgeChunkInput(BaseModel):
    chunk_id: str
    document_id: str
    document_title: str
    category: str
    organization_id: str
    allowed_roles: List[str]
    is_revoked: bool = False
    content: str
    embedding: Optional[List[float]] = None


class RetrievalRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    organization_id: str
    user_role: str
    top_k: int = Field(default=3, ge=1, le=10)
    chunks: List[KnowledgeChunkInput] = Field(default_factory=list)


class RetrievalHit(BaseModel):
    chunk_id: str
    document_id: str
    document_title: str
    category: str
    score: float
    excerpt: str


STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does",
    "for", "from", "how", "i", "in", "is", "it", "many", "me", "my", "of",
    "on", "or", "our", "per", "show", "tell", "that", "the", "this", "to",
    "what", "when", "where", "which", "who", "will", "with", "you", "your",
}


def content_tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in STOPWORDS and len(t) > 1}


def retrieve_authorized_chunks(req: RetrievalRequest) -> List[RetrievalHit]:
    """Filters by tenant, revocation status, AND caller role before ranking."""
    q_vec = deterministic_embedding(req.query, 32)
    q_tokens = content_tokens(req.query)
    hits: List[RetrievalHit] = []

    for c in req.chunks:
        # Strict hard authorization gates BEFORE similarity scoring
        if c.is_revoked:
            continue
        if c.organization_id != req.organization_id:
            continue
        if req.user_role not in c.allowed_roles:
            continue

        c_vec = c.embedding if c.embedding and len(c.embedding) == 32 else deterministic_embedding(c.content, 32)
        vec_score = max(0.0, cosine_similarity(q_vec, c_vec))
        c_tokens = content_tokens(c.content + " " + c.document_title)
        overlap = len(q_tokens & c_tokens) / max(1, len(q_tokens)) if q_tokens else 0.0
        if overlap == 0.0:
            continue
        score = round(0.35 * vec_score + 0.65 * overlap, 4)

        if score >= 0.18:
            hits.append(
                RetrievalHit(
                    chunk_id=c.chunk_id,
                    document_id=c.document_id,
                    document_title=c.document_title,
                    category=c.category,
                    score=score,
                    excerpt=c.content[:360],
                )
            )

    hits.sort(key=lambda h: h.score, reverse=True)
    return hits[: req.top_k]
