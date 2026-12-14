from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from api.frame_session import CAPTURE_TIMEOUT_SEC, sessions
from api.db import get_db, init_db
from api.appointments import router as appointments_router
from api.auth import current_patient, router as auth_router
from api.doctors import router as doctors_router
from api.models import Patient, PulseScan


app = FastAPI(title="Heartbeat API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()
app.include_router(appointments_router)
app.include_router(auth_router)
app.include_router(doctors_router)

@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}

class HeartbeatSessionStartRequest(BaseModel):
    duration_sec: float = Field(default=12.0, ge=10.0, le=CAPTURE_TIMEOUT_SEC)


class HeartbeatSessionStartResponse(BaseModel):
    session_id: str
    status: str
    capture_timeout_sec: float


class HeartbeatSessionFrameResponse(BaseModel):
    status: str
    progress: float
    bpm: float
    heart_status: str
    twin: Optional[Dict[str, Any]] = None
    quality: Optional[Dict[str, Any]] = None


class HeartbeatSessionFinishResponse(BaseModel):
    status: str
    bpm: float
    heart_status: str
    message: str
    plot_png_base64: Optional[str] = None
    stats: Dict[str, Any]
    series: Optional[Dict[str, Any]] = None
    twin: Optional[Dict[str, Any]] = None
    quality: Optional[Dict[str, Any]] = None


@app.post("/api/heartbeat/session/start", response_model=HeartbeatSessionStartResponse)
def start_session(req: HeartbeatSessionStartRequest, patient: Patient = Depends(current_patient), db: Session = Depends(get_db)) -> HeartbeatSessionStartResponse:
    try:
        sess = sessions.create(duration_sec=req.duration_sec, patient_id=patient.id)
    except Exception as e:
        raise HTTPException(500, "Failed to initialize heartbeat session.") from e
    db.add(PulseScan(id=sess.session_id, patient_id=patient.id))
    try:
        db.commit()
    except Exception:
        sessions.delete(sess.session_id)
        raise
    return HeartbeatSessionStartResponse(session_id=sess.session_id, status="running", capture_timeout_sec=CAPTURE_TIMEOUT_SEC)


@app.post("/api/heartbeat/session/{session_id}/frame", response_model=HeartbeatSessionFrameResponse)
async def push_frame(
    session_id: str,
    frame: UploadFile = File(...),
    capture_time: Optional[float] = Form(default=None, ge=0, le=120),
    patient: Patient = Depends(current_patient),
) -> HeartbeatSessionFrameResponse:
    if not frame.content_type or "image" not in frame.content_type:
        raise HTTPException(status_code=400, detail="Frame must be an image.")
    data = await frame.read()
    try:
        payload = sessions.process_frame(session_id, data, capture_time, patient_id=patient.id)
        return HeartbeatSessionFrameResponse(**payload)
    except KeyError:
        raise HTTPException(status_code=404, detail="Session not found.")
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/heartbeat/session/{session_id}/finish", response_model=HeartbeatSessionFinishResponse)
def finish_session(session_id: str, patient: Patient = Depends(current_patient), db: Session = Depends(get_db)) -> HeartbeatSessionFinishResponse:
    scan = db.get(PulseScan, session_id)
    if not scan or scan.patient_id != patient.id or scan.outcome == "interrupted":
        raise HTTPException(404, "Session not found.")
    if scan.result is not None:
        return HeartbeatSessionFinishResponse(**scan.result)
    try:
        payload = sessions.finish(session_id, patient_id=patient.id)
    except KeyError:
        raise HTTPException(404, "Session not found.")
    summary = {key: value for key, value in payload.items() if key not in ("plot_png_base64", "series")}
    saved = db.execute(update(PulseScan).where(
        PulseScan.id == session_id, PulseScan.patient_id == patient.id, PulseScan.outcome == "running",
    ).values(finished_at=datetime.utcnow(), outcome="completed" if payload["bpm"] > 0 else "no_reading",
             result=summary))
    db.commit()
    sessions.delete(session_id)
    if saved.rowcount != 1:
        db.refresh(scan)
        if scan.result is None:
            raise HTTPException(409, "This scan has been interrupted.")
        return HeartbeatSessionFinishResponse(**scan.result)
    return HeartbeatSessionFinishResponse(**payload)


@app.delete("/api/heartbeat/session/{session_id}", status_code=204)
def stop_session(session_id: str, patient: Patient = Depends(current_patient), db: Session = Depends(get_db)):
    stopped = db.execute(update(PulseScan).where(
        PulseScan.id == session_id, PulseScan.patient_id == patient.id, PulseScan.outcome == "running",
    ).values(outcome="interrupted", finished_at=datetime.utcnow()))
    db.commit()
    if stopped.rowcount:
        sessions.delete(session_id)


@app.get("/api/heartbeat/history")
def scan_history(patient: Patient = Depends(current_patient), db: Session = Depends(get_db)):
    rows = db.scalars(select(PulseScan).where(PulseScan.patient_id == patient.id).order_by(PulseScan.started_at.desc(), PulseScan.id))
    stale_before = datetime.utcnow() - timedelta(seconds=120)
    return [{
        "id": scan.id,
        "started_at": scan.started_at.replace(tzinfo=timezone.utc).isoformat(),
        "outcome": "interrupted" if scan.outcome == "running" and scan.started_at < stale_before else scan.outcome,
        "bpm": scan.result["bpm"] or None if scan.result else None,
        "heart_status": scan.result["heart_status"] if scan.result else None,
        "duration_sec": scan.result["stats"]["capture_duration_sec"] if scan.result else None,
        "message": scan.result["message"] if scan.result else None,
        "quality": scan.result.get("quality") if scan.result else None,
    } for scan in rows]
