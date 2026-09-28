from pydantic import BaseModel, ConfigDict


class Input(BaseModel):
    """Base for request bodies: unknown fields are an error, strings are trimmed."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
