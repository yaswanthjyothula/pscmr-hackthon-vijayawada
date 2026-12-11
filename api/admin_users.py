"""User administration through the server: invite, change role, deactivate and reactivate.

Uses the Supabase Auth admin API and the profiles table with SUPABASE_SECRET_KEY, which never leaves the
server. The server checks the caller is an active SAP admin or Super admin; the database trigger
private.guard_profile_change additionally keeps at least one active Super admin. Every change is audited
by the caller (api/server.py).

Invites: Supabase emails the person a link; opening it lets them set their own password on
/reset-password. Nobody else ever sees or sets their password.
"""
from __future__ import annotations

from typing import Optional

import requests

from api import supabase_sync

TIMEOUT = 10
BAN_FOREVER = "876000h"   # 100 years: Supabase's way to block sign-in without deleting the account


class AdminError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _cfg() -> dict:
    s = supabase_sync.settings()
    if not s["enabled"]:
        raise AdminError(503, "User administration needs SUPABASE_SECRET_KEY on the server")
    return s


def _h(key: str, prefer: Optional[str] = None) -> dict:
    h = {"apikey": key, "Content-Type": "application/json"}
    if not key.startswith("sb_secret_"):
        h["Authorization"] = f"Bearer {key}"
    if prefer:
        h["Prefer"] = prefer
    return h


def _message(r: requests.Response, fallback: str) -> str:
    try:
        body = r.json()
        return str(body.get("msg") or body.get("message") or body.get("error_description") or fallback)
    except ValueError:
        return fallback


def list_users() -> list[dict]:
    s = _cfg()
    try:
        p = requests.get(f"{s['url']}/rest/v1/profiles", headers=_h(s["secret_key"]), timeout=TIMEOUT,
                         params={"select": "id,email,full_name,role,active,created_at", "order": "created_at.asc"})
        u = requests.get(f"{s['url']}/auth/v1/admin/users", headers=_h(s["secret_key"]), timeout=TIMEOUT,
                         params={"per_page": "1000"})
    except requests.RequestException:
        raise AdminError(503, "Supabase is unreachable; try again")
    if not p.ok:
        raise AdminError(502, _message(p, "Could not read profiles"))
    seen = {}
    if u.ok:
        for x in u.json().get("users", []):
            seen[x["id"]] = {"last_sign_in_at": x.get("last_sign_in_at"), "invited": bool(x.get("invited_at"))
                             and not x.get("last_sign_in_at"), "confirmed": bool(x.get("email_confirmed_at"))}
    return [{**row, **seen.get(row["id"], {})} for row in p.json()]


def _patch_profile(s: dict, user_id: str, fields: dict) -> dict:
    try:
        r = requests.patch(f"{s['url']}/rest/v1/profiles", headers=_h(s["secret_key"], "return=representation"),
                           params={"id": f"eq.{user_id}"}, json=fields, timeout=TIMEOUT)
    except requests.RequestException:
        raise AdminError(503, "Supabase is unreachable; try again")
    if not r.ok:
        # trigger messages (last Super admin) come back as the error message
        raise AdminError(409 if r.status_code in (400, 409) else 502, _message(r, "Could not update the profile"))
    rows = r.json()
    if not rows:
        raise AdminError(404, "No such user")
    return rows[0]


def invite(email: str, full_name: str, role: str, redirect_to: str) -> dict:
    s = _cfg()
    try:
        r = requests.post(f"{s['url']}/auth/v1/invite", headers=_h(s["secret_key"]), timeout=TIMEOUT,
                          params={"redirect_to": redirect_to},
                          json={"email": email, "data": {"full_name": full_name}})
    except requests.RequestException:
        raise AdminError(503, "Supabase is unreachable; try again")
    if not r.ok:
        msg = _message(r, "Could not send the invitation")
        if "already" in msg.lower():
            raise AdminError(409, "Someone with this email already has an account")
        raise AdminError(r.status_code if r.status_code in (400, 422, 429) else 502, msg)
    user_id = r.json()["id"]
    # the sign-up trigger created the profile as Viewer; give it the chosen role and name
    return _patch_profile(s, user_id, {"role": role, "full_name": full_name})


def set_role(user_id: str, role: str) -> dict:
    return _patch_profile(_cfg(), user_id, {"role": role})


def set_active(user_id: str, active: bool) -> dict:
    s = _cfg()
    row = _patch_profile(s, user_id, {"active": active})   # trigger refuses the last Super admin
    try:
        r = requests.put(f"{s['url']}/auth/v1/admin/users/{user_id}", headers=_h(s["secret_key"]), timeout=TIMEOUT,
                         json={"ban_duration": "none" if active else BAN_FOREVER})
    except requests.RequestException:
        r = None
    if r is None or not r.ok:
        # the profile flag already blocks the API; report that sign-in itself is not yet blocked
        row["warning"] = "Access to OpenChAIn is blocked, but Supabase did not confirm the sign-in block"
    return row
