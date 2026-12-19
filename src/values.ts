import { UsageError } from "./errors.ts";

/** Parse a duration in minutes (decimals allowed, e.g. 0.5 = 30 seconds). */
export function parseMinutes(raw: string, label: string): number {
  const value = Number(raw);
  if (raw.trim() === "" || !Number.isFinite(value) || value <= 0) {
    throw new UsageError(`"${label}" must be a positive number of minutes, got "${raw}".`);
  }
  return value;
}

export function parseInteger(raw: string, label: string): number {
  const value = Number(raw);
  if (raw.trim() === "" || !Number.isInteger(value) || value < 1) {
    throw new UsageError(`"${label}" must be a whole number >= 1, got "${raw}".`);
  }
  return value;
}

export function parseBoolean(raw: string, label: string): boolean {
  const value = raw.trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(value)) return true;
  if (["false", "0", "no", "off"].includes(value)) return false;
  throw new UsageError(`"${label}" must be true or false, got "${raw}".`);
}
