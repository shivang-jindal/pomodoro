import { parseArgs } from "./args.ts";
import type { Command } from "./args.ts";
import { systemClock, systemScheduler } from "./clock.ts";
import type { Clock, Scheduler } from "./clock.ts";
import { completionScript } from "./completions.ts";
import { applySetting, configPath, formatConfig, loadConfig, pomodoroHome, saveConfig } from "./config.ts";
import { DataError, UsageError } from "./errors.ts";
import { formatMinutes, minutesLabel, pad2, plural } from "./format.ts";
import { HELP } from "./help.ts";
import { createStdinKeys } from "./input.ts";
import type { KeySource, SignalSource, StdinLike } from "./input.ts";
import { notifyPhase } from "./notify.ts";
import type { SpawnFn } from "./notify.ts";
import { createPlainRenderer, createTtyRenderer } from "./render.ts";
import { runPomodoro } from "./runner.ts";
import { appendSession, loadHistory } from "./store.ts";
import type { SessionRecord } from "./store.ts";
import { localDay, summarize } from "./stats.ts";
import type { Range } from "./stats.ts";
import { VERSION } from "./version.ts";

export interface OutputStream {
  write(text: string): unknown;
  isTTY?: boolean;
  columns?: number;
}

/** Injectable seams for tests: no real waiting, no real terminal. */
export interface CliOverrides {
  clock?: Clock;
  scheduler?: Scheduler;
  keys?: KeySource;
  platform?: NodeJS.Platform;
  spawn?: SpawnFn;
  tickMs?: number;
  width?: number;
}

export interface CliIO {
  env: Record<string, string | undefined>;
  stdout: OutputStream;
  stderr: OutputStream;
  stdin?: StdinLike;
  signals?: SignalSource;
  overrides?: CliOverrides;
}

export async function main(argv: string[], io: CliIO): Promise<number> {
  let command: Command;
  try {
    command = parseArgs(argv);
  } catch (error) {
    return reportError(error, io);
  }
  try {
    if (command.name === "help") {
      io.stdout.write(HELP);
      return 0;
    }
    if (command.name === "version") {
      io.stdout.write(`pomodoro ${VERSION}\n`);
      return 0;
    }
    if (command.name === "start") return await runStart(command, io);
    if (command.name === "stats") return runStats(command.range, command.json, io);
    if (command.name === "log") return runLog(command.json, io);
    if (command.name === "completions") {
      io.stdout.write(completionScript(command.shell));
      return 0;
    }
    return runConfig(command.sets, io);
  } catch (error) {
    return reportError(error, io);
  }
}

function reportError(error: unknown, io: CliIO): number {
  if (error instanceof UsageError) {
    io.stderr.write(`pomodoro: ${error.message}\n`);
    return 2;
  }
  if (error instanceof DataError) {
    io.stderr.write(`pomodoro: ${error.message}\n`);
    return 1;
  }
  throw error;
}

async function runStart(command: Extract<Command, { name: "start" }>, io: CliIO): Promise<number> {
  const home = pomodoroHome(io.env);
  const loaded = loadConfig(home);
  if (loaded.problem) io.stderr.write(`pomodoro: ${loaded.problem}\n`);
  const config = loaded.config;
  const durations = {
    work: command.work ?? config.work,
    break: command.break ?? config.break,
    long: command.long ?? config.long,
    cycles: command.cycles ?? config.cycles,
  };
  const task = command.task?.trim() || "focus";
  const overrides = io.overrides ?? {};
  const clock = overrides.clock ?? systemClock;
  const scheduler = overrides.scheduler ?? systemScheduler;
  const width = overrides.width ?? (io.stdout.columns && io.stdout.columns > 0 ? io.stdout.columns : 80);
  const tty = Boolean(io.stdin?.isTTY && io.stdout.isTTY);
  const write = (text: string): void => {
    io.stdout.write(text);
  };

  let keys = overrides.keys;
  let disposeKeys: () => void = () => {};
  if (!keys) {
    if (!io.stdin) throw new UsageError("No stdin available to read keys from.");
    const created = createStdinKeys(io.stdin, io.signals);
    keys = created.source;
    disposeKeys = created.dispose;
  }

  const renderer = tty ? createTtyRenderer(task, width) : createPlainRenderer();

  let lastRecordProblem: string | null = null;
  const record = (session: SessionRecord): void => {
    try {
      appendSession(home, session);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== lastRecordProblem) {
        lastRecordProblem = message;
        io.stderr.write(`pomodoro: ${message}\n`);
      }
    }
  };

  try {
    if (!tty) {
      write(
        `pomodoro: ${durations.work}m focus, ${durations.break}m break, ${durations.long}m long break, ` +
          `${durations.cycles} cycles, task "${task}"\n`,
      );
    }
    await runPomodoro({
      durations,
      task,
      clock,
      scheduler,
      keys,
      renderer,
      record,
      write,
      tickMs: overrides.tickMs,
      notify: (phase) => {
        notifyPhase(phase, {
          bell: config.bell,
          toast: config.toast,
          platform: overrides.platform ?? process.platform,
          write,
          spawn: overrides.spawn,
          env: io.env,
        });
      },
    });
    return 0;
  } finally {
    disposeKeys();
  }
}

function runStats(range: Range, json: boolean, io: CliIO): number {
  const home = pomodoroHome(io.env);
  const history = loadHistory(home);
  if (history.problems.length > 0) {
    io.stderr.write(`pomodoro: skipping unreadable history entries: ${history.problems.join("; ")}\n`);
  }
  const now = new Date((io.overrides?.clock ?? systemClock).now());
  const summary = summarize(history.sessions, range, now);
  if (json) {
    io.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    return 0;
  }
  const lines: string[] = [rangeTitle(range, now)];
  lines.push(`  Pomodoros    ${summary.pomodoros}`);
  lines.push(`  Focus time   ${formatMinutes(summary.focusMinutes)}`);
  lines.push(`  Break time   ${formatMinutes(summary.breakMinutes)}`);
  if (summary.bestDay) {
    lines.push(`  Best day     ${summary.bestDay.day} (${plural(summary.bestDay.pomodoros, "pomodoro")})`);
  }
  if (summary.byTask.length > 0) {
    lines.push("  By task");
    const taskWidth = Math.max(...summary.byTask.map((entry) => entry.task.length));
    for (const entry of summary.byTask) {
      lines.push(
        `    ${entry.task.padEnd(taskWidth)}  ${plural(entry.pomodoros, "pomodoro")}  ${formatMinutes(entry.focusMinutes)}`,
      );
    }
  }
  if (summary.sessions === 0) {
    lines.push("", 'No sessions in this range. Run "pomodoro start" to record one.');
  }
  io.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

function rangeTitle(range: Range, now: Date): string {
  if (range === "today") return `Today (${localDay(now)})`;
  if (range === "week") {
    const since = new Date(now);
    since.setDate(since.getDate() - 6);
    return `Last 7 days (${localDay(since)} to ${localDay(now)})`;
  }
  return "All time";
}

function runLog(json: boolean, io: CliIO): number {
  const home = pomodoroHome(io.env);
  const history = loadHistory(home);
  if (history.problems.length > 0) {
    io.stderr.write(`pomodoro: skipping unreadable history entries: ${history.problems.join("; ")}\n`);
  }
  const sessions = [...history.sessions].sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
  if (json) {
    io.stdout.write(`${JSON.stringify(sessions, null, 2)}\n`);
    return 0;
  }
  if (sessions.length === 0) {
    io.stdout.write('No sessions recorded yet. Run "pomodoro start".\n');
    return 0;
  }
  const lines = sessions.map((session) => {
    const start = new Date(session.start);
    const end = new Date(session.end);
    const day = localDay(start);
    const span = `${clockText(start)}-${clockText(end)}`;
    const status = session.completed ? "done" : "partial";
    return `${day} ${span}  ${minutesLabel(session.minutes).padStart(5)}  ${session.type.padEnd(5)}  ${status.padEnd(7)}  ${session.task}`;
  });
  io.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

function clockText(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function runConfig(sets: string[], io: CliIO): number {
  const home = pomodoroHome(io.env);
  const file = configPath(home);
  const loaded = loadConfig(home);
  if (sets.length === 0) {
    if (loaded.problem) io.stderr.write(`pomodoro: ${loaded.problem}\n`);
    io.stdout.write(`${formatConfig(loaded.config)}\nconfig: ${file}\n`);
    return 0;
  }
  if (loaded.corrupt) {
    throw new DataError(`Cannot update ${file}: the file is not usable (${loaded.problem}). Fix or delete it, then retry.`);
  }
  let config = loaded.config;
  for (const text of sets) config = applySetting(config, text);
  saveConfig(home, config);
  io.stdout.write(`Saved ${sets.join(", ")} to ${file}\n`);
  return 0;
}
