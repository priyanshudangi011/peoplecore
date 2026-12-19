"""Generates the final PeopleCore Submission PDF with live HTTPS URLs, real screenshots & verified metrics."""

from __future__ import annotations

from pathlib import Path
from fpdf import FPDF

ROOT = Path(__file__).resolve().parent.parent
SHOT_DIR = ROOT / "docs" / "screenshots"
OUT_PDF = ROOT / "docs" / "PeopleCore_Submission_Priyanshu_Dangi.pdf"

NAVY = (11, 31, 58)
EMERALD = (5, 150, 105)
SLATE = (71, 85, 105)
DARK = (15, 23, 42)
LIGHT_BG = (241, 245, 249)


class PeopleCorePDF(FPDF):
    def header(self):
        if self.page_no() == 1:
            return
        self.set_font("Helvetica", "B", 8)
        self.set_text_color(*SLATE)
        self.cell(0, 6, "PeopleCore - Employee Lifecycle, Attendance, Leave & Payroll Platform | Priyanshu Dangi", align="L")
        self.ln(7)
        self.set_draw_color(*EMERALD)
        self.set_line_width(0.4)
        self.line(15, 17, 195, 17)
        self.ln(2)

    def footer(self):
        self.set_y(-13)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*SLATE)
        self.cell(0, 6, f"Orion LMS Technical Assessment - Project 07  |  Synthetic Data Only  |  Page {self.page_no()}", align="C")

    def section_title(self, text: str):
        self.ln(3)
        self.set_font("Helvetica", "B", 12.5)
        self.set_text_color(*NAVY)
        self.cell(0, 7.5, text, new_x="LMARGIN", new_y="NEXT")
        self.set_draw_color(*EMERALD)
        self.set_line_width(0.6)
        self.line(15, self.get_y(), 68, self.get_y())
        self.ln(2.2)

    def body(self, text: str):
        self.set_font("Helvetica", "", 8.8)
        self.set_text_color(*DARK)
        self.multi_cell(0, 4.7, text)
        self.ln(1.0)


def build_pdf():
    pdf = PeopleCorePDF()
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.set_margins(15, 15, 15)

    # Cover Page
    pdf.add_page()
    pdf.set_fill_color(*NAVY)
    pdf.rect(0, 0, 210, 122, "F")
    pdf.set_fill_color(*EMERALD)
    pdf.rect(0, 122, 210, 4, "F")

    pdf.set_y(28)
    pdf.set_font("Helvetica", "B", 10.5)
    pdf.set_text_color(167, 243, 208)
    pdf.cell(0, 7, "ORION LMS TECHNICAL ASSESSMENT  |  PROJECT 07  |  LIVE CLOUD DEPLOYMENT", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(3)
    pdf.set_font("Helvetica", "B", 35)
    pdf.set_text_color(255, 255, 255)
    pdf.cell(0, 15, "PeopleCore", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 14)
    pdf.set_text_color(226, 232, 240)
    pdf.multi_cell(0, 7.5, "Employee Lifecycle, Attendance, Leave & Payroll Platform\nwith Deterministic Decimal Engine, Authorized RAG & Stateful HR Agents")

    pdf.set_y(136)
    meta_rows = [
        ("Student", "Priyanshu Dangi"),
        ("Live Frontend (HTTPS)", "https://peoplecore-web-sm17.onrender.com"),
        ("Live Express API (HTTPS)", "https://peoplecore-api-pja8.onrender.com"),
        ("Live Python Service", "https://peoplecore-python-unified.onrender.com"),
        ("GitHub Repository", "https://github.com/priyanshudangi011/peoplecore"),
        ("Governance Review PR", "https://github.com/priyanshudangi011/peoplecore/pull/1"),
        ("Verified CI Run (4/4)", "https://github.com/priyanshudangi011/peoplecore/actions/runs/50461347651"),
        ("Database (Isolated)", "Neon PostgreSQL 16 (misty-fire-18248648, Singapore, sslmode=require)"),
        ("Next.js / Cost", "next@15.5.31 (CVE-2025-66478 patched)  |  $0.00 / month (Free Tier)"),
    ]
    for k, v in meta_rows:
        pdf.set_font("Helvetica", "B", 8.8)
        pdf.set_text_color(*SLATE)
        pdf.cell(44, 6.4, k)
        pdf.set_font("Helvetica", "", 8.8)
        pdf.set_text_color(*DARK)
        pdf.cell(0, 6.4, v, new_x="LMARGIN", new_y="NEXT")

    pdf.ln(6)
    pdf.set_fill_color(*LIGHT_BG)
    pdf.rect(15, pdf.get_y(), 180, 27, "F")
    pdf.set_xy(20, pdf.get_y() + 4)
    pdf.set_font("Helvetica", "B", 8.8)
    pdf.set_text_color(*EMERALD)
    pdf.cell(0, 5, "VERIFICATION INTEGRITY & DISCLAIMER", new_x="LMARGIN", new_y="NEXT")
    pdf.set_x(20)
    pdf.set_font("Helvetica", "", 8.1)
    pdf.set_text_color(*DARK)
    pdf.multi_cell(170, 4.3, "Educational payroll rules (EDU-RULE-2026-V1) are strictly synthetic and non-statutory. Zero previous project resources (WorkSphere, MediCore, MarketSphere, EduSphere, ClientSphere) were modified or reused. Assessment 10 awaits genuine independent peer review on PR #1; Assessment 14 remains Partial due to exhausted free Redis quotas and free-tier VPC/backup limits.")

    # Page 2: Automated Test Results, Capstone & Traceability
    pdf.add_page()
    pdf.section_title("1. Automated Tests, Live Production Smoke & Security Audit")
    pdf.set_font("Helvetica", "B", 8.4)
    pdf.set_fill_color(*NAVY)
    pdf.set_text_color(255, 255, 255)
    pdf.cell(68, 6.5, " Suite / Check", fill=True)
    pdf.cell(46, 6.5, " Target", fill=True)
    pdf.cell(66, 6.5, " Actual Verified Result", fill=True, new_x="LMARGIN", new_y="NEXT")

    rows = [
        ("packages/shared", "Vitest 3.2.7", "6 passed, 0 failed"),
        ("apps/api (unit)", "Vitest + Supertest", "6 passed, 0 failed"),
        ("apps/api (PG capstone)", "Live PostgreSQL 16", "5 passed, 0 failed (1.02s)"),
        ("apps/web", "Vitest 3.2.7", "1 passed, 0 failed"),
        ("services/payroll-engine", "pytest 8.4.2", "8 passed, 0 failed (0.98s)"),
        ("services/workforce-analytics", "pytest 8.4.2", "4 passed, 0 failed (0.61s)"),
        ("AI Golden Evals (v1)", "golden_evals.py", "9 passed, 0 critical auth violations"),
        ("Live HTTPS Security/RAG/Agent", "Render API + Neon PG", "ALL PASSED (403x4, 200x1, 401, 409)"),
        ("Live HTTPS Payroll Idempotency", "Render API + Python", "64 emps | Net 8036188.83 | Replay=true"),
        ("Playwright 5-Role E2E", "Desktop & Mobile", "ALL 5 ROLES + 8 PNGs (SafeMarkdown)"),
        ("npm audit --omit=dev", "Dependency Scan", "0 critical (6 high/3 mod transitive doc'd)"),
    ]
    pdf.set_font("Helvetica", "", 8.2)
    pdf.set_text_color(*DARK)
    for i, (suite, target, res) in enumerate(rows):
        pdf.set_fill_color(*(LIGHT_BG if i % 2 == 0 else (255, 255, 255)))
        pdf.cell(68, 5.6, f" {suite}", fill=True)
        pdf.cell(46, 5.6, f" {target}", fill=True)
        pdf.cell(66, 5.6, f" {res}", fill=True, new_x="LMARGIN", new_y="NEXT")

    pdf.section_title("2. Encrypted Backup/Restore & Live Payroll Evidence")
    pdf.body(
        "- Live Render + Neon PostgreSQL 16 December 2026 Run #1: Run 1 HTTP 201 (64 active employees, Net INR 80,36,188.83, hash 112731aa00aa0842) -> Run 2 HTTP 200 idempotentReplay=true (identical ID, total, and SHA-256 hash).\n"
        "- Local PostgreSQL capstone suite verified pre-commit rollback, 5x parallel concurrency (1 unique PayrollRun), finalized immutability, duplicate MockBankExport prevention, overlapping leave block, and FOR UPDATE concurrent row-locking.\n"
        "- AES-256-CBC (PBKDF2) encrypted backup (283,072 bytes) restored into isolated peoplecore_restore DB:\n"
        "  SOURCE = 80|801|4352.00|16120563.83  ==  RESTORED = 80|801|4352.00|16120563.83  [EXACT MATCH]"
    )

    pdf.section_title("3. Assessment Traceability (01-15)  -  13 Verified, 2 Partial")
    assessments = [
        ("01", "HRMS frontend & AI UX", "Verified", "Live HTTPS, next@15.5.31, SafeMarkdown"),
        ("02", "HRMS backend APIs & LLM orchestration", "Verified", "Live HTTPS API, fallback & prompt versions"),
        ("03", "HR relational DB & authorized retrieval", "Verified", "Neon PG 16 migration, 80 emps, RAG live"),
        ("04", "HR security & AI privacy", "Verified", "403x4, reuse revoke 401, injection block"),
        ("05", "Python payroll engine & knowledge pipeline", "Verified", "Decimal ROUND_HALF_UP, CLI, 8/8 pytest"),
        ("06", "FastAPI workforce analytics & AI service", "Verified", "Live HTTPS healthy, 4/4 pytest, 9/9 evals"),
        ("07", "Attendance, leave & stateful agents", "Verified", "FOR UPDATE lock + 6-checkpoint live agent"),
        ("08", "Third-party integrations & MCP tools", "Verified", "Mock adapters + idempotent bank export"),
        ("09", "Docker HRMS & AI runtime", "Verified", "8/8 Compose healthy + worker restart (0.6s)"),
        ("10", "Payroll code & prompt governance", "Partial", "Real PR #1 open (peer approval pending)"),
        ("11", "CI/CD & AI quality gates", "Verified", "CI #50461347651 4/4 PASS (PG16/Redis/E2E)"),
        ("12", "Payroll, HR & AI regression testing", "Verified", "39/39 + live HTTPS smoke + 5-role E2E"),
        ("13", "HRMS, AI & tool API documentation", "Verified", "OpenAPI 3.1, Postman, docs, 8 PNGs, PDF"),
        ("14", "Secure deployment & AI observability", "Partial", "Live HTTPS + Neon SSL; free Redis full"),
        ("15", "HRMS & agentic incident simulation", "Verified", "8 playbooks + rollback & reuse live proof"),
    ]
    pdf.set_font("Helvetica", "B", 7.8)
    pdf.set_fill_color(*NAVY)
    pdf.set_text_color(255, 255, 255)
    pdf.cell(9, 5.8, " #", fill=True)
    pdf.cell(69, 5.8, " Assessment", fill=True)
    pdf.cell(20, 5.8, " Status", fill=True)
    pdf.cell(82, 5.8, " Evidence / Honest Limitation", fill=True, new_x="LMARGIN", new_y="NEXT")

    pdf.set_font("Helvetica", "", 7.5)
    for i, (num, title, status, note) in enumerate(assessments):
        pdf.set_fill_color(*(LIGHT_BG if i % 2 == 0 else (255, 255, 255)))
        pdf.set_text_color(*DARK)
        pdf.cell(9, 5.3, f" {num}", fill=True)
        pdf.cell(69, 5.3, f" {title}", fill=True)
        pdf.set_text_color(*(EMERALD if status == "Verified" else (180, 83, 9)))
        pdf.cell(20, 5.3, f" {status}", fill=True)
        pdf.set_text_color(*DARK)
        pdf.cell(82, 5.3, f" {note}", fill=True, new_x="LMARGIN", new_y="NEXT")

    # Screenshots Page 1
    pdf.add_page()
    pdf.section_title("4. Real Application Screenshots (Playwright Verification)")
    for fname, caption in [
        ("01_landing_desktop.png", "Figure 1: Public Landing Page (Desktop 1440x900)"),
        ("03_employee_dashboard.png", "Figure 2: Employee Dashboard (Live KPIs, Charts & Audit Activity)"),
    ]:
        p = SHOT_DIR / fname
        if p.exists():
            pdf.set_font("Helvetica", "B", 8.4)
            pdf.set_text_color(*NAVY)
            pdf.cell(0, 5.2, caption, new_x="LMARGIN", new_y="NEXT")
            pdf.image(str(p), w=176)
            pdf.ln(3)

    # Screenshots Page 2
    pdf.add_page()
    for fname, caption in [
        ("06_payroll_dashboard.png", "Figure 3: Payroll Specialist Console (Finalized Runs & SHA-256 Hashes)"),
        ("07_ai_assistant_agent.png", "Figure 4: AI HR Assistant (SafeMarkdown Bold/Headings) & Leave Agent Checkpoints"),
        ("08_admin_controls.png", "Figure 5: Administrator Controls (AI Kill Switch, Prompts & Audit Logs)"),
    ]:
        p = SHOT_DIR / fname
        if p.exists():
            pdf.set_font("Helvetica", "B", 8.4)
            pdf.set_text_color(*NAVY)
            pdf.cell(0, 5.2, caption, new_x="LMARGIN", new_y="NEXT")
            pdf.image(str(p), w=175)
            pdf.ln(2.2)

    pdf.set_font("Helvetica", "B", 9)
    pdf.set_text_color(*NAVY)
    pdf.cell(0, 5.5, "5. Remaining Honest Blockers & Free-Tier Limits", new_x="LMARGIN", new_y="NEXT")
    pdf.body(
        "- Redis Free-Tier Exhaustion: Render Free (WorkSphere), Upstash Free (EduSphere), and Redis Cloud Free (ClientSphere, plaintext only) are all 1/1 used. REDIS_URL is safely omitted in production (Postgres Outbox remains authoritative).\n"
        "- Networking & Backups: Free tiers do not provide private VPC-only DB networking or managed multi-month PITR backups.\n"
        "- Governance PR #1 awaits independent human reviewer sign-off (no self-approval fabricated).\n"
        "- Evaluator Demo: demo@peoplecore.demo (limited Employee role; privileged credentials never embedded in frontend)."
    )

    OUT_PDF.parent.mkdir(parents=True, exist_ok=True)
    pdf.output(str(OUT_PDF))
    print(f"Generated submission PDF: {OUT_PDF} ({OUT_PDF.stat().st_size} bytes)")


if __name__ == "__main__":
    build_pdf()
