from __future__ import annotations

from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import asc, desc, or_, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from api.auth import current_patient
from api.db import get_db
from api.doctors import available_slots, clinic_now
from api.models import Appointment, AppointmentStatus, Doctor, Patient

router = APIRouter(prefix="/api/appointments", tags=["appointments"])


def require_slot(db: Session, doctor_id: int, day: date, time: str, *, exclude_id: int | None = None) -> Doctor:
    doctor = db.get(Doctor, doctor_id)
    if doctor is None:
        raise HTTPException(404, "Doctor not found.")
    if time not in available_slots(db, doctor, day, exclude_id=exclude_id):
        raise HTTPException(409, "That time is unavailable. Choose an available slot.")
    return doctor


def commit_booking(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That time is already booked. Choose another slot.")


class AppointmentCreate(BaseModel):
    full_name: str = Field(min_length=1, max_length=200)
    phone: str = Field(min_length=6, max_length=50)
    email: Optional[str] = Field(default=None, max_length=200)
    reason: str = Field(min_length=1, max_length=5000)
    doctor_id: int = Field(gt=0)
    appointment_date: date
    appointment_time: str = Field(min_length=4, max_length=10)  # HH:MM


class AppointmentReschedule(BaseModel):
    doctor_id: int | None = Field(default=None, gt=0)
    appointment_date: date
    appointment_time: str = Field(min_length=4, max_length=10)


class AppointmentOut(BaseModel):
    id: int
    full_name: str
    phone: str
    email: Optional[str] = None
    reason: str
    doctor: Optional[str] = None
    doctor_id: int | None = None
    appointment_date: str
    appointment_time: str
    status: str
    booking_timestamp: str

    @staticmethod
    def from_model(a: Appointment) -> "AppointmentOut":
        return AppointmentOut(
            id=a.id,
            full_name=a.full_name,
            phone=a.phone,
            email=a.email,
            reason=a.reason,
            doctor=a.doctor,
            doctor_id=a.doctor_id,
            appointment_date=a.appointment_date.isoformat(),
            appointment_time=a.appointment_time,
            status=a.status.value if hasattr(a.status, "value") else str(a.status),
            booking_timestamp=a.booking_timestamp.isoformat(),
        )


@router.post("", response_model=AppointmentOut)
def create_appointment(payload: AppointmentCreate, db: Session = Depends(get_db), patient: Patient = Depends(current_patient)) -> AppointmentOut:
    doctor = require_slot(db, payload.doctor_id, payload.appointment_date, payload.appointment_time)

    appt = Appointment(
        patient_id=patient.id,
        full_name=payload.full_name.strip(),
        phone=payload.phone.strip(),
        email=payload.email.strip() if payload.email else None,
        reason=payload.reason.strip(),
        doctor=doctor.booking_name,
        doctor_id=doctor.id,
        slot_active=1,
        appointment_date=payload.appointment_date,
        appointment_time=payload.appointment_time,
        status=AppointmentStatus.Upcoming,
    )

    db.add(appt)
    commit_booking(db)
    db.refresh(appt)
    return AppointmentOut.from_model(appt)


@router.get("", response_model=List[AppointmentOut])
def list_appointments(db: Session = Depends(get_db), patient: Patient = Depends(current_patient)) -> List[AppointmentOut]:
    rows = db.query(Appointment).filter(Appointment.patient_id == patient.id).order_by(desc(Appointment.booking_timestamp)).all()
    return [AppointmentOut.from_model(a) for a in rows]


@router.get("/upcoming", response_model=List[AppointmentOut])
def upcoming_appointments(db: Session = Depends(get_db), patient: Patient = Depends(current_patient)) -> List[AppointmentOut]:
    today = clinic_now().date()
    rows = (
        db.query(Appointment).filter(Appointment.patient_id == patient.id)
        .filter(Appointment.status == AppointmentStatus.Upcoming)
        .filter(Appointment.appointment_date >= today)
        .order_by(asc(Appointment.appointment_date), asc(Appointment.appointment_time))
        .all()
    )
    return [AppointmentOut.from_model(a) for a in rows]


@router.get("/history", response_model=List[AppointmentOut])
def appointment_history(db: Session = Depends(get_db), patient: Patient = Depends(current_patient)) -> List[AppointmentOut]:
    today = clinic_now().date()
    rows = (
        db.query(Appointment).filter(Appointment.patient_id == patient.id)
        .filter(
            or_(
                Appointment.status.in_([AppointmentStatus.Completed, AppointmentStatus.Cancelled]),
                Appointment.appointment_date < today,
            )
        )
        .order_by(desc(Appointment.appointment_date), desc(Appointment.appointment_time))
        .all()
    )
    return [AppointmentOut.from_model(a) for a in rows]


@router.patch("/{appointment_id}/cancel", response_model=AppointmentOut)
def cancel(appointment_id: int, db: Session = Depends(get_db), patient: Patient = Depends(current_patient)) -> AppointmentOut:
    appt = db.query(Appointment).filter(Appointment.patient_id == patient.id).filter(Appointment.id == appointment_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found.")
    if appt.status == AppointmentStatus.Cancelled:
        return AppointmentOut.from_model(appt)

    db.execute(update(Appointment).where(
        Appointment.id == appointment_id, Appointment.patient_id == patient.id,
        Appointment.status != AppointmentStatus.Cancelled,
    ).values(status=AppointmentStatus.Cancelled, slot_active=None))
    db.commit()
    db.refresh(appt)
    return AppointmentOut.from_model(appt)


@router.patch("/{appointment_id}/reschedule", response_model=AppointmentOut)
def reschedule(appointment_id: int, payload: AppointmentReschedule, db: Session = Depends(get_db), patient: Patient = Depends(current_patient)) -> AppointmentOut:
    appt = db.query(Appointment).filter(Appointment.patient_id == patient.id, Appointment.id == appointment_id).first()
    if not appt:
        raise HTTPException(404, "Appointment not found.")
    if appt.status != AppointmentStatus.Upcoming:
        raise HTTPException(409, "Only upcoming appointments can be rescheduled.")
    doctor_id = appt.doctor_id or payload.doctor_id
    if doctor_id is None:
        raise HTTPException(422, "Select a doctor for this appointment.")
    doctor = require_slot(db, doctor_id, payload.appointment_date, payload.appointment_time, exclude_id=appt.id)
    try:
        changed = db.execute(update(Appointment).where(
            Appointment.id == appointment_id, Appointment.patient_id == patient.id,
            Appointment.status == AppointmentStatus.Upcoming,
            Appointment.doctor_id == appt.doctor_id,
            Appointment.appointment_date == appt.appointment_date, Appointment.appointment_time == appt.appointment_time,
        ).values(doctor_id=doctor.id, doctor=doctor.booking_name, slot_active=1,
                 appointment_date=payload.appointment_date, appointment_time=payload.appointment_time))
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That time is already booked. Choose another slot.")
    if changed.rowcount != 1:
        db.rollback()
        raise HTTPException(409, "The appointment changed. Refresh and try again.")
    commit_booking(db)
    db.refresh(appt)
    return AppointmentOut.from_model(appt)
