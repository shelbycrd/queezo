import hmac

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.config import get_settings
from app.auth.service import csrf_token, hash_token
from app.database import get_db
from app.models import AuthSession, User, utcnow


def check_origin(request):
    origin = request.headers.get('origin')
    if origin is not None and origin not in get_settings().trusted_origins:
        raise HTTPException(403, "Request origin is not allowed.")
    if request.headers.get('sec-fetch-site') == 'cross-site':
        raise HTTPException(403, "Cross-site requests are not allowed.")


def presented_credentials(request):
    """Return (token, source) for the one credential a request carries; source is 'cookie' or 'bearer'.

    A request may carry a session cookie (web) or an Authorization: Bearer header (mobile), never both:
    which one is authoritative would otherwise be ambiguous, and the CSRF rules differ between them.
    """
    cookie = request.cookies.get(get_settings().cookie_name, '')
    header = request.headers.get('authorization')
    scheme, _, value = (header or '').partition(' ')
    if header is not None and scheme.lower() == 'bearer':
        if cookie:
            raise HTTPException(400, "Send either a session cookie or a Bearer token, not both.")
        return value.strip(), 'bearer'
    return cookie, 'cookie'


def optional_user(request: Request, db: Session = Depends(get_db)):
    token, source = presented_credentials(request)
    if not 40 <= len(token) <= 128:
        return None
    result = db.execute(select(User, AuthSession).join(AuthSession, AuthSession.user_id == User.id).where(
        AuthSession.token_hash == hash_token(token), AuthSession.expires_at > utcnow(),
        User.suspended_at.is_(None))).first()
    if result is None:
        return None
    if request.method not in {'GET', 'HEAD', 'OPTIONS'}:
        check_origin(request)
        # Browsers attach cookies on their own, so cookie sessions need the CSRF token. They never attach an
        # Authorization header on their own, and this branch is reached only after that header's token validated.
        if source == 'cookie':
            submitted = request.headers.get('x-csrf-token', '')
            if not hmac.compare_digest(submitted.encode(), csrf_token(token).encode()):
                raise HTTPException(403, "Security check failed. Refresh and try again.")
    request.state.auth_session = result[1]
    request.state.auth_token = token
    request.state.auth_source = source
    return result[0]


def require_user(user: User | None = Depends(optional_user)):
    if user is None:
        raise HTTPException(401, "Please log in to continue.")
    return user
