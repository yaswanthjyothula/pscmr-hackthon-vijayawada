"""The demo staff list must stay in sync with the app: frontend people, server roles and the database check."""
import json
import re
from pathlib import Path

from api import server
from scripts import seed_accounts

ROOT = Path(__file__).resolve().parents[1]


def _accounts():
    return json.loads((ROOT / "supabase" / "seed_accounts.json").read_text(encoding="utf-8"))["accounts"]


def test_one_account_per_server_role():
    roles = [a["role"] for a in _accounts()]
    assert sorted(roles) == sorted(server.ROLES), "every role has exactly one demo account"


def test_roles_allowed_by_the_database():
    sql = (ROOT / "supabase" / "migrations" / "20261211100728_profiles_and_roles.sql").read_text(encoding="utf-8")
    check = sql[sql.index("check (role in ("):sql.index("created_at")]
    db_roles = set(re.findall(r"'([^']+)'", check))
    assert db_roles == set(server.ROLES)
    assert {a["role"] for a in _accounts()} <= db_roles


def test_names_match_the_demo_people_in_the_frontend():
    ts = (ROOT / "web" / "src" / "lib" / "store.tsx").read_text(encoding="utf-8")
    people = dict(re.findall(r'"([^"]+)": \["([^"]+)", "[A-Z]{2}"\]', ts))
    assert people, "PEOPLE map not found in store.tsx"
    assert {a["role"]: a["full_name"] for a in _accounts()} == people


def test_emails_unique_and_on_the_reserved_test_domain():
    emails = [a["email"] for a in _accounts()]
    assert len(set(emails)) == len(emails)
    assert all(e.endswith("@voltedge.test") and e == e.lower() for e in emails)


def test_generated_passwords_are_strong_and_different():
    pws = {seed_accounts.new_password() for _ in range(50)}
    assert len(pws) == 50
    for pw in pws:
        assert len(pw) == 16
        assert re.search(r"[a-z]", pw) and re.search(r"[A-Z]", pw) and re.search(r"\d", pw) and re.search(r"[!@#%*\-_+]", pw)
