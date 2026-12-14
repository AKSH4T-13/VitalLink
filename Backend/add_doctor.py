"""Add a verified doctor and their fixed weekly schedule to the clinic directory."""
import argparse
from datetime import datetime

from sqlalchemy.exc import IntegrityError

from api.db import SessionLocal, init_db
from api.models import Doctor

DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--registration", required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--specialty", required=True)
    parser.add_argument("--days", nargs="+", choices=DAYS, required=True)
    parser.add_argument("--opens", required=True, metavar="HH:MM")
    parser.add_argument("--closes", required=True, metavar="HH:MM")
    args = parser.parse_args()
    name, specialty, registration = args.name.strip(), args.specialty.strip(), args.registration.strip().upper()
    if not name or not specialty or not registration or len(name) > 200 or len(specialty) > 200 or len(registration) > 100:
        parser.error("Enter the doctor's name, specialty and registration number.")
    if registration.startswith("VITALLINK-DEMO-"):
        parser.error("That registration prefix is reserved for the demo directory.")
    try:
        opens = datetime.strptime(args.opens, "%H:%M").time()
        closes = datetime.strptime(args.closes, "%H:%M").time()
    except ValueError:
        parser.error("Working hours must use HH:MM.")
    if opens >= closes or opens.minute % 30 or closes.minute % 30:
        parser.error("Working hours must span at least one 30-minute slot and align to :00 or :30.")
    init_db()
    with SessionLocal() as db:
        doctor = Doctor(name=name, specialty=specialty, registration=registration,
                        weekdays=sorted({DAYS.index(day) for day in args.days}), opens_at=opens, closes_at=closes)
        db.add(doctor)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            parser.error("A doctor with this registration number already exists.")
        print(f"Added {doctor.name} ({doctor.specialty}), ID {doctor.id}.")


if __name__ == "__main__":
    main()
