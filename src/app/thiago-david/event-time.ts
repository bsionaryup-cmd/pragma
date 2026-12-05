/** Event instant: 10 Jan 2027 16:00 America/Santiago (no external deps). */

export const EVENT_TIME_ZONE = "America/Santiago";
export const EVENT_YEAR = 2027;
export const EVENT_MONTH = 1; // January
export const EVENT_DAY = 10;
export const EVENT_HOUR = 16;
export const EVENT_MINUTE = 0;

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = part.value;
  }

  const hour = Number(map.hour === "24" ? "0" : map.hour);
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    hour,
    Number(map.minute),
    Number(map.second),
  );

  return asUtc - date.getTime();
}

/** Local wall time in `timeZone` → UTC epoch ms. */
export function zonedLocalToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offset1 = getTimeZoneOffsetMs(new Date(utcGuess), timeZone);
  const utc1 = Date.UTC(year, month - 1, day, hour, minute, 0) - offset1;
  const offset2 = getTimeZoneOffsetMs(new Date(utc1), timeZone);
  return Date.UTC(year, month - 1, day, hour, minute, 0) - offset2;
}

export const EVENT_UTC_MS = zonedLocalToUtcMs(
  EVENT_YEAR,
  EVENT_MONTH,
  EVENT_DAY,
  EVENT_HOUR,
  EVENT_MINUTE,
  EVENT_TIME_ZONE,
);

export function getSantiagoDateParts(ms: number): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: EVENT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ms));

  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = part.value;
  }

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
  };
}

export type CountdownPhase = "countdown" | "today" | "after";

export function getCountdownPhase(nowMs: number): CountdownPhase {
  if (nowMs < EVENT_UTC_MS) return "countdown";

  const now = getSantiagoDateParts(nowMs);
  if (
    now.year === EVENT_YEAR &&
    now.month === EVENT_MONTH &&
    now.day === EVENT_DAY
  ) {
    return "today";
  }

  return "after";
}

export type Remaining = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
};

export function getRemaining(nowMs: number): Remaining {
  const diff = Math.max(0, EVENT_UTC_MS - nowMs);
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds };
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export type CountdownSnapshot = {
  phase: CountdownPhase;
  remaining: Remaining;
};

export function readCountdownSnapshot(now = Date.now()): CountdownSnapshot {
  return {
    phase: getCountdownPhase(now),
    remaining: getRemaining(now),
  };
}
