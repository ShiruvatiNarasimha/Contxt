import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from muse_api.schemas.common import Input

SignInProvider = Literal["google", "microsoft", "email", "sso"]


class AuthConfig(BaseModel):
    """How people sign in on this deployment. The sign-in page renders from this."""

    mode: Literal["dev", "workos"]
    providers: list[SignInProvider]


class DevSignIn(Input):
    email: EmailStr = Field(max_length=254)
    name: str = Field(min_length=1, max_length=80)


class WorkOSAuthorize(Input):
    provider: SignInProvider
    # Must point back at this deployment's web app (MUSE_WEB_URL).
    redirect_uri: str = Field(max_length=500)
    # Generated and remembered by the web app; echoed back on the callback.
    state: str = Field(min_length=16, max_length=200, pattern=r"^[A-Za-z0-9._~-]+$")
    # PKCE (RFC 7636): base64url SHA-256 of a verifier the web app keeps.
    code_challenge: str = Field(min_length=43, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")
    login_hint: EmailStr | None = None
    screen_hint: Literal["sign-in", "sign-up"] | None = None


class AuthorizationURL(BaseModel):
    url: str


class WorkOSCallback(Input):
    code: str = Field(min_length=1, max_length=500)
    code_verifier: str = Field(min_length=43, max_length=128, pattern=r"^[A-Za-z0-9._~-]+$")


class UserOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    avatar_url: str | None


class SessionOut(BaseModel):
    """Returned once, at sign-in. The token is the only copy; store it server-side."""

    token: str
    expires_at: datetime
    user: UserOut


class ProfileUpdate(Input):
    name: str = Field(min_length=1, max_length=80)
