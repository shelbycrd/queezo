import os
from dataclasses import dataclass
from functools import lru_cache
from urllib.parse import urlsplit


@dataclass(frozen=True)
class AuthSettings:
    environment: str
    cookie_secure: bool
    trusted_origins: tuple[str, ...]
    public_signup: bool = False

    @property
    def cookie_name(self):
        return "__Host-queezo_session" if self.cookie_secure else "queezo_session"


@lru_cache
def get_settings():
    environment = os.getenv("AUTH_ENV", "production").lower()
    if environment not in {"production", "development", "test"}:
        raise ValueError("AUTH_ENV must be production, development, or test.")
    raw = os.getenv("AUTH_COOKIE_SECURE", "true").lower()
    if raw not in {"true", "false"}:
        raise ValueError("AUTH_COOKIE_SECURE must be true or false.")
    secure = raw == "true"
    if environment == "production" and not secure:
        raise ValueError("Production requires AUTH_COOKIE_SECURE=true and HTTPS.")
    origins = tuple(value.strip().rstrip('/') for value in os.getenv("AUTH_TRUSTED_ORIGINS", "").split(',') if value.strip())
    if not origins:
        raise ValueError("Set AUTH_TRUSTED_ORIGINS to the exact browser origin(s), including port.")
    for origin in origins:
        url = urlsplit(origin)
        if url.scheme not in {"http", "https"} or not url.hostname or url.username or url.password or url.path or url.query or url.fragment:
            raise ValueError("AUTH_TRUSTED_ORIGINS requires exact HTTP(S) origins, without paths or wildcards.")
        if '*' in origin or (environment == "production" and url.scheme != "https"):
            raise ValueError("Production origins must use HTTPS; wildcard origins are forbidden.")
        loopback = url.hostname in {"localhost", "127.0.0.1", "::1"} or url.hostname.endswith(".localhost")
        if environment == "development" and not loopback and url.scheme != "https":
            raise ValueError("AUTH_ENV=development accepts loopback origins or HTTPS tunnels only. Use AUTH_ENV=production with HTTPS for any other host.")
    signup = (os.getenv("AUTH_PUBLIC_SIGNUP") or ("false" if environment == "production" else "true")).lower()
    if signup not in {"true", "false"}:
        raise ValueError("AUTH_PUBLIC_SIGNUP must be true or false.")
    return AuthSettings(environment, secure, origins, signup == "true")
