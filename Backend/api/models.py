import enum
from datetime import date, datetime, time

from sqlalchemy import JSON, Date, DateTime, Enum, ForeignKey, Index, Integer, String, Text, Time
from sqlalchemy.orm import Mapped, mapped_column

from api.db import Base


class AppointmentStatus(str, enum.Enum):
    Upcoming = "Upcoming"
    Completed = "Completed"
    Cancelled = "Cancelled"


class Patient(Base):
    __tablename__ = "patients"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str] = mapped_column(String(200))


class Doctor(Base):
    __tablename__ = "doctors"

    id: Mapped[int] = mapped_column(primary_key=True)
    registration: Mapped[str] = mapped_column(String(100), unique=True)
    name: Mapped[str] = mapped_column(String(200))
    specialty: Mapped[str] = mapped_column(String(200))
    weekdays: Mapped[list[int]] = mapped_column(JSON)
    opens_at: Mapped[time] = mapped_column(Time)
    closes_at: Mapped[time] = mapped_column(Time)

    @property
    def is_demo(self) -> bool:
        return self.registration.startswith("VITALLINK-DEMO-")

    @property
    def booking_name(self) -> str:
        return f"{self.name} (Demo)" if self.is_demo else self.name


class PulseScan(Base):
    __tablename__ = "pulse_scans"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"), index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)
    outcome: Mapped[str] = mapped_column(String(20), default="running")
    result: Mapped[dict | None] = mapped_column(JSON(none_as_null=True))


class Appointment(Base):
    __tablename__ = "appointments"
    __table_args__ = (
        Index("uq_doctor_appointment_slot", "doctor_id", "appointment_date", "appointment_time", "slot_active", unique=True),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    patient_id: Mapped[int | None] = mapped_column(ForeignKey("patients.id"), index=True)

    # User details
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    phone: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    email: Mapped[str | None] = mapped_column(String(200), nullable=True)

    # Appointment details
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    doctor: Mapped[str | None] = mapped_column(String(200), nullable=True, index=True)
    doctor_id: Mapped[int | None] = mapped_column(ForeignKey("doctors.id"))
    # Active rows use 1. Cancelled and legacy rows use NULL to release the unique slot.
    slot_active: Mapped[int | None] = mapped_column(Integer)
    appointment_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    appointment_time: Mapped[str] = mapped_column(String(10), nullable=False, index=True)  # "HH:MM"

    status: Mapped[AppointmentStatus] = mapped_column(
        Enum(AppointmentStatus, name="appointment_status"),
        default=AppointmentStatus.Upcoming,
        nullable=False,
        index=True,
    )

    booking_timestamp: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

