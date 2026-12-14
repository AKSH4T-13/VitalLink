"""Populate the local VitalLink doctor directory with fictional profiles."""

from datetime import time

from sqlalchemy import select

from api.db import SessionLocal, init_db
from api.models import Doctor


PROFILES = (
    ("01", "Dr. Ira Devkant", "Cardiology", [0, 2, 4], time(9), time(12)),
    ("02", "Dr. Vihaan Morvay", "Electrophysiology", [1, 3], time(14), time(18)),
    ("03", "Dr. Meher Sutravan", "Cardiology · Palpitations", [0, 1, 2, 3, 4], time(10, 30), time(15, 30)),
    ("04", "Dr. Nivaan Arkel", "Preventive Cardiology", [2, 4, 5], time(8, 30), time(13)),
    ("05", "Dr. Saavi Merul", "Electrophysiology · Slow Heart Rates", [1, 3, 5], time(16), time(20)),
    ("06", "Dr. Ahan Velkar", "Cardiology · ECG and Holter Review", [0, 3, 6], time(11), time(14, 30)),
    ("07", "Dr. Rhea Tanvark", "Electrophysiology · Atrial Fibrillation", [0, 2, 5], time(8), time(11, 30)),
    ("08", "Dr. Kabir Vayden", "Electrophysiology · Fast Heart Rates", [1, 4, 6], time(12, 30), time(16)),
    ("09", "Dr. Anika Sorvel", "Electrophysiology · Pacemaker Follow-up", [0, 3, 5], time(13, 30), time(17, 30)),
    ("10", "Dr. Dev Arvitan", "Cardiology · Exercise Heart Rate", [1, 2, 4], time(7, 30), time(11)),
    ("11", "Dr. Tara Navren", "Cardiology · Heart Rate in Heart Failure", [2, 3, 6], time(15), time(19)),
)


def main():
    init_db()
    with SessionLocal() as db:
        existing = {doctor.registration: doctor for doctor in db.scalars(
            select(Doctor).where(Doctor.registration.startswith("VITALLINK-DEMO-"))
        )}
        added = 0
        updated = 0
        for code, name, specialty, weekdays, opens_at, closes_at in PROFILES:
            registration = f"VITALLINK-DEMO-{code}"
            if registration in existing:
                doctor = existing[registration]
                if doctor.specialty != specialty:
                    doctor.specialty = specialty
                    updated += 1
                continue
            db.add(Doctor(registration=registration, name=name, specialty=specialty,
                          weekdays=weekdays, opens_at=opens_at, closes_at=closes_at))
            added += 1
        db.commit()
    print(f"Added {added} fictional demo doctor profiles; updated {updated} specialty labels.")


if __name__ == "__main__":
    main()
