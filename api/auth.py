"""Sign-in for the API through Supabase Auth.

Enabled when SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are set (environment or the git-ignored .env file).
Then every /api request except the public ones must carry `Authorization: Bearer <access token>`; the server
asks Supabase who the token belongs to and reads that user's role from public.profiles (row-level security
lets a user read only their own row). The name and role in request bodies are ignored and replaced by these,
so a browser cannot claim a role it does not have.

Without those variables the API runs in demo mode exactly as before (role picked in the UI), which keeps the
system runnable offline. No service-role key is used or needed.
"""
from __future__ import annotations

import hashlib
import os
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import requests

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_PATHS = {"/api/health", "/api/health/ready", "/api/meta", "/api/evaluation"}  # evaluation: aggregate results shown on the landing page
_TTL_S = 15.0   # how long a verified token and its role are reused; role changes take effect within this time


def _load_dotenv(path: Path = ROOT / ".env") -> None:
    """Minimal .env reader: KEY=VALUE lines; never overrides variables already set; values never logged."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()


@dataclass(frozen=True)
class Identity:
    user_id: str
    email: str
    name: str
    role: str


class AuthError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def settings() -> dict:
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "")
    return {"enabled": bool(url and key), "url": url, "publishable_key": key}


def enabled() -> bool:
    return settings()["enabled"]


def environment() -> str:
    """OPENCHAIN_ENV: 'production' for real users, anything else (default 'development') for local demos."""
    return os.environ.get("OPENCHAIN_ENV", "development").strip().lower() or "development"


def production() -> bool:
    return environment() == "production"


def startup_check(sync_enabled: bool) -> None:
    """Fail closed: a production server must never fall back to the demo role picker, and must have the
    secret key so runs, tasks and the audit trail are stored in the database, not only on this machine."""
    if not production():
        return
    missing = []
    if not enabled():
        missing.append("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (sign-in)")
    if not sync_enabled:
        missing.append("SUPABASE_SECRET_KEY (durable runs, tasks and audit trail)")
    if missing:
        raise RuntimeError("OPENCHAIN_ENV=production but these are not set: " + "; ".join(missing)
                           + ". Refusing to start without sign-in.")


def clear_cache() -> None:
    """Forget cached tokens, e.g. right after an admin changes someone's role or deactivates them."""
    with _lock:
        _cache.clear()


_cache: dict[str, tuple[float, Identity]] = {}
_lock = threading.Lock()


def identify(authorization: Optional[str]) -> Identity:
    """Resolve a bearer token to an Identity, or raise AuthError(401/403/503)."""
    s = settings()
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AuthError(401, "Sign in required")
    token = authorization.split(" ", 1)[1].strip()
    digest = hashlib.sha256(token.encode()).hexdigest()
    now = time.monotonic()
    with _lock:
        hit = _cache.get(digest)
        if hit and now - hit[0] < _TTL_S:
            return hit[1]
    headers = {"apikey": s["publishable_key"], "Authorization": f"Bearer {token}"}
    try:
        u = requests.get(f"{s['url']}/auth/v1/user", headers=headers, timeout=8)
    except requests.RequestException:
        raise AuthError(503, "Sign-in service unreachable; try again")
    if u.status_code in (401, 403):
        raise AuthError(401, "Session expired; sign in again")
    if not u.ok:
        raise AuthError(503, "Sign-in service error; try again")
    user = u.json()
    try:
        p = requests.get(f"{s['url']}/rest/v1/profiles", headers=headers, timeout=8,
                         params={"id": f"eq.{user['id']}", "select": "full_name,role,email,active"})
    except requests.RequestException:
        raise AuthError(503, "Profile service unreachable; try again")
    rows = p.json() if p.ok else []
    if not rows:
        raise AuthError(403, "No OpenChAIn profile for this account; ask an administrator")
    row = rows[0]
    if row.get("active") is False:
        raise AuthError(403, "This account has been deactivated; ask an administrator")
    email = row.get("email") or user.get("email") or ""
    ident = Identity(user_id=user["id"], email=email, name=(row.get("full_name") or email.split("@")[0])[:60],
                     role=row["role"])
    with _lock:
        if len(_cache) > 500:
            _cache.clear()
        _cache[digest] = (now, ident)
    return ident
