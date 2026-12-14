import os
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import DeclarativeBase, sessionmaker


def _default_db_url() -> str:
    # Production-friendly:
    # - set DATABASE_URL to Postgres/MySQL when deploying
    # - default to local SQLite for easy dev
    return os.getenv("DATABASE_URL", "sqlite:///./app.db")


DATABASE_URL = _default_db_url()


class Base(DeclarativeBase):
    pass


connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def init_db() -> None:
    from api.models import Appointment  # noqa: F401

    Base.metadata.create_all(bind=engine)
    with engine.begin() as connection:
        columns = {column["name"] for column in inspect(connection).get_columns("appointments")}
        if "patient_id" not in columns:
            connection.exec_driver_sql("ALTER TABLE appointments ADD COLUMN patient_id INTEGER REFERENCES patients(id)")
            connection.exec_driver_sql("CREATE INDEX ix_appointments_patient_id ON appointments (patient_id)")
        if "doctor_id" not in columns:
            connection.exec_driver_sql("ALTER TABLE appointments ADD COLUMN doctor_id INTEGER REFERENCES doctors(id)")
        if "slot_active" not in columns:
            connection.exec_driver_sql("ALTER TABLE appointments ADD COLUMN slot_active INTEGER")
        table = Appointment.__table__
        slot_index = next(index for index in table.indexes if index.name == "uq_doctor_appointment_slot")
        slot_index.create(connection, checkfirst=True)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

