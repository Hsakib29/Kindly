// Supabase email-code sign-in and access (revocation) check.
// Stores ONLY: session tokens + email, and a cached revoked flag.
// Gemini keys and user text are never sent to Supabase.

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../shared/config';
import type { ApiError } from '../shared/messages';

const SESSION_KEY = 'kindlySession';
const ACCESS_KEY = 'kindlyAccess';
const ACCESS_TTL_MS = 60 * 60 * 1000; // re-check at most once per hour
const ACCESS_STALE_MS = 24 * 60 * 60 * 1000; // cache usable for gating up to 24h
const REFRESH_SKEW_MS = 60 * 1000;

export interface KindlySession {
  access_token: string;
  refresh_token: string;
  /** Epoch ms when the access token expires. */
  expires_at: number;
  email: string;
  user_id: string;
}

interface AccessCache {
  revoked: boolean;
  checkedAt: number;
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json', ...extra };
}

export async function requestCode(email: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/otp`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ email, create_user: true }),
  });
  if (res.ok) return { ok: true };
  let msg = `Request failed (${res.status})`;
  try {
    const j = (await res.json()) as { msg?: string; message?: string; error_description?: string };
    msg = j.msg ?? j.message ?? j.error_description ?? msg;
  } catch { /* keep status message */ }
  return { ok: false, error: msg };
}

export async function verifyCode(
  email: string,
  token: string,
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/verify`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ type: 'email', email, token }),
  });
  if (!res.ok) {
    let msg = `Verification failed (${res.status})`;
    try {
      const j = (await res.json()) as { msg?: string; message?: string };
      msg = j.msg ?? j.message ?? msg;
    } catch { /* keep status message */ }
    return { ok: false, error: msg };
  }
  const j = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    expires_at?: number;
    user?: { id?: string; email?: string };
  };
  if (!j.access_token || !j.refresh_token) return { ok: false, error: 'Bad response from server.' };
  const session: KindlySession = {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: j.expires_at ?? Date.now() + (j.expires_in ?? 3600) * 1000,
    email: j.user?.email ?? email,
    user_id: j.user?.id ?? '',
  };
  await chrome.storage.local.set({ [SESSION_KEY]: session });
  return { ok: true };
}

export async function getSession(): Promise<KindlySession | null> {
  const s = (await chrome.storage.local.get(SESSION_KEY)) as { [SESSION_KEY]?: KindlySession };
  return s[SESSION_KEY] ?? null;
}

export async function signOut(): Promise<void> {
  await chrome.storage.local.remove([SESSION_KEY, ACCESS_KEY]);
}

async function storeTokens(j: {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  user?: { id?: string; email?: string };
}): Promise<boolean> {
  if (!j.access_token) return false;
  const prev = await getSession();
  const session: KindlySession = {
    access_token: j.access_token,
    refresh_token: j.refresh_token ?? prev?.refresh_token ?? '',
    expires_at: j.expires_at ?? Date.now() + (j.expires_in ?? 3600) * 1000,
    email: j.user?.email ?? prev?.email ?? '',
    user_id: j.user?.id ?? prev?.user_id ?? '',
  };
  await chrome.storage.local.set({ [SESSION_KEY]: session });
  return true;
}

/** Refresh the access token when it expires within 60s; sign out on failure. */
export async function refreshIfNeeded(): Promise<void> {
  const s = await getSession();
  if (!s || s.expires_at - Date.now() > REFRESH_SKEW_MS) return;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ refresh_token: s.refresh_token }),
    });
    if (!res.ok) {
      await signOut();
      return;
    }
    await storeTokens((await res.json()) as Parameters<typeof storeTokens>[0]);
  } catch {
    await signOut();
  }
}

/** Read the kindly_access row for the current user. Null = check failed. */
async function fetchRevoked(session: KindlySession): Promise<boolean | null> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/kindly_access?select=revoked&user_id=eq.${session.user_id}`,
      { headers: authHeaders({ Authorization: `Bearer ${session.access_token}` }) },
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as { revoked?: boolean }[];
    return rows[0]?.revoked === true;
  } catch {
    return null;
  }
}

/**
 * Ensure a fresh-enough access verdict. Re-checks at most once per hour;
 * on failure falls back to the cache while it is under 24h old.
 */
export async function ensureAccess(): Promise<AccessCache | null> {
  const session = await getSession();
  if (!session) return null;
  await refreshIfNeeded();
  const current = await getSession();
  if (!current) return null;

  const stored = (await chrome.storage.local.get(ACCESS_KEY)) as {
    [ACCESS_KEY]?: AccessCache;
  };
  const cache = stored[ACCESS_KEY];
  const fresh = cache && Date.now() - cache.checkedAt < ACCESS_TTL_MS;
  if (fresh) return cache;

  const revoked = await fetchRevoked(current);
  if (revoked !== null) {
    const next: AccessCache = { revoked, checkedAt: Date.now() };
    await chrome.storage.local.set({ [ACCESS_KEY]: next });
    return next;
  }
  if (cache && Date.now() - cache.checkedAt < ACCESS_STALE_MS) return cache;
  return null;
}

/** Service-worker startup re-check (fire and forget). */
export function recheckAccessOnStart(): void {
  void ensureAccess();
}

/**
 * Gate for REWRITE/WRITE. Returns an ApiError when the request must be
 * blocked, or null when allowed.
 */
export async function accessGateError(): Promise<ApiError | null> {
  const session = await getSession();
  if (!session) {
    return { code: 'NOT_SIGNED_IN', message: 'Sign in to Kindly to continue.' };
  }
  const access = await ensureAccess();
  if (!access) {
    return {
      code: 'CANNOT_VERIFY_ACCESS',
      message: "Kindly couldn't check your access. Try again when you're online.",
    };
  }
  if (access.revoked) {
    return { code: 'ACCESS_REVOKED', message: 'Your access to Kindly has been turned off.' };
  }
  return null;
}
