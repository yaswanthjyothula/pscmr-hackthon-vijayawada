"""Tests run in demo mode (no Supabase sign-in or sync) unless a test turns it on itself.
Set before api.auth is imported, so a developer's .env cannot switch the suite to real sign-in."""
import os

os.environ["SUPABASE_URL"] = ""
os.environ["SUPABASE_PUBLISHABLE_KEY"] = ""
os.environ["SUPABASE_SECRET_KEY"] = ""
os.environ["SUPABASE_SERVICE_ROLE_KEY"] = ""
