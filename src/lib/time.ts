/**
 * IST (UTC+05:30) date/time utilities for Kridha pickup windows and deadlines.
 *
 * Why explicit offset math instead of `Date#setHours`:
 * - Vercel serverless functions execute in UTC, whereas all Kridha buyers, sellers,
 *   and pickup window strings (`"08:00"`, `"19:00"`) operate strictly in IST (no DST).
 */

export const IST_OFFSET_MS = 5 * 60 * 60_000 + 30 * 60_000; // +05:30 in ms

/**
 * Converts a stored "HH:MM" (or "HH:MM:SS") IST pickup-window time into the exact
 * UTC Date instant on the IST calendar day represented by `onDate`.
 *
 * Invariant: `hhMm` must be valid 24-hour clock time (`00:00`..`23:59`).
 * Example: endTime="20:00", onDate=2025-05-25T00:00:00Z
 *   → 2025-05-25T14:30:00.000Z (20:00 IST expressed in UTC).
 */
export function istTimeToUTCDate(hhMm: string, onDate: Date = new Date()): Date {
  const parts = hhMm.split(":").map(Number);
  const h = parts[0];
  const m = parts[1];
  const s = parts[2] ?? 0;

  if (
    !Number.isInteger(h) ||
    !Number.isInteger(m) ||
    h < 0 ||
    h > 23 ||
    m < 0 ||
    m > 59
  ) {
    throw new Error(`Invalid IST time string: "${hhMm}"`);
  }

  const baseIST = new Date(onDate.getTime() + IST_OFFSET_MS);

  return new Date(
    Date.UTC(
      baseIST.getUTCFullYear(),
      baseIST.getUTCMonth(),
      baseIST.getUTCDate(),
      h,
      m,
      Number.isInteger(s) ? s : 0,
      0,
    ) - IST_OFFSET_MS,
  );
}

/**
 * Returns today's IST midnight (`00:00:00.000+05:30`) expressed as a UTC Date.
 */
export function todayMidnightIST(): Date {
  const nowIST_ms = Date.now() + IST_OFFSET_MS;
  const midNightIST = Math.floor(nowIST_ms / 86_400_000) * 86_400_000;
  return new Date(midNightIST - IST_OFFSET_MS);
}

/**
 * Returns true if `date` falls on today's calendar date in IST regardless of
 * the timezone offset used when the client serialized the ISO string.
 */
export function isTodayInIST(date: Date): boolean {
  const toIST = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS);
  const a = toIST(date);
  const b = toIST(new Date());
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

/**
 * Day-of-week (`Mon=1 ... Sun=7`) for a Date interpreted in IST, matching
 * `PickupWindow.daysActive`.
 */
export function istDayOfWeek(date: Date): number {
  const dow = new Date(date.getTime() + IST_OFFSET_MS).getUTCDay(); // 0 = Sun
  return dow === 0 ? 7 : dow;
}
