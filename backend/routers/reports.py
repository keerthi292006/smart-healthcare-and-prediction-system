import re
import uuid
from typing import List, Optional
import fitz  # PyMuPDF
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session
from core.audit import create_notification, log_activity
from core.security import get_current_user_token
from database import get_db
from models import LabReport, User

router = APIRouter(tags=["reports"])

MAX_PDF_BYTES = 5 * 1024 * 1024  # 5 MB
DISCLAIMER = "Informational extraction only — not a medical diagnosis or prescription. Consult a qualified doctor."


class LabReportRequest(BaseModel):
    report_text: str
    title: Optional[str] = "Manual Lab Report"


class TestResult(BaseModel):
    test_name: str
    value: str
    units: str
    reference_range: str
    status: str  # "Normal" | "High" | "Low" | "Uncertain"


class ReportCorrectionRequest(BaseModel):
    title: Optional[str] = None
    insights: List[TestResult]


class DoctorVerifyRequest(BaseModel):
    doctor_notes: Optional[str] = ""


def _classify_value(value_str: str, ref_range: str) -> str:
    if not ref_range or not ref_range.strip():
        return "Uncertain"
    try:
        val = float(value_str)
        parts = re.split(r"\s*(?:-|to|–)\s*", ref_range.strip())
        if len(parts) != 2:
            return "Uncertain"
        r_min = float(parts[0])
        r_max = float(parts[1])
        if r_min > r_max:
            return "Uncertain"
        if val < r_min:
            return "Low"
        if val > r_max:
            return "High"
        return "Normal"
    except Exception:
        return "Uncertain"


def _build_summary(insights: List[dict]) -> str:
    if not insights:
        return f"No structured test values were detected. You can add or correct entries manually. ({DISCLAIMER})"
    abnormal = [i for i in insights if i["status"] in ("High", "Low")]
    uncertain = [i for i in insights if i["status"] == "Uncertain"]
    parts = [f"Parsed {len(insights)} test result(s)."]
    if abnormal:
        parts.append(
            "Out-of-range: " + ", ".join(f"{i['test_name']} ({i['status']})" for i in abnormal) + "."
        )
    else:
        parts.append("No out-of-range values detected among tests with reference ranges.")
    if uncertain:
        parts.append(f"{len(uncertain)} test(s) marked Uncertain (missing or unclear reference range).")
    parts.append(DISCLAIMER)
    return " ".join(parts)


def parse_lab_report_text(text: str) -> tuple[List[dict], str]:
    """Extract test names, values, units, and report-specific reference ranges using regex."""
    pattern_with_range = re.compile(
        r"([A-Za-z][A-Za-z0-9\s\-\(\)/]{1,45}?)\s*[:\-]?\s*"
        r"([-+]?\d+(?:\.\d+)?)\s*"
        r"([a-zA-Z/%µμ\^0-9\*]+(?:/[a-zA-Z0-9]+)?)?\s*"
        r"[\(\[]?\s*(\d+(?:\.\d+)?\s*(?:-|to|–)\s*\d+(?:\.\d+)?)\s*[\)\]]?"
    )
    pattern_no_range = re.compile(
        r"^([A-Za-z][A-Za-z0-9\s\-]{2,40}?)\s*[:\-]\s*"
        r"([-+]?\d+(?:\.\d+)?)\s*"
        r"([a-zA-Z/%µμ]+(?:/[a-zA-Z0-9]+)?)?$"
    )

    insights: List[dict] = []
    seen = set()

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if len(line) < 4:
            continue

        m = pattern_with_range.search(line)
        if m:
            test_name = m.group(1).strip(" :-")
            val_str = m.group(2).strip()
            units = (m.group(3) or "").strip()
            ref_range = re.sub(r"\s*(?:to|–)\s*", "-", m.group(4).strip())
            status = _classify_value(val_str, ref_range)
        else:
            m2 = pattern_no_range.match(line)
            if not m2:
                continue
            test_name = m2.group(1).strip(" :-")
            val_str = m2.group(2).strip()
            units = (m2.group(3) or "").strip()
            ref_range = ""
            status = "Uncertain"

        key = test_name.lower()
        if key in seen:
            continue
        seen.add(key)

        insights.append(
            {
                "test_name": test_name,
                "value": val_str,
                "units": units,
                "reference_range": ref_range,
                "status": status,
            }
        )

    return insights, _build_summary(insights)


def _get_user(current_user: dict, db: Session) -> User:
    user = db.query(User).filter(User.email == current_user["email"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _report_to_dict(r: LabReport, patient_name: str = "") -> dict:
    return {
        "id": str(r.id),
        "patient_id": str(r.patient_id),
        "patient_name": patient_name,
        "title": r.title,
        "source_type": r.source_type,
        "insights": r.insights or [],
        "summary": r.summary,
        "review_status": r.review_status or "Pending Review",
        "reviewed_by": r.reviewed_by or "",
        "doctor_notes": r.doctor_notes or "",
        "created_at": r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else "",
    }


def _authorize_report(report: LabReport, user: User):
    if user.role in ("doctor", "admin"):
        return
    if report.patient_id == user.user_id:
        return
    raise HTTPException(status_code=403, detail="Not authorized to access this lab report")


@router.post("/analyze")
def analyze_report(
    payload: LabReportRequest,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    if not payload.report_text or len(payload.report_text.strip()) < 5:
        raise HTTPException(status_code=400, detail="Report text is too short or empty.")

    user = _get_user(current_user, db)
    insights, summary = parse_lab_report_text(payload.report_text)

    report = LabReport(
        patient_id=user.user_id,
        title=(payload.title or "Manual Lab Report").strip(),
        source_type="text",
        raw_text=payload.report_text[:10000],
        insights=insights,
        summary=summary,
        review_status="Pending Review",
    )
    db.add(report)
    log_activity(db, "LAB_REPORT_ANALYZED", f"{user.email} analyzed manual lab report", user.user_id, user.email)
    db.commit()
    db.refresh(report)
    return _report_to_dict(report, user.name)


@router.post("/upload-pdf")
async def upload_pdf_report(
    file: UploadFile = File(...),
    title: str = Form("PDF Lab Report"),
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_user(current_user, db)

    filename = (file.filename or "").lower()
    if not filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only .pdf files are supported.")

    raw_bytes = await file.read()
    if len(raw_bytes) > MAX_PDF_BYTES:
        raise HTTPException(status_code=400, detail="PDF file exceeds the 5 MB size limit.")
    if not raw_bytes.startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="Invalid PDF file header.")

    try:
        doc = fitz.open(stream=raw_bytes, filetype="pdf")
        extracted_pages = [page.get_text("text") for page in doc]
        doc.close()
    except Exception:
        raise HTTPException(status_code=400, detail="Could not read PDF document.")

    extracted_text = "\n".join(extracted_pages).strip()
    if len(extracted_text) < 15:
        raise HTTPException(
            status_code=422,
            detail="This PDF appears to be scanned or image-only and contains no selectable text. Please paste the lab report text manually.",
        )

    insights, summary = parse_lab_report_text(extracted_text)
    report = LabReport(
        patient_id=user.user_id,
        title=(title or file.filename or "PDF Lab Report").strip(),
        source_type="pdf",
        raw_text=extracted_text[:10000],
        insights=insights,
        summary=summary,
        review_status="Pending Review",
    )
    db.add(report)
    log_activity(db, "LAB_PDF_UPLOADED", f"{user.email} uploaded PDF lab report ({file.filename})", user.user_id, user.email)
    db.commit()
    db.refresh(report)
    return _report_to_dict(report, user.name)


@router.get("/history")
def list_report_history(
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_user(current_user, db)
    query = db.query(LabReport)
    if user.role == "patient":
        query = query.filter(LabReport.patient_id == user.user_id)

    reports = query.order_by(LabReport.created_at.desc()).limit(30).all()
    user_map = {u.user_id: u.name for u in db.query(User).all()}
    return {"reports": [_report_to_dict(r, user_map.get(r.patient_id, "Patient")) for r in reports]}


@router.put("/{report_id}")
def update_extracted_report(
    report_id: str,
    payload: ReportCorrectionRequest,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_user(current_user, db)
    report = db.query(LabReport).filter(LabReport.id == uuid.UUID(report_id)).first()
    if not report:
        raise HTTPException(status_code=404, detail="Lab report not found")
    _authorize_report(report, user)

    corrected = []
    for item in payload.insights:
        status = _classify_value(item.value, item.reference_range)
        corrected.append(
            {
                "test_name": item.test_name.strip(),
                "value": item.value.strip(),
                "units": item.units.strip(),
                "reference_range": item.reference_range.strip(),
                "status": status,
            }
        )

    if payload.title:
        report.title = payload.title.strip()
    report.insights = corrected
    report.summary = _build_summary(corrected)
    log_activity(db, "LAB_REPORT_CORRECTED", f"Report {report_id} manually corrected by {user.email}", user.user_id, user.email)
    db.commit()
    db.refresh(report)
    pat = db.query(User).filter(User.user_id == report.patient_id).first()
    return _report_to_dict(report, pat.name if pat else "Patient")


@router.get("/{report_id}/compare")
def compare_with_previous(
    report_id: str,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_user(current_user, db)
    current = db.query(LabReport).filter(LabReport.id == uuid.UUID(report_id)).first()
    if not current:
        raise HTTPException(status_code=404, detail="Lab report not found")
    _authorize_report(current, user)

    previous = (
        db.query(LabReport)
        .filter(
            LabReport.patient_id == current.patient_id,
            LabReport.created_at < current.created_at,
        )
        .order_by(LabReport.created_at.desc())
        .first()
    )

    if not previous:
        return {"has_previous": False, "previous_date": None, "comparisons": []}

    prev_map = {
        (item.get("test_name") or "").strip().lower(): item
        for item in (previous.insights or [])
    }

    comparisons = []
    for cur in current.insights or []:
        key = (cur.get("test_name") or "").strip().lower()
        prev = prev_map.get(key)
        if not prev:
            comparisons.append(
                {
                    "test_name": cur.get("test_name"),
                    "current_value": cur.get("value"),
                    "previous_value": "—",
                    "units": cur.get("units", ""),
                    "delta": "—",
                    "trend": "New",
                }
            )
            continue

        try:
            c_val = float(cur.get("value", 0))
            p_val = float(prev.get("value", 0))
            diff = round(c_val - p_val, 2)
            trend = "Increased" if diff > 0 else ("Decreased" if diff < 0 else "Unchanged")
            delta_str = f"{diff:+g}"
        except Exception:
            delta_str = "—"
            trend = "Unchanged"

        comparisons.append(
            {
                "test_name": cur.get("test_name"),
                "current_value": cur.get("value"),
                "previous_value": prev.get("value"),
                "units": cur.get("units", ""),
                "delta": delta_str,
                "trend": trend,
            }
        )

    return {
        "has_previous": True,
        "previous_title": previous.title,
        "previous_date": previous.created_at.strftime("%Y-%m-%d %H:%M") if previous.created_at else "",
        "comparisons": comparisons,
    }


@router.patch("/{report_id}/verify")
def verify_report(
    report_id: str,
    payload: DoctorVerifyRequest,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_user(current_user, db)
    if user.role not in ("doctor", "admin"):
        raise HTTPException(status_code=403, detail="Only doctors or admins can verify lab reports")

    report = db.query(LabReport).filter(LabReport.id == uuid.UUID(report_id)).first()
    if not report:
        raise HTTPException(status_code=404, detail="Lab report not found")

    report.review_status = "Verified"
    report.reviewed_by = user.name
    report.doctor_notes = (payload.doctor_notes or "").strip()

    create_notification(
        db,
        report.patient_id,
        "LAB_REPORT",
        f"{user.name} reviewed and verified your lab report ({report.title}).",
    )
    log_activity(db, "LAB_REPORT_VERIFIED", f"{user.email} verified report {report_id}", user.user_id, user.email)
    db.commit()
    db.refresh(report)
    pat = db.query(User).filter(User.user_id == report.patient_id).first()
    return _report_to_dict(report, pat.name if pat else "Patient")
