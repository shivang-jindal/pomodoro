export function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Round to two decimals - used for partial minutes. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * mm:ss below an hour, h:mm:ss above it. Rounds partial seconds up so a fresh
 * 25 minute phase reads 25:00 rather than 24:59.
 */
export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}:${pad2(minutes)}:${pad2(seconds)}`;
  return `${minutes}:${pad2(seconds)}`;
}

/** A fixed-width ASCII bar. The fraction is clamped to 0..1. */
export function progressBar(fraction: number, width: number): string {
  const cells = Math.max(1, Math.floor(width));
  const safe = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  const filled = Math.round(safe * cells);
  return "#".repeat(filled) + "-".repeat(cells - filled);
}

/** Human duration from minutes: 125 -> "2h 05m". */
export function formatMinutes(minutes: number): string {
  const clamped = Math.max(0, minutes);
  const total = Math.round(clamped);
  if (total === 0) return clamped > 0 ? "<1m" : "0m";
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest}m`;
  return `${hours}h ${pad2(rest)}m`;
}

/** 1 -> "1 pomodoro", 2 -> "2 pomodoros". */
export function plural(count: number, singular: string): string {
  return `${count} ${singular}${count === 1 ? "" : "s"}`;
}

/** Compact minutes label for tables: 25 -> "25m", 12.34 -> "12.3m". */
export function minutesLabel(minutes: number): string {
  const rounded = Math.round(minutes * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}m`;
}
