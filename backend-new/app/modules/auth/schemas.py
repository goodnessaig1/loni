from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Optional, List
from enum import Enum

class _EmailNormalized(BaseModel):
    """Emails are matched case-insensitively: "Ada@X.com" and "ada@x.com" are the same account.
    (EmailStr only lowercases the domain, so the apps' sign-up and sign-in could disagree on the local part.)"""

    @field_validator("email", mode="after", check_fields=False)
    @classmethod
    def _lower_email(cls, v):
        return v.strip().lower() if isinstance(v, str) else v


class StatusEnum(str, Enum):
    pregnant = "pregnant"
    newMom = "newMom"
    ttc = "ttc"
    general = "general"

class GenderEnum(str, Enum):
    Male = "Male"
    Female = "Female"
    Others = "Others"

class UserTypeEnum(str, Enum):
    nurse = "nurse"
    driver = "driver"
    user = "user"
    rider = "rider"
    admin = "admin"

class OtpTypeEnum(str, Enum):
    email_verification = "email_verification"
    phone_verification = "phone_verification"
    reset_password = "reset_password"

class RegisterRequest(_EmailNormalized):
    name: str = Field(..., min_length=1)
    email: EmailStr
    password: str = Field(..., min_length=8)
    phone: Optional[str] = None
    status: Optional[StatusEnum] = None
    trimester: Optional[str] = None
    pregnancyWeek: Optional[str] = None
    babyAge: Optional[str] = None
    referredBy: Optional[str] = None
    gender: Optional[GenderEnum] = None
    userType: Optional[UserTypeEnum] = None

class LoginRequest(_EmailNormalized):
    email: EmailStr
    password: str = Field(..., min_length=1)

class VerifyOtpRequest(_EmailNormalized):
    email: EmailStr
    otp: str = Field(..., min_length=4, max_length=6)
    type: OtpTypeEnum

class ResendOtpRequest(_EmailNormalized):
    email: EmailStr
    type: OtpTypeEnum

class ForgotPasswordRequest(_EmailNormalized):
    email: EmailStr

class ResetPasswordRequest(_EmailNormalized):
    email: EmailStr
    otp: str = Field(..., min_length=4, max_length=6)
    newPassword: str = Field(..., min_length=8)

class AddPhoneRequest(BaseModel):
    phone: str = Field(..., min_length=10)

class VerifyPhoneRequest(BaseModel):
    otp: str = Field(..., min_length=4, max_length=6)

class EmergencyContactItem(_EmailNormalized):
    name: str = Field(..., min_length=1)
    phone: str = Field(..., min_length=1)
    email: EmailStr
    relationship: str = Field(..., min_length=1)
    message: Optional[str] = None

class EmergencyContactsRequest(BaseModel):
    contacts: List[EmergencyContactItem]

class InvitePartnerRequest(_EmailNormalized):
    # Optional: the invite sheet asks only for an email; the partner gives their own name at sign-up.
    fullname: Optional[str] = Field(default=None, max_length=255)
    email: EmailStr
    message: str = Field(default="", max_length=1000)

class UpdateProfileRequest(BaseModel):
    name: Optional[str] = None
    status: Optional[StatusEnum] = None
    trimester: Optional[str] = None
    pregnancyWeek: Optional[str] = None
    babyAge: Optional[str] = None
    gender: Optional[GenderEnum] = None
    userType: Optional[UserTypeEnum] = None

class SetupPartnerRequest(_EmailNormalized):
    email: EmailStr
    password: str = Field(..., min_length=8)
    # Optional: the partner sign-up in the mother app (Figma) doesn't ask for a phone number.
    phone: Optional[str] = Field(default=None, min_length=10)
    name: Optional[str] = Field(default=None, max_length=255)

class VerifyPartnerSetupRequest(_EmailNormalized):
    email: EmailStr
    otp: str = Field(..., min_length=4, max_length=6)

class TokenResponse(BaseModel):
    success: bool = True
    data: dict

class StandardResponse(BaseModel):
    success: bool = True
    message: Optional[str] = None
    data: Optional[dict] = None
