/**
 * Proactive client-side token refresher using the non-HttpOnly `kridha_access_exp` cookie.
 * Schedules a single refresh 2 minutes before access JWT expiry and stops cleanly on logout.
 */

import { refreshClient } from "@/lib/api";

let refreshTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Returns true if the non-HttpOnly `kridha_access_exp` signal cookie is present.
 */
function hasSession(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.includes("kridha_access_exp=");
}

/**
 * Parses epoch seconds from `kridha_access_exp`, or returns null if absent/malformed.
 */
function getAccessTokenExpiry(): number | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/kridha_access_exp=([^;]+)/);
  if (!match) return null;
  const parsed = parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Executes a proactive refresh and reschedules, stopping cleanly on failure.
 */
async function doRefresh(): Promise<void> {
  try {
    if (!hasSession()) {
      stopTokenRefresher();
      return;
    }

    await refreshClient.post("/auth/refresh");
    scheduleNextRefresh();
  } catch {
    stopTokenRefresher();
  }
}

/**
 * Computes the next refresh delay (2 minutes before access expiry, clamped >= 5s).
 */
function scheduleNextRefresh(): void {
  if (refreshTimer) clearTimeout(refreshTimer);

  const exp = getAccessTokenExpiry();
  const msUntilRefresh = exp
    ? Math.max(exp * 1000 - Date.now() - 2 * 60_000, 5_000)
    : 13 * 60_000;

  refreshTimer = setTimeout(() => {
    void doRefresh();
  }, msUntilRefresh);
}

/**
 * Starts the proactive refresh timer if a session cookie exists.
 */
export function startTokenRefresher(): void {
  if (typeof window === "undefined") return;
  if (!hasSession()) return;
  scheduleNextRefresh();
}

/**
 * Cancels any pending refresh timer (called on logout or auth failure).
 */
export function stopTokenRefresher(): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
}
