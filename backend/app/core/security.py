from datetime import datetime, timedelta, timezone
from passlib.context import CryptContext
import jwt
from cryptography.fernet import Fernet
import base64
import hashlib

from app.config import get_settings

settings = get_settings()

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


_fernet_instance: Fernet | None = None


def _get_fernet() -> Fernet:
    """Get cached Fernet instance for symmetric encryption."""
    global _fernet_instance
    if _fernet_instance is None:
        key = hashlib.sha256(settings.secret_key.encode()).digest()
        key_b64 = base64.urlsafe_b64encode(key)
        _fernet_instance = Fernet(key_b64)
    return _fernet_instance


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    """Create a JWT access token.

    Args:
        data: Payload data. Should include 'sub' (user ID).
        expires_delta: Optional custom expiration time.

    Returns:
        Encoded JWT token string.

    Note:
        Token includes 'iat' (issued at) timestamp which is checked against
        user.password_changed_at during validation to invalidate tokens
        issued before a password change.
    """
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(
            minutes=settings.access_token_expire_minutes
        )
    to_encode.update({
        "exp": expire,
        "iat": now,  # Issued at - used for token revocation on password change
    })
    encoded_jwt = jwt.encode(to_encode, settings.secret_key, algorithm=settings.algorithm)
    return encoded_jwt


def decode_access_token(token: str) -> dict | None:
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
        return payload
    except jwt.PyJWTError:
        return None


def encrypt_credential(value: str) -> str:
    """Encrypt sensitive data like passwords."""
    f = _get_fernet()
    return f.encrypt(value.encode()).decode()


def decrypt_credential(encrypted_value: str) -> str:
    """Decrypt sensitive data."""
    f = _get_fernet()
    return f.decrypt(encrypted_value.encode()).decode()
