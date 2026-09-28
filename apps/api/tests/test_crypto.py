import base64
import json
import os
import uuid
from typing import Any

import pytest
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from muse_api.config import ConfigurationError, Settings
from muse_api.security.crypto import (
    DecryptionError,
    Envelope,
    KmsEncryptor,
    LocalKeyEncryptor,
    create_encryptor,
)

KEK = bytes(range(32))
TOKEN = b'{"access_token": "xoxb-1234-secret"}'


async def test_round_trip() -> None:
    enc = LocalKeyEncryptor(KEK)
    workspace = uuid.uuid4()
    envelope = await enc.encrypt(TOKEN, workspace_id=workspace)
    assert await enc.decrypt(envelope, workspace_id=workspace) == TOKEN


async def test_ciphertext_never_contains_the_plaintext() -> None:
    enc = LocalKeyEncryptor(KEK)
    envelope = await enc.encrypt(TOKEN, workspace_id=uuid.uuid4())
    for part in (envelope.ciphertext, envelope.encrypted_dek):
        assert b"xoxb" not in part
        assert TOKEN not in part


async def test_each_secret_gets_its_own_data_key() -> None:
    enc = LocalKeyEncryptor(KEK)
    workspace = uuid.uuid4()
    a = await enc.encrypt(TOKEN, workspace_id=workspace)
    b = await enc.encrypt(TOKEN, workspace_id=workspace)
    assert a.encrypted_dek != b.encrypted_dek
    assert a.ciphertext != b.ciphertext


async def test_another_workspace_cannot_decrypt() -> None:
    enc = LocalKeyEncryptor(KEK)
    envelope = await enc.encrypt(TOKEN, workspace_id=uuid.uuid4())
    with pytest.raises(DecryptionError):
        await enc.decrypt(envelope, workspace_id=uuid.uuid4())


async def test_tampering_is_detected() -> None:
    enc = LocalKeyEncryptor(KEK)
    workspace = uuid.uuid4()
    envelope = await enc.encrypt(TOKEN, workspace_id=workspace)
    flipped = bytearray(envelope.ciphertext)
    flipped[-1] ^= 1
    with pytest.raises(DecryptionError):
        await enc.decrypt(
            Envelope(bytes(flipped), envelope.encrypted_dek, envelope.key_id),
            workspace_id=workspace,
        )


async def test_a_different_key_cannot_decrypt() -> None:
    workspace = uuid.uuid4()
    envelope = await LocalKeyEncryptor(KEK).encrypt(TOKEN, workspace_id=workspace)
    with pytest.raises(DecryptionError):
        await LocalKeyEncryptor(bytes(32)).decrypt(envelope, workspace_id=workspace)


class FakeKms:
    """What KMS does, minus AWS: a random data key sealed under a master key, with the
    encryption context as associated data (so a different context fails)."""

    def __init__(self) -> None:
        self._master = AESGCM(bytes([7]) * 32)
        self.contexts: list[dict[str, str]] = []

    @staticmethod
    def _aad(context: dict[str, str]) -> bytes:
        return json.dumps(context, sort_keys=True).encode()

    def generate_data_key(self, **kw: Any) -> dict[str, Any]:
        context: dict[str, str] = kw["EncryptionContext"]
        self.contexts.append(context)
        dek, nonce = os.urandom(32), os.urandom(12)
        blob = nonce + self._master.encrypt(nonce, dek, self._aad(context))
        return {"Plaintext": dek, "CiphertextBlob": blob, "KeyId": kw["KeyId"]}

    def decrypt(self, **kw: Any) -> dict[str, Any]:
        blob: bytes = kw["CiphertextBlob"]
        dek = self._master.decrypt(blob[:12], blob[12:], self._aad(kw["EncryptionContext"]))
        return {"Plaintext": dek}


async def test_kms_binds_the_workspace_as_encryption_context() -> None:
    kms = FakeKms()
    enc = KmsEncryptor("arn:aws:kms:us-east-1:111:key/abc", client=kms)
    workspace = uuid.uuid4()
    envelope = await enc.encrypt(TOKEN, workspace_id=workspace)
    assert kms.contexts == [{"workspace_id": str(workspace)}]
    assert await enc.decrypt(envelope, workspace_id=workspace) == TOKEN
    with pytest.raises(DecryptionError):
        await enc.decrypt(envelope, workspace_id=uuid.uuid4())


def test_configuration() -> None:
    key = base64.b64encode(KEK).decode()
    assert create_encryptor(Settings(encryption_key=key)).key_id.startswith("local:")
    with pytest.raises(ConfigurationError, match="32 bytes"):
        create_encryptor(Settings(encryption_key=base64.b64encode(b"short").decode()))
    with pytest.raises(ConfigurationError, match="encrypted at rest"):
        Settings(env="production", auth_mode="workos", workos_client_id="c", workos_api_key="k")
