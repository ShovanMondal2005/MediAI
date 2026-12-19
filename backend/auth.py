
import os
import re
import hmac
import hashlib
import secrets
import smtplib

from pathlib import Path
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Literal

from dotenv import load_dotenv
from fastapi import APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from jose import jwt, JWTError


from auth_database import (
    create_employee,
    create_admin_account,
    create_first_main_admin_account,
    deactivate_admin,
    get_all_admins,
    create_handover_request,
    get_handover_requests,
    respond_to_handover,
    get_user_by_email,
    get_user_by_id,
    get_otp_challenge,
    create_otp_challenge,
    increment_otp_attempts,
    mark_otp_used,
    get_connection
)



# ---------------------------------
# Configuration
# ---------------------------------

BASE_DIR = Path(__file__).resolve().parent
ENV_PATH = BASE_DIR / ".env"

load_dotenv(ENV_PATH)

# Automatically create a secure JWT key if missing.
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")

if not JWT_SECRET_KEY:
    JWT_SECRET_KEY = secrets.token_urlsafe(48)

    with open(ENV_PATH, "a", encoding="utf-8") as env_file:
        env_file.write(f"\nJWT_SECRET_KEY={JWT_SECRET_KEY}\n")

    os.environ["JWT_SECRET_KEY"] = JWT_SECRET_KEY


EMAIL_ADDRESS = os.getenv("EMAIL_ADDRESS")
EMAIL_APP_PASSWORD = os.getenv("EMAIL_APP_PASSWORD")

JWT_ALGORITHM = "HS256"
TOKEN_EXPIRE_MINUTES = 60 * 24

OTP_EXPIRE_MINUTES = 5
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_SECONDS = 60

router = APIRouter(prefix="/auth", tags=["Authentication"])

security = HTTPBearer(auto_error=False)


# ---------------------------------
# Request Models
# ---------------------------------

class SendOTPRequest(BaseModel):
    email: str = Field(min_length=5, max_length=150)
    purpose: Literal["login", "register"]
    role: Literal["admin", "employee"] = "employee"


class VerifyOTPRequest(BaseModel):
    challenge_id: int
    otp: str = Field(pattern=r"^\d{6}$")
    purpose: Literal["login", "register"]
    role: Literal["admin", "employee"] = "employee"
    name: str | None = Field(default=None, min_length=2, max_length=100)


class CreateAdminRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=150)
    is_main_admin: bool = False


class FirstMainAdminRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=150)


class HandoverRequest(BaseModel):
    admin_id: int = Field(gt=0)


class HandoverResponse(BaseModel):
    accept: bool

# ---------------------------------
# Helper Functions
# ---------------------------------

def normalize_email(email):
    email = email.strip().lower()

    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(
            status_code=400,
            detail="Please enter a valid email address."
        )

    return email


def get_public_user(user):
    return {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"],
        "role": user["role"],
        "status": user["status"],
        "is_main_admin": bool(user["is_main_admin"])
    }

def create_access_token(user):
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=TOKEN_EXPIRE_MINUTES
    )

    payload = {
        "sub": str(user["id"]),
        "role": user["role"],
        "exp": expire
    }

    return jwt.encode(
        payload,
        JWT_SECRET_KEY,
        algorithm=JWT_ALGORITHM
    )


def get_otp_hash(otp):
    return hmac.new(
        JWT_SECRET_KEY.encode("utf-8"),
        otp.encode("utf-8"),
        hashlib.sha256
    ).hexdigest()


def send_email_otp(receiver_email, otp):
    if not EMAIL_ADDRESS or not EMAIL_APP_PASSWORD:
        raise HTTPException(
            status_code=500,
            detail="Gmail SMTP configuration is missing in backend .env."
        )

    message = EmailMessage()
    message["Subject"] = "Your Local AI Agent Verification Code"
    message["From"] = EMAIL_ADDRESS
    message["To"] = receiver_email

    message.set_content(f"""
Hello,

Your verification code for Local AI Agent is:

{otp}

This OTP will expire in 5 minutes.

Do not share this code with anyone.

If you did not request this code, please ignore this email.

Local AI Agent Team
""")

    try:
        with smtplib.SMTP("smtp.gmail.com", 587, timeout=20) as server:
            server.starttls()
            server.login(EMAIL_ADDRESS, EMAIL_APP_PASSWORD)
            server.send_message(message)

    except Exception:
        raise HTTPException(
            status_code=502,
            detail="Unable to send OTP email. Please check Gmail SMTP settings."
        )


def check_resend_limit(email, purpose):
    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("""
        SELECT created_at
        FROM otp_challenges
        WHERE email = ? AND purpose = ?
        ORDER BY id DESC
        LIMIT 1
    """, (email, purpose))

    previous = cursor.fetchone()
    connection.close()

    if previous:
        previous_time = datetime.fromisoformat(previous["created_at"])
        elapsed = (
            datetime.now(timezone.utc) - previous_time
        ).total_seconds()

        if elapsed < OTP_RESEND_SECONDS:
            remaining = int(OTP_RESEND_SECONDS - elapsed) + 1

            raise HTTPException(
                status_code=429,
                detail=f"Please wait {remaining} seconds before requesting another OTP."
            )


def require_user_role(user, role):
    if user["role"] != role:
        raise HTTPException(
            status_code=403,
            detail="You cannot login through this portal."
        )

    if user["status"] != "approved":
        raise HTTPException(
            status_code=403,
            detail="Your account is not active."
        )


# ---------------------------------
# Send OTP API
# ---------------------------------

@router.post("/otp/send")
def send_otp(data: SendOTPRequest):

    email = normalize_email(data.email)

    if data.purpose == "register":

        if data.role != "employee":
            raise HTTPException(
                status_code=403,
                detail="Admin registration is not allowed."
            )

        if get_user_by_email(email):
            raise HTTPException(
                status_code=409,
                detail="This email is already registered. Please login."
            )

    elif data.purpose == "login":

        user = get_user_by_email(email)

        if not user:
            raise HTTPException(
                status_code=404,
                detail="No account found with this email."
            )

        require_user_role(user, data.role)

    check_resend_limit(email, data.purpose)

    otp = str(secrets.randbelow(900000) + 100000)

    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=OTP_EXPIRE_MINUTES)

    # Send OTP first. Never return the OTP to the frontend.
    send_email_otp(email, otp)

    challenge_id = create_otp_challenge(
        email=email,
        otp_hash=get_otp_hash(otp),
        purpose=data.purpose,
        expires_at=expires_at.isoformat(),
        created_at=now.isoformat()
    )

    return {
        "success": True,
        "message": "OTP sent successfully to your email.",
        "challenge_id": challenge_id,
        "expires_in_seconds": OTP_EXPIRE_MINUTES * 60
    }


# ---------------------------------
# Verify OTP API
# ---------------------------------

@router.post("/otp/verify")
def verify_otp(data: VerifyOTPRequest):

    challenge = get_otp_challenge(data.challenge_id)

    if not challenge:
        raise HTTPException(
            status_code=404,
            detail="OTP request not found. Please request a new OTP."
        )

    if challenge["used"]:
        raise HTTPException(
            status_code=400,
            detail="This OTP has already been used."
        )

    if challenge["purpose"] != data.purpose:
        raise HTTPException(
            status_code=400,
            detail="Invalid OTP verification purpose."
        )

    if challenge["attempts"] >= OTP_MAX_ATTEMPTS:
        mark_otp_used(data.challenge_id)

        raise HTTPException(
            status_code=429,
            detail="Too many incorrect attempts. Please request a new OTP."
        )

    expires_at = datetime.fromisoformat(challenge["expires_at"])

    if datetime.now(timezone.utc) > expires_at:
        mark_otp_used(data.challenge_id)

        raise HTTPException(
            status_code=400,
            detail="OTP expired. Please request a new OTP."
        )

    entered_hash = get_otp_hash(data.otp)

    if not hmac.compare_digest(
        entered_hash,
        challenge["otp_hash"]
    ):
        increment_otp_attempts(data.challenge_id)

        raise HTTPException(
            status_code=401,
            detail="Incorrect OTP. Please try again."
        )

    email = challenge["email"]

    # Registration: create an Employee account after OTP verification.
    if data.purpose == "register":

        if data.role != "employee":
            raise HTTPException(
                status_code=403,
                detail="Admin registration is not allowed."
            )

        if not data.name or len(data.name.strip()) < 2:
            raise HTTPException(
                status_code=400,
                detail="Please provide a valid name."
            )

        if get_user_by_email(email):
            raise HTTPException(
                status_code=409,
                detail="This email is already registered."
            )

        user_id = create_employee(
            data.name.strip(),
            email
        )

        if not user_id:
            raise HTTPException(
                status_code=409,
                detail="This email is already registered."
            )

        user = get_user_by_id(user_id)

    # Login: verify existing account and role.
    else:

        user = get_user_by_email(email)

        if not user:
            raise HTTPException(
                status_code=404,
                detail="User account not found."
            )

        require_user_role(user, data.role)

    mark_otp_used(data.challenge_id)

    access_token = create_access_token(user)

    return {
        "success": True,
        "message": (
            "Registration successful."
            if data.purpose == "register"
            else "Login successful."
        ),
        "access_token": access_token,
        "token_type": "bearer",
        "user": get_public_user(user)
    }


# ---------------------------------
# Current User Authentication
# ---------------------------------

def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security)
):

    if not credentials:
        raise HTTPException(
            status_code=401,
            detail="Authentication required."
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            JWT_SECRET_KEY,
            algorithms=[JWT_ALGORITHM]
        )

        user_id = payload.get("sub")
        token_role = payload.get("role")

        if not user_id:
            raise HTTPException(
                status_code=401,
                detail="Invalid authentication token."
            )

    except JWTError:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token."
        )

    user = get_user_by_id(int(user_id))

    if not user:
        raise HTTPException(
            status_code=401,
            detail="User account not found."
        )

    require_user_role(user, token_role)

    return user


def require_admin(current_user=Depends(get_current_user)):

    if current_user["role"] != "admin":
        raise HTTPException(
            status_code=403,
            detail="Admin access required."
        )

    return current_user

def require_main_admin(current_user=Depends(get_current_user)):

    if current_user["role"] != "admin":
        raise HTTPException(
            status_code=403,
            detail="Admin access required."
        )

    if not current_user["is_main_admin"]:
        raise HTTPException(
            status_code=403,
            detail="Only the Main Admin can perform this action."
        )

    return current_user

# ---------------------------------
# Logged-in User Information API
# ---------------------------------

@router.get("/me")
def get_my_account(current_user=Depends(get_current_user)):

    return {
        "success": True,
        "user": get_public_user(current_user)
    }



# ---------------------------------
# Main Admin Management APIs
# ---------------------------------

@router.get("/main-admin/status")
def main_admin_status():

    connection = get_connection()
    cursor = connection.cursor()

    cursor.execute("""
        SELECT id
        FROM users
        WHERE role = 'admin'
        AND is_main_admin = 1
        AND status = 'approved'
        LIMIT 1
    """)

    exists = cursor.fetchone() is not None
    connection.close()

    return {
        "success": True,
        "main_admin_exists": exists
    }


@router.post("/main-admin/first")
def create_first_main_admin(data: FirstMainAdminRequest):

    name = data.name.strip()
    email = normalize_email(data.email)

    if len(name) < 2:
        raise HTTPException(
            status_code=400,
            detail="Please enter a valid name."
        )

    if get_user_by_email(email):
        raise HTTPException(
            status_code=409,
            detail="This email is already registered."
        )

    user_id = create_first_main_admin_account(name, email)

    if not user_id:
        raise HTTPException(
            status_code=409,
            detail="A Main Admin account already exists."
        )

    user = get_user_by_id(user_id)

    return {
        "success": True,
        "message": "First Main Admin created successfully.",
        "admin": get_public_user(user)
    }


@router.get("/admins")
def list_admin_accounts(
    current_user=Depends(require_main_admin)
):

    admins = get_all_admins()

    return {
        "success": True,
        "admins": [
            {
                "id": admin["id"],
                "name": admin["name"],
                "email": admin["email"],
                "status": admin["status"],
                "is_main_admin": bool(admin["is_main_admin"]),
                "created_at": admin["created_at"],
                "created_by_user_id": admin["created_by_user_id"]
            }
            for admin in admins
        ]
    }


@router.post("/admins")
def add_new_admin(
    data: CreateAdminRequest,
    current_user=Depends(require_main_admin)
):

    name = data.name.strip()
    email = normalize_email(data.email)

    if len(name) < 2:
        raise HTTPException(
            status_code=400,
            detail="Please enter a valid name."
        )

    if get_user_by_email(email):
        raise HTTPException(
            status_code=409,
            detail="This email is already registered."
        )

    user_id = create_admin_account(
        name=name,
        email=email,
        created_by_user_id=current_user["id"],
        is_main_admin=data.is_main_admin
    )

    if not user_id:
        raise HTTPException(
            status_code=409,
            detail="Unable to create Admin account."
        )

    new_admin = get_user_by_id(user_id)

    return {
        "success": True,
        "message": (
            "New Main Admin created successfully."
            if data.is_main_admin
            else "New Admin created successfully."
        ),
        "admin": get_public_user(new_admin)
    }


@router.delete("/admins/{user_id}")
def remove_admin(
    user_id: int,
    current_user=Depends(require_main_admin)
):

    if user_id == current_user["id"]:
        raise HTTPException(
            status_code=400,
            detail="You cannot deactivate your own account."
        )

    success = deactivate_admin(user_id)

    if not success:
        raise HTTPException(
            status_code=404,
            detail="Admin not found or cannot be deactivated."
        )

    return {
        "success": True,
        "message": "Admin account deactivated successfully."
    }


# ---------------------------------
# Main Admin Handover APIs
# ---------------------------------

@router.post("/handover/request")
def request_main_admin_handover(
    data: HandoverRequest,
    current_user=Depends(require_main_admin)
):

    if data.admin_id == current_user["id"]:
        raise HTTPException(
            status_code=400,
            detail="You cannot hand over your role to yourself."
        )

    request_id = create_handover_request(
        current_user["id"],
        data.admin_id
    )

    if not request_id:
        raise HTTPException(
            status_code=400,
            detail="Unable to create handover request."
        )

    return {
        "success": True,
        "message": "Handover request sent successfully.",
        "request_id": request_id
    }


@router.get("/handover/requests")
def my_handover_requests(
    current_user=Depends(require_admin)
):

    requests = get_handover_requests(current_user["id"])

    return {
        "success": True,
        "requests": [
            {
                "id": item["id"],
                "from_admin_id": item["from_admin_id"],
                "sender_name": item["sender_name"],
                "sender_email": item["sender_email"],
                "created_at": item["created_at"]
            }
            for item in requests
        ]
    }


@router.post("/handover/{request_id}/respond")
def respond_handover(
    request_id: int,
    data: HandoverResponse,
    current_user=Depends(require_admin)
):

    success = respond_to_handover(
        request_id=request_id,
        recipient_id=current_user["id"],
        accept=data.accept
    )

    if not success:
        raise HTTPException(
            status_code=400,
            detail="Unable to process this handover request."
        )

    return {
        "success": True,
        "message": (
            "Main Admin handover completed successfully."
            if data.accept
            else "Handover request rejected."
        )
    }
