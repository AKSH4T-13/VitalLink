from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from api.auth import current_patient
from api.db import get_db
from api.models import Appointment, AppointmentStatus, Doctor

router = APIRouter(prefix="/api/doctors", tags=["doctors"], dependencies=[Depends(current_patient)])
CLINIC_TIMEZONE = timezone(timedelta(hours=5, minutes=30), "IST")
SLOT_MINUTES = 30


class DoctorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    specialty: str
    weekdays: list[int]
    opens_at: time
    closes_at: time
    is_demo: bool


def clinic_now() -> datetime:
    return datetime.now(CLINIC_TIMEZONE)


def minutes(value: time) -> int:
    return value.hour * 60 + value.minute


def available_slots(db: Session, doctor: Doctor, day: date, *, exclude_id: int | None = None) -> list[str]:
    if day.weekday() not in doctor.weekdays:
        return []
    reserved = set(db.scalars(select(Appointment.appointment_time).where(
        Appointment.doctor_id == doctor.id, Appointment.appointment_date == day,
        Appointment.slot_active == 1, Appointment.id != (exclude_id or 0),
    )))
    legacy = db.scalars(select(Appointment.appointment_time).where(
        Appointment.doctor_id.is_(None), func.lower(func.trim(Appointment.doctor)) == doctor.name.lower(),
        Appointment.appointment_date == day, Appointment.status != AppointmentStatus.Cancelled,
        Appointment.id != (exclude_id or 0),
    ))
    legacy_starts = [minutes(datetime.strptime(value, "%H:%M").time()) for value in legacy]
    now = clinic_now()
    slots = []
    for start in range(minutes(doctor.opens_at), minutes(doctor.closes_at) - SLOT_MINUTES + 1, SLOT_MINUTES):
        slot = time(start // 60, start % 60)
        label = slot.strftime("%H:%M")
        if (datetime.combine(day, slot, CLINIC_TIMEZONE) > now and label not in reserved
                and all(abs(start - old_start) >= SLOT_MINUTES for old_start in legacy_starts)):
            slots.append(label)
    return slots


@router.get("", response_model=list[DoctorOut])
def list_doctors(db: Session = Depends(get_db)):
    return db.scalars(select(Doctor).order_by(Doctor.name, Doctor.id)).all()


@router.get("/{doctor_id}/slots", response_model=list[str])
def list_slots(doctor_id: int, day: date, db: Session = Depends(get_db)):
    doctor = db.get(Doctor, doctor_id)
    if not doctor:
        raise HTTPException(404, "Doctor not found.")
    return available_slots(db, doctor, day)
