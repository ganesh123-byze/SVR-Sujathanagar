"""Authentication, sessions and CSRF protection.

Session model
-------------
* After login the server sets an **httpOnly** cookie ``svr_session`` holding a signed JWT.
  JavaScript cannot read it, which protects the session from XSS token theft.
* A second, readable cookie ``svr_csrf`` holds a random token. For every state-changing
  request (POST/PUT/PATCH/DELETE) the frontend must echo it in the ``X-CSRF-Token`` header
  (double-submit pattern). A cross-site form cannot read the cookie, so it cannot forge the
  header. Cookies are SameSite=Lax as a second layer.
"""

import hmac
import secrets
import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta

import jwt
from fastapi import Depends, HTTPException, Request, Response, status
from pwdlib import PasswordHash
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import Role, User

SESSION_COOKIE = "svr_session"
CSRF_COOKIE = "svr_csrf"
CSRF_HEADER = "X-CSRF-Token"
CART_COOKIE = "svr_cart"

_hasher = PasswordHash.recommended()  # Argon2id


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return _hasher.verify(password, password_hash)


def _cookie_kwargs() -> dict:
    s = get_settings()
    return {"secure": s.cookie_secure, "samesite": "lax", "path": "/"}


def issue_session(response: Response, user: User) -> None:
    s = get_settings()
    exp = datetime.now(UTC) + timedelta(hours=s.session_hours)
    token = jwt.encode({"sub": str(user.id), "role": user.role, "exp": exp}, s.secret_key, algorithm="HS256")
    response.set_cookie(SESSION_COOKIE, token, httponly=True, max_age=s.session_hours * 3600, **_cookie_kwargs())
    ensure_csrf_cookie(response, rotate=True)


def clear_session(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")


def ensure_csrf_cookie(response: Response, request: Request | None = None, rotate: bool = False) -> str:
    existing = request.cookies.get(CSRF_COOKIE) if request else None
    if existing and not rotate:
        return existing
    token = secrets.token_urlsafe(32)
    response.set_cookie(CSRF_COOKIE, token, httponly=False, **_cookie_kwargs())
    return token


def verify_csrf(request: Request) -> None:
    """Dependency applied to every router that performs state changes."""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    cookie = request.cookies.get(CSRF_COOKIE)
    header = request.headers.get(CSRF_HEADER)
    if not cookie or not header or not hmac.compare_digest(cookie, header):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "CSRF validation failed. Please refresh the page.")


def get_optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    try:
        payload = jwt.decode(token, get_settings().secret_key, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    user = db.get(User, int(payload["sub"]))
    if not user or not user.is_active:
        return None
    return user


def get_current_user(user: User | None = Depends(get_optional_user)) -> User:
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in")
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != Role.admin.value:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Administrator access required")
    return user


class LoginRateLimiter:
    """Simple in-process limiter: max N failed attempts per key in a sliding window.

    Good enough for a single-server deployment. Behind multiple workers, replace with a
    shared store (Redis) — tracked in docs/TODO.md.
    """

    def __init__(self, max_attempts: int = 5, window_seconds: int = 900):
        self.max_attempts = max_attempts
        self.window = window_seconds
        self._failures: dict[str, deque[float]] = defaultdict(deque)

    def _prune(self, key: str) -> deque[float]:
        q = self._failures[key]
        cutoff = time.monotonic() - self.window
        while q and q[0] < cutoff:
            q.popleft()
        return q

    def check(self, key: str) -> None:
        if len(self._prune(key)) >= self.max_attempts:
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed attempts. Please try again in 15 minutes."
            )

    def fail(self, key: str) -> None:
        self._prune(key).append(time.monotonic())

    def reset(self, key: str) -> None:
        self._failures.pop(key, None)


login_limiter = LoginRateLimiter()


# Abuse limiters (in-process, like login_limiter). Every request counts, not only failures.
review_limiter = LoginRateLimiter(max_attempts=10, window_seconds=3600)
forgot_limiter = LoginRateLimiter(max_attempts=5, window_seconds=3600)
newsletter_limiter = LoginRateLimiter(max_attempts=20, window_seconds=3600)


def throttle(limiter: LoginRateLimiter, key: str) -> None:
    """Count this request against `key` and reject it with 429 once the limit is reached."""
    if len(limiter._prune(key)) >= limiter.max_attempts:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many requests. Please try again later.")
    limiter.fail(key)
