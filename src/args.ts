import { UsageError } from "./errors.ts";
import type { Range } from "./stats.ts";
import { parseInteger, parseMinutes } from "./values.ts";

export type Command =
  | { name: "help" }
  | { name: "version" }
  | { name: "start"; work?: number; break?: number; long?: number; cycles?: number; task?: string }
  | { name: "stats"; range: Range; json: boolean }
  | { name: "log"; json: boolean }
  | { name: "config"; sets: string[] }
  | { name: "completions"; shell: string };

export function parseArgs(argv: string[]): Command {
  const [first, ...rest] = argv;
  if (first === undefined || first === "--help" || first === "-h" || first === "help") {
    return { name: "help" };
  }
  if (first === "--version" || first === "-v" || first === "version") {
    return { name: "version" };
  }
  if (first === "start") return parseStart(rest);
  if (first === "stats") return parseStats(rest);
  if (first === "log") return parseLog(rest);
  if (first === "config") return parseConfig(rest);
  if (first === "completions") return parseCompletions(rest);
  throw new UsageError(`Unknown command "${first}". Run "pomodoro --help" for usage.`);
}

function wantsHelp(args: string[]): boolean {
  return args.includes("--help") || args.includes("-h");
}

/** Read `--flag value` or `--flag=value`. */
function flagValue(args: string[], index: number, name: string): { value: string; next: number } {
  const arg = args[index];
  const equals = arg.indexOf("=");
  if (equals >= 0) return { value: arg.slice(equals + 1), next: index + 1 };
  const value = args[index + 1];
  // A following option is a forgotten value, not a value.
  if (value === undefined || value.startsWith("--")) throw new UsageError(`Missing value for ${name}.`);
  return { value, next: index + 2 };
}

function flagName(arg: string): string {
  const equals = arg.indexOf("=");
  return equals >= 0 ? arg.slice(0, equals) : arg;
}

function parseStart(args: string[]): Command {
  if (wantsHelp(args)) return { name: "help" };
  const command: Extract<Command, { name: "start" }> = { name: "start" };
  for (let index = 0; index < args.length; ) {
    const name = flagName(args[index]);
    if (name === "--work" || name === "--break" || name === "--long" || name === "--cycles") {
      const { value, next } = flagValue(args, index, name);
      if (name === "--work") command.work = parseMinutes(value, "work");
      else if (name === "--break") command.break = parseMinutes(value, "break");
      else if (name === "--long") command.long = parseMinutes(value, "long");
      else command.cycles = parseInteger(value, "cycles");
      index = next;
    } else if (name === "--task") {
      const { value, next } = flagValue(args, index, name);
      command.task = value;
      index = next;
    } else {
      throw new UsageError(
        `Unknown option "${args[index]}" for "start". Options: --work, --break, --long, --cycles, --task.`,
      );
    }
  }
  return command;
}

function parseStats(args: string[]): Command {
  if (wantsHelp(args)) return { name: "help" };
  let range: Range = "today";
  let json = false;
  for (const arg of args) {
    if (arg === "--today") range = "today";
    else if (arg === "--week") range = "week";
    else if (arg === "--all") range = "all";
    else if (arg === "--json") json = true;
    else throw new UsageError(`Unknown option "${arg}" for "stats". Options: --today, --week, --all, --json.`);
  }
  return { name: "stats", range, json };
}

function parseLog(args: string[]): Command {
  if (wantsHelp(args)) return { name: "help" };
  let json = false;
  for (const arg of args) {
    if (arg === "--json") json = true;
    else throw new UsageError(`Unknown option "${arg}" for "log". Options: --json.`);
  }
  return { name: "log", json };
}

function parseConfig(args: string[]): Command {
  if (wantsHelp(args)) return { name: "help" };
  const sets: string[] = [];
  for (let index = 0; index < args.length; ) {
    const arg = args[index];
    if (arg === "--set") {
      const value = args[index + 1];
      if (value === undefined) throw new UsageError('Missing value for --set. Example: --set work=30');
      sets.push(value);
      index += 2;
    } else if (arg.startsWith("--set=")) {
      sets.push(arg.slice("--set=".length));
      index += 1;
    } else {
      throw new UsageError(`Unknown option "${arg}" for "config". Options: --set key=value.`);
    }
  }
  return { name: "config", sets };
}

function parseCompletions(args: string[]): Command {
  if (wantsHelp(args)) return { name: "help" };
  const [shell, extra] = args;
  if (shell === undefined) throw new UsageError('Usage: pomodoro completions <bash|zsh|fish|powershell>');
  if (extra !== undefined) throw new UsageError(`Unexpected argument "${extra}".`);
  return { name: "completions", shell };
}
