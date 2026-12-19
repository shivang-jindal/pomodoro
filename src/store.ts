import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { atomicWriteJson } from "./atomic.ts";
import { DataError } from "./errors.ts";

export const HISTORY_FILE = "sessions.json";

export type SessionType = "work" | "break" | "long";

export interface SessionRecord {
  id: string;
  type: SessionType;
  task: string;
  /** ISO timestamp. */
  start: string;
  /** ISO timestamp. */
  end: string;
  minutes: number;
  /** True when the phase ran to its end, false when skipped or quit early. */
  completed: boolean;
}

export interface History {
  schemaVersion: 1;
  sessions: SessionRecord[];
}

export function historyPath(home: string): string {
  return path.join(home, HISTORY_FILE);
}

function parseRecord(raw: unknown, index: number, problems: string[]): SessionRecord | null {
  if (typeof raw !== "object" || raw === null) {
    problems.push(`session ${index} is not an object`);
    return null;
  }
  const record = raw as Record<string, unknown>;
  const type = record.type;
  if (type !== "work" && type !== "break" && type !== "long") {
    problems.push(`session ${index} has an unknown type`);
    return null;
  }
  if (typeof record.start !== "string" || Number.isNaN(Date.parse(record.start))) {
    problems.push(`session ${index} has an invalid start time`);
    return null;
  }
  if (typeof record.end !== "string" || Number.isNaN(Date.parse(record.end))) {
    problems.push(`session ${index} has an invalid end time`);
    return null;
  }
  if (typeof record.minutes !== "number" || !Number.isFinite(record.minutes) || record.minutes < 0) {
    problems.push(`session ${index} has invalid minutes`);
    return null;
  }
  return {
    id: typeof record.id === "string" && record.id !== "" ? record.id : `session-${index}`,
    type,
    task: typeof record.task === "string" ? record.task : "",
    start: record.start,
    end: record.end,
    minutes: record.minutes,
    completed: record.completed === true,
  };
}

export function parseHistory(raw: unknown): { sessions: SessionRecord[]; problems: string[] } {
  const problems: string[] = [];
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { sessions: [], problems: ["expected a JSON object"] };
  }
  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.sessions)) {
    return { sessions: [], problems: ['missing the "sessions" array'] };
  }
  const sessions: SessionRecord[] = [];
  record.sessions.forEach((entry, index) => {
    const parsed = parseRecord(entry, index, problems);
    if (parsed) sessions.push(parsed);
  });
  return { sessions, problems };
}

export interface LoadedHistory {
  sessions: SessionRecord[];
  problems: string[];
}

/** Read the history. Throws DataError when the file is not valid JSON. */
export function loadHistory(home: string): LoadedHistory {
  const file = historyPath(home);
  if (!existsSync(file)) return { sessions: [], problems: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new DataError(
      `${file} is not valid JSON (${(error as Error).message}). Fix or move the file, then retry.`,
    );
  }
  return parseHistory(raw);
}

/**
 * Append one session and rewrite the file atomically. A corrupt file is
 * reported and left untouched - history is never silently discarded.
 */
export function appendSession(home: string, record: SessionRecord): void {
  const file = historyPath(home);
  let sessions: SessionRecord[] = [];
  if (existsSync(file)) {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
      throw new DataError(
        `Cannot save to ${file}: it is not valid JSON (${(error as Error).message}). Fix or move the file, then retry.`,
      );
    }
    const parsed = parseHistory(raw);
    if (parsed.problems.length > 0) {
      throw new DataError(
        `Cannot save to ${file}: ${parsed.problems[0]}. Fix or move the file, then retry.`,
      );
    }
    sessions = parsed.sessions;
  }
  sessions.push(record);
  atomicWriteJson(file, { schemaVersion: 1, sessions } satisfies History);
}
