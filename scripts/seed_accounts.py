"""Create the VoltEdge demo staff accounts in Supabase, one per OpenChAIn role.

Run it yourself, in your own terminal:

    .venv\\Scripts\\python scripts\\seed_accounts.py            # create missing accounts, sync names and roles
    .venv\\Scripts\\python scripts\\seed_accounts.py --dry-run  # show what would happen, change nothing
    .venv\\Scripts\\python scripts\\seed_accounts.py --reset-passwords   # also give existing demo accounts new passwords

Needs SUPABASE_URL and SUPABASE_SECRET_KEY (the project's secret / service_role key, from the Supabase dashboard,
Project Settings > API Keys) in the environment or the git-ignored .env file. The secret key never leaves this
machine and is never printed.

Passwords are generated here with the `secrets` module, printed once to this terminal and saved to the git-ignored
file demo_accounts.local.csv. Nobody else sees them. Accounts are created already confirmed (the .test domain
cannot receive email). Each account's name and role are then written to public.profiles, so the role the app
enforces matches supabase/seed_accounts.json. Re-running is safe: existing accounts keep their password unless
--reset-passwords is given, and their name and role are re-synced.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import secrets
import string
import sys
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from api import auth  # noqa: E402  (loads .env without overriding real environment variables)

SEED = ROOT / "supabase" / "seed_accounts.json"
OUT = ROOT / "demo_accounts.local.csv"
TIMEOUT = 15


def load_accounts() -> list[dict]:
    return json.loads(SEED.read_text(encoding="utf-8"))["accounts"]


def new_password(length: int = 16) -> str:
    """Random password with at least one lower, upper, digit and symbol; no look-alike characters."""
    lower, upper, digits, symbols = "abcdefghjkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#%*-_+"
    pool = lower + upper + digits + symbols
    while True:
        pw = "".join(secrets.choice(pool) for _ in range(length))
        if (any(c in lower for c in pw) and any(c in upper for c in pw) and any(c in digits for c in pw)
                and any(c in symbols for c in pw)):
            return pw


def _headers(key: str) -> dict:
    h = {"apikey": key, "Content-Type": "application/json"}
    if not key.startswith("sb_secret_"):      # legacy service_role JWT also goes in Authorization
        h["Authorization"] = f"Bearer {key}"
    return h


def _fail(msg: str, r: requests.Response | None = None) -> None:
    detail = ""
    if r is not None:
        try:
            body = r.json()
            detail = f" ({r.status_code}: {body.get('msg') or body.get('message') or body.get('error_description') or body})"
        except ValueError:
            detail = f" ({r.status_code})"
    sys.exit(f"Stopped: {msg}{detail}")


def existing_users(url: str, h: dict) -> dict[str, dict]:
    r = requests.get(f"{url}/auth/v1/admin/users", headers=h, params={"page": 1, "per_page": 1000}, timeout=TIMEOUT)
    if r.status_code in (401, 403):
        _fail("the secret key was refused. Use the secret (service_role) key, not the publishable key", r)
    if not r.ok:
        _fail("could not list users", r)
    return {(u.get("email") or "").lower(): u for u in r.json().get("users", [])}


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dry-run", action="store_true", help="show the plan; contact nothing")
    ap.add_argument("--reset-passwords", action="store_true", help="also set new passwords on existing demo accounts")
    args = ap.parse_args()

    accounts = load_accounts()
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    if args.dry_run:
        print(f"Would create or sync {len(accounts)} accounts in {url or '<SUPABASE_URL not set>'}:")
        for a in accounts:
            print(f"  {a['email']:<34} {a['full_name']:<16} {a['role']}")
        return

    key = os.environ.get("SUPABASE_SECRET_KEY") or os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not url or not key:
        sys.exit("Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env (Supabase dashboard > Project Settings > API Keys).")
    h = _headers(key)
    users = existing_users(url, h)

    rows = []
    for a in accounts:
        email = a["email"].lower()
        meta = {"full_name": a["full_name"]}
        password = None
        if email not in users:
            password = new_password()
            r = requests.post(f"{url}/auth/v1/admin/users", headers=h, timeout=TIMEOUT,
                              json={"email": email, "password": password, "email_confirm": True, "user_metadata": meta})
            if not r.ok:
                _fail(f"could not create {email}", r)
            uid, action = r.json()["id"], "created"
        else:
            uid, action = users[email]["id"], "kept password"
            body: dict = {"user_metadata": meta, "email_confirm": True}
            if args.reset_passwords:
                password = new_password()
                body["password"] = password
                action = "new password"
            r = requests.put(f"{url}/auth/v1/admin/users/{uid}", headers=h, json=body, timeout=TIMEOUT)
            if not r.ok:
                _fail(f"could not update {email}", r)

        # Role and name in the table the app reads (service role bypasses row-level security).
        prof = {"full_name": a["full_name"], "role": a["role"]}
        r = requests.patch(f"{url}/rest/v1/profiles", headers={**h, "Prefer": "return=representation"},
                           params={"id": f"eq.{uid}"}, json=prof, timeout=TIMEOUT)
        if not r.ok:
            _fail(f"could not set the role for {email}", r)
        if not r.json():
            r = requests.post(f"{url}/rest/v1/profiles", headers={**h, "Prefer": "return=representation"},
                              json={"id": uid, "email": email, **prof}, timeout=TIMEOUT)
            if not r.ok:
                _fail(f"could not create the profile for {email}", r)
        rows.append({"email": email, "full_name": a["full_name"], "role": a["role"], "action": action,
                     "password": password or "(unchanged)"})

    with OUT.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=["email", "full_name", "role", "password", "action"])
        w.writeheader()
        w.writerows(rows)

    print(f"\n{'Email':<34} {'Name':<16} {'Role':<26} Password")
    print("-" * 96)
    for r_ in rows:
        print(f"{r_['email']:<34} {r_['full_name']:<16} {r_['role']:<26} {r_['password']}")
    print(f"\nSaved to {OUT.name} (git-ignored). Store the passwords in your password manager, then delete that file.")
    print("Sign in at http://localhost:8000/signin")


if __name__ == "__main__":
    main()
