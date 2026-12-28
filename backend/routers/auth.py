from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models import User
from core.security import (
    verify_password,
    get_password_hash,
    create_access_token,
    ACCESS_TOKEN_EXPIRE_MINUTES,
    get_current_user_token,
)
from core.audit import log_activity
from datetime import timedelta
from pydantic import BaseModel, EmailStr
from typing import Optional, Dict, Any

router = APIRouter(tags=["auth"])


class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: str = "patient"  # patient | doctor


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    specialty: Optional[str] = None
    bio: Optional[str] = None
    experience_years: Optional[int] = None
    demographics: Optional[Dict[str, Any]] = None


@router.post("/register")
def register(user: UserCreate, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == user.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    role = user.role.lower()
    if role not in ("patient", "doctor"):
        raise HTTPException(status_code=400, detail="Role must be patient or doctor")

    new_user = User(
        name=user.name.strip(),
        email=user.email.strip().lower(),
        password_hash=get_password_hash(user.password),
        role=role,
        is_approved=(role != "doctor"),
    )
    db.add(new_user)
    db.flush()
    log_activity(
        db,
        action="USER_REGISTERED",
        details=f"New {role} account registered: {new_user.email}",
        user_id=new_user.user_id,
        actor_email=new_user.email,
    )
    db.commit()
    db.refresh(new_user)
    return {"message": "Registered successfully", "user_id": str(new_user.user_id)}


@router.post("/login")
def login(user: UserLogin, db: Session = Depends(get_db)):
    db_user = db.query(User).filter(User.email == user.email.strip().lower()).first()
    if not db_user or not verify_password(user.password, db_user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_access_token(
        data={"sub": db_user.email, "role": db_user.role},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    return {"access_token": token, "token_type": "bearer"}


@router.get("/me")
def read_me(
    current_user_token: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.email == current_user_token["email"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {
        "user_id": str(user.user_id),
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "specialty": user.specialty,
        "bio": user.bio,
        "experience_years": user.experience_years,
        "phone": user.phone,
        "demographics": user.demographics or {},
        "profile_complete": bool(user.role != "doctor" or user.specialty),
        "is_approved": bool(user.is_approved) if user.is_approved is not None else False,
    }


@router.put("/profile")
def update_profile(
    data: ProfileUpdate,
    current_user_token: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.email == current_user_token["email"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if data.name is not None and data.name.strip():
        user.name = data.name.strip()
    if data.phone is not None:
        user.phone = data.phone.strip()

    if user.role == "doctor":
        if data.specialty is not None:
            user.specialty = data.specialty
        if data.bio is not None:
            user.bio = data.bio
        if data.experience_years is not None:
            user.experience_years = data.experience_years
    else:
        if data.demographics is not None:
            user.demographics = data.demographics

    log_activity(
        db,
        action="PROFILE_UPDATED",
        details=f"Updated profile for {user.email}",
        user_id=user.user_id,
        actor_email=user.email,
    )
    db.commit()
    db.refresh(user)
    return {"message": "Profile updated", "specialty": user.specialty}
