from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class WaitlistCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    email: EmailStr
    company: str | None = Field(default=None, max_length=200)
    source: str | None = Field(default=None, max_length=100)


class WaitlistAccepted(BaseModel):
    # Same body whether or not the address was already on the list, so the
    # endpoint cannot be used to check who has signed up.
    status: Literal["accepted"] = "accepted"
