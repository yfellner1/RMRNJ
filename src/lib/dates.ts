// All "what day is it" logic uses the office's timezone (New Jersey).
export const TZ = "America/New_York";

const pad = (n: number) => String(n).padStart(2, "0");

/** Today's date in the office timezone, as YYYY-MM-DD. */
export function today(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
}

/** Current hour (0-23) in the office timezone. */
export function hourNow(now: Date = new Date()): number {
  return parseInt(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(now),
    10,
  );
}

function toUTC(d: string): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}
function fromUTC(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(d: string, n: number): string {
  const x = toUTC(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromUTC(x);
}

export function diffDays(a: string, b: string): number {
  return Math.round((toUTC(a).getTime() - toUTC(b).getTime()) / 86400000);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(d: string): number {
  return toUTC(d).getUTCDay();
}

/** The next Monday–Friday day strictly after `d`. */
export function nextBusinessDay(d: string = today()): string {
  let x = addDays(d, 1);
  while (weekday(x) === 0 || weekday(x) === 6) x = addDays(x, 1);
  return x;
}

export function isValidDate(d: unknown): d is string {
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && fromUTC(toUTC(d)) === d;
}

/** Friendly label: Today, Tomorrow, Yesterday, "Mon, Jan 5". */
export function dueLabel(d: string, t: string = today()): string {
  const n = diffDays(d, t);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  const sameYear = d.slice(0, 4) === t.slice(0, 4);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
  }).format(toUTC(d));
}

export function longDate(d: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(toUTC(d));
}

/** Convert an office-timezone wall-clock time to a real instant. */
export function zonedToUtc(d: string, hour: number, minute = 0): Date {
  const [y, m, day] = d.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, day, hour, minute);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(guess - (shown - guess));
}

/** "Jan 5, 9:00 AM" in the office timezone. */
export function dateTimeLabel(dt: Date | string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(dt));
}

export function timeAgo(dt: Date | string, now: Date = new Date()): string {
  const s = Math.max(0, Math.round((now.getTime() - new Date(dt).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return dateTimeLabel(dt);
}

/** Due date of a monthly task for a given year/month (1-12), clamped to month length. */
export function monthlyDue(year: number, month: number, dayOfMonth: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(Math.min(dayOfMonth, last))}`;
}
