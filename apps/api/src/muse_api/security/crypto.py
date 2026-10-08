"""Envelope encryption for per-workspace secrets (OAuth tokens), security.md §2.

Each secret gets a fresh 256-bit data key (DEK). The secret is sealed with the DEK
(AES-256-GCM); the DEK is sealed with a key-encryption key (KEK) — a local key in
development and self-hosting, AWS KMS in production. The workspace id is bound into
both layers (GCM associated data; the KMS encryption context), so a row copied into
another workspace cannot be decrypted there.

Plaintext exists only in memory, in the worker that needs it.
"""

import asyncio
import base64
import hashlib
import os
import uuid
from dataclasses import dataclass
from typing import Any, Protocol

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from muse_api.config import ConfigurationError, Settings

_NONCE = 12


class DecryptionError(Exception):
    """The secret can't be opened: wrong workspace, wrong key, or tampered bytes."""


@dataclass(frozen=True)
class Envelope:
    ciphertext: bytes
    encrypted_dek: bytes
    key_id: str


class Encryptor(Protocol):
    key_id: str

    async def encrypt(self, plaintext: bytes, *, workspace_id: uuid.UUID) -> Envelope: ...

    async def decrypt(self, envelope: Envelope, *, workspace_id: uuid.UUID) -> bytes: ...


def _aad(workspace_id: uuid.UUID) -> bytes:
    return f"luno:workspace:{workspace_id}".encode()


def _seal(key: bytes, plaintext: bytes, aad: bytes) -> bytes:
    nonce = os.urandom(_NONCE)
    return nonce + AESGCM(key).encrypt(nonce, plaintext, aad)


def _open(key: bytes, sealed: bytes, aad: bytes) -> bytes:
    try:
        return AESGCM(key).decrypt(sealed[:_NONCE], sealed[_NONCE:], aad)
    except (InvalidTag, ValueError) as exc:
        raise DecryptionError("This secret can't be decrypted here.") from exc


class LocalKeyEncryptor:
    """KEK from configuration (`MUSE_ENCRYPTION_KEY`, 32 bytes, base64)."""

    def __init__(self, kek: bytes) -> None:
        if len(kek) != 32:
            raise ConfigurationError("MUSE_ENCRYPTION_KEY must decode to exactly 32 bytes.")
        self._kek = kek
        # Identifies the key without revealing it, so rotation can tell rows apart.
        self.key_id = "local:" + hashlib.sha256(kek).hexdigest()[:16]

    async def encrypt(self, plaintext: bytes, *, workspace_id: uuid.UUID) -> Envelope:
        dek = AESGCM.generate_key(bit_length=256)
        aad = _aad(workspace_id)
        return Envelope(
            ciphertext=_seal(dek, plaintext, aad),
            encrypted_dek=_seal(self._kek, dek, aad),
            key_id=self.key_id,
        )

    async def decrypt(self, envelope: Envelope, *, workspace_id: uuid.UUID) -> bytes:
        if envelope.key_id != self.key_id:
            raise DecryptionError("This secret was sealed with a different key.")
        aad = _aad(workspace_id)
        dek = _open(self._kek, envelope.encrypted_dek, aad)
        return _open(dek, envelope.ciphertext, aad)


class KmsEncryptor:
    """KEK in AWS KMS: GenerateDataKey to seal, Decrypt to open, with the workspace as
    encryption context (so KMS itself refuses cross-workspace use, and CloudTrail
    records which workspace each decryption was for)."""

    def __init__(self, key_id: str, client: Any | None = None) -> None:
        self.key_id = key_id
        if client is None:
            import boto3  # type: ignore[import-untyped]  # AWS only, loaded lazily

            client = boto3.client("kms")
        self._kms = client

    async def encrypt(self, plaintext: bytes, *, workspace_id: uuid.UUID) -> Envelope:
        response = await asyncio.to_thread(
            self._kms.generate_data_key,
            KeyId=self.key_id,
            KeySpec="AES_256",
            EncryptionContext={"workspace_id": str(workspace_id)},
        )
        dek: bytes = response["Plaintext"]
        return Envelope(
            ciphertext=_seal(dek, plaintext, _aad(workspace_id)),
            encrypted_dek=response["CiphertextBlob"],
            key_id=str(response.get("KeyId", self.key_id)),
        )

    async def decrypt(self, envelope: Envelope, *, workspace_id: uuid.UUID) -> bytes:
        try:
            response = await asyncio.to_thread(
                self._kms.decrypt,
                CiphertextBlob=envelope.encrypted_dek,
                EncryptionContext={"workspace_id": str(workspace_id)},
            )
        except Exception as exc:  # botocore raises service-specific classes
            raise DecryptionError("KMS refused to decrypt this secret.") from exc
        return _open(response["Plaintext"], envelope.ciphertext, _aad(workspace_id))


_DEV_KEK = hashlib.sha256(b"luno-development-only-encryption-key").digest()


def create_encryptor(settings: Settings) -> Encryptor:
    if settings.kms_key_id:
        return KmsEncryptor(settings.kms_key_id)
    if settings.encryption_key:
        try:
            kek = base64.b64decode(settings.encryption_key.get_secret_value(), validate=True)
        except ValueError as exc:
            raise ConfigurationError("MUSE_ENCRYPTION_KEY must be base64.") from exc
        return LocalKeyEncryptor(kek)
    if settings.is_production:
        raise ConfigurationError("Set MUSE_KMS_KEY_ID or MUSE_ENCRYPTION_KEY in production.")
    return LocalKeyEncryptor(_DEV_KEK)
