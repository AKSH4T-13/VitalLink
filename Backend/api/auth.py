import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from api.db import get_db
from api.models import Patient

router = APIRouter(prefix="/api/auth", tags=["patients"])
bearer = HTTPBearer(auto_error=False)
secret = os.getenv("JWT_SECRET") or secrets.token_urlsafe(48)
issuer = "heartbeat-patients"


class Login(BaseModel):
    email: Annotated[EmailStr, Field(max_length=254)]
    password: str = Field(min_length=8, max_length=128)


class Signup(Login):
    name: str = Field(min_length=1, max_length=200)


class PatientOut(BaseModel):
    name: str
    email: str


class LoginOut(BaseModel):
    access_token: str
    patient: PatientOut


def password_hash(password: str, salt: bytes) -> str:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024).hex()


def unauthorized():
    return HTTPException(401, "Sign in to continue.", headers={"WWW-Authenticate": "Bearer"})


def current_patient(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> Patient:
    if credentials is None:
        raise unauthorized()
    try:
        claims = jwt.decode(credentials.credentials, secret, algorithms=["HS256"], issuer=issuer,
                            options={"require": ["sub", "iat", "exp", "iss"]})
        patient_id = int(claims["sub"])
    except (jwt.InvalidTokenError, ValueError):
        raise unauthorized()
    if not 0 < patient_id < 2**63:
        raise unauthorized()
    patient = db.get(Patient, patient_id)
    if patient is None:
        raise unauthorized()
    return patient


def login_result(patient: Patient):
    now = datetime.now(timezone.utc)
    token = jwt.encode({"sub": str(patient.id), "iat": now, "exp": now + timedelta(hours=2), "iss": issuer},
                       secret, algorithm="HS256")
    return LoginOut(access_token=token, patient=PatientOut(name=patient.name, email=patient.email))


@router.post("/signup", response_model=LoginOut, status_code=201)
def signup(payload: Signup, db: Session = Depends(get_db)):
    name = payload.name.strip()
    if not name:
        raise HTTPException(422, "Enter your name.")
    salt = secrets.token_bytes(16)
    patient = Patient(name=name, email=payload.email.lower(),
                      password_hash=f"{salt.hex()}:{password_hash(payload.password, salt)}")
    db.add(patient)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account already exists for this email.")
    db.refresh(patient)
    return login_result(patient)


@router.post("/login", response_model=LoginOut)
def login(payload: Login, db: Session = Depends(get_db)):
    patient = db.scalar(select(Patient).where(Patient.email == payload.email.lower()))
    salt, stored = patient.password_hash.split(":") if patient else (secrets.token_hex(16), "")
    if not hmac.compare_digest(password_hash(payload.password, bytes.fromhex(salt)), stored):
        raise HTTPException(401, "Email or password is incorrect.")
    return login_result(patient)


@router.get("/me", response_model=PatientOut)
def me(patient: Patient = Depends(current_patient)):
    return PatientOut(name=patient.name, email=patient.email)
