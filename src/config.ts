import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { atomicWriteJson } from "./atomic.ts";
import { UsageError } from "./errors.ts";
import { parseBoolean, parseInteger, parseMinutes } from "./values.ts";

export interface Config {
  schemaVersion: 1;
  work: number;
  break: number;
  long: number;
  cycles: number;
  bell: boolean;
  toast: boolean;
}

export const CONFIG_FILE = "config.json";

export const DEFAULT_CONFIG: Config = {
  schemaVersion: 1,
  work: 25,
  break: 5,
  long: 15,
  cycles: 4,
  bell: true,
  toast: true,
};

export type ConfigKey = "work" | "break" | "long" | "cycles" | "bell" | "toast";

export const CONFIG_KEYS: readonly ConfigKey[] = ["work", "break", "long", "cycles", "bell", "toast"];

/** Data directory: POMODORO_HOME when set, ~/.pomodoro otherwise. */
export function pomodoroHome(env: Record<string, string | undefined> = process.env): string {
  const fromEnv = env.POMODORO_HOME?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(homedir(), ".pomodoro");
}

export function configPath(home: string): string {
  return path.join(home, CONFIG_FILE);
}

export interface LoadedConfig {
  config: Config;
  /** Human-readable problem when the file exists but could not be fully used. */
  problem: string | null;
  /** True when the file exists but is unusable - callers must not overwrite it. */
  corrupt: boolean;
}

export function loadConfig(home: string): LoadedConfig {
  const file = configPath(home);
  if (!existsSync(file)) return { config: { ...DEFAULT_CONFIG }, problem: null, corrupt: false };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    return {
      config: { ...DEFAULT_CONFIG },
      problem: `Ignoring ${file}: it is not valid JSON (${(error as Error).message}). Using defaults.`,
      corrupt: true,
    };
  }
  const { config, problems } = parseConfig(raw);
  return {
    config,
    problem: problems.length > 0 ? `Ignoring parts of ${file}: ${problems.join("; ")}.` : null,
    corrupt: problems.length > 0,
  };
}

function readPositiveNumber(record: Record<string, unknown>, key: string, problems: string[]): number | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    problems.push(`"${key}" must be a positive number`);
    return undefined;
  }
  return value;
}

function readBoolean(record: Record<string, unknown>, key: string, problems: string[]): boolean | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") {
    problems.push(`"${key}" must be true or false`);
    return undefined;
  }
  return value;
}

export function parseConfig(raw: unknown): { config: Config; problems: string[] } {
  const problems: string[] = [];
  const config: Config = { ...DEFAULT_CONFIG };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { config, problems: ["expected a JSON object"] };
  }
  const record = raw as Record<string, unknown>;

  const work = readPositiveNumber(record, "work", problems);
  if (work !== undefined) config.work = work;
  const shortBreak = readPositiveNumber(record, "break", problems);
  if (shortBreak !== undefined) config.break = shortBreak;
  const longBreak = readPositiveNumber(record, "long", problems);
  if (longBreak !== undefined) config.long = longBreak;

  const cycles = readPositiveNumber(record, "cycles", problems);
  if (cycles !== undefined) {
    if (Number.isInteger(cycles)) config.cycles = cycles;
    else problems.push('"cycles" must be a whole number');
  }

  const bell = readBoolean(record, "bell", problems);
  if (bell !== undefined) config.bell = bell;
  const toast = readBoolean(record, "toast", problems);
  if (toast !== undefined) config.toast = toast;

  return { config, problems };
}

/** Apply one `key=value` assignment, returning a new config. Throws UsageError. */
export function applySetting(config: Config, text: string): Config {
  const equals = text.indexOf("=");
  if (equals <= 0) throw new UsageError(`Expected key=value, got "${text}". Example: --set work=30`);
  const key = text.slice(0, equals).trim();
  const raw = text.slice(equals + 1).trim();
  if (raw === "") throw new UsageError(`Missing value for "${key}". Example: --set ${key}=...`);
  switch (key) {
    case "work":
      return { ...config, work: parseMinutes(raw, key) };
    case "break":
      return { ...config, break: parseMinutes(raw, key) };
    case "long":
      return { ...config, long: parseMinutes(raw, key) };
    case "cycles":
      return { ...config, cycles: parseInteger(raw, key) };
    case "bell":
      return { ...config, bell: parseBoolean(raw, key) };
    case "toast":
      return { ...config, toast: parseBoolean(raw, key) };
    default:
      throw new UsageError(`Unknown config key "${key}". Keys: ${CONFIG_KEYS.join(", ")}.`);
  }
}

export function formatConfig(config: Config): string {
  return CONFIG_KEYS.map((key) => `${key} = ${config[key]}`).join("\n");
}

export function saveConfig(home: string, config: Config): string {
  const file = configPath(home);
  atomicWriteJson(file, config);
  return file;
}
