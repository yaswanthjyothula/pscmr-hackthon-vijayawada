import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Supabase settings come from the server (/api/meta), so one .env configures both sides. */
export interface AuthSettings { enabled: boolean; url: string; publishable_key: string }

let client: SupabaseClient | null = null;
let token: string | null = null;

export function initSupabase(cfg?: AuthSettings | null): SupabaseClient | null {
  if (!client && cfg?.enabled && cfg.url && cfg.publishable_key) {
    client = createClient(cfg.url, cfg.publishable_key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return client;
}

export const supabase = () => client;

/** Current access token, attached to every API call by lib/api.ts. */
export const accessToken = () => token;
export const setAccessToken = (t: string | null) => { token = t; };

export function initialsOf(name: string): string {
  const parts = name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

/** Plain-language messages for the Supabase errors people actually hit. */
export function authMessage(err: { message?: string } | null | undefined): string {
  const m = err?.message ?? "Something went wrong. Try again.";
  if (/invalid login credentials/i.test(m)) return "Email or password is wrong.";
  if (/email not confirmed/i.test(m)) return "Confirm your email first: open the link we sent you, then sign in.";
  if (/user already registered/i.test(m)) return "An account with this email already exists. Sign in instead.";
  if (/password should be at least/i.test(m)) return "Use a password of at least 8 characters.";
  if (/rate limit/i.test(m)) return "Too many attempts. Wait a minute and try again.";
  return m;
}
