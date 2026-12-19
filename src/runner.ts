import { randomUUID } from "node:crypto";
import type { Clock, Scheduler } from "./clock.ts";
import type { KeySource } from "./input.ts";
import type { SessionRecord } from "./store.ts";
import { PomodoroTimer } from "./timer.ts";
import type { Durations, Phase, TimerEvent, TimerState } from "./timer.ts";
import { round2 } from "./format.ts";

export interface PhaseEndInfo {
  phase: Phase;
  completed: boolean;
  minutes: number;
  next: Phase | null;
}

export interface Renderer {
  /** Live frame text, or null when nothing should be written. */
  frame(state: TimerState): string | null;
  phaseEnd(info: PhaseEndInfo): string | null;
  finish(summary: RunSummary): string | null;
}

export interface RunSummary {
  quit: boolean;
  workDone: number;
  breaksDone: number;
  longsDone: number;
  focusMinutes: number;
  breakMinutes: number;
}

export interface RunDeps {
  durations: Durations;
  task: string;
  clock: Clock;
  scheduler: Scheduler;
  keys: KeySource;
  renderer: Renderer;
  record: (record: SessionRecord) => void;
  write: (text: string) => void;
  notify?: (phase: Phase) => void;
  tickMs?: number;
  newId?: () => string;
}

/**
 * Drive one pomodoro set: ticks the timer, renders frames, handles keys and
 * records finished phases. Everything is injected, so tests run it with a fake
 * clock, fake scheduler and fake keys - no waiting.
 */
export function runPomodoro(deps: RunDeps): Promise<RunSummary> {
  const tickMs = deps.tickMs ?? 250;
  const newId = deps.newId ?? randomUUID;
  return new Promise((resolve) => {
    const timer = new PomodoroTimer(deps.durations, deps.clock);
    const summary: RunSummary = {
      quit: false,
      workDone: 0,
      breaksDone: 0,
      longsDone: 0,
      focusMinutes: 0,
      breakMinutes: 0,
    };
    let phaseStartedAt = deps.clock.now();
    let interval: unknown = null;
    let unsubscribe: (() => void) | null = null;
    let settled = false;

    const emit = (text: string | null): void => {
      if (text) deps.write(text);
    };

    const finish = (quit: boolean): void => {
      if (settled) return;
      settled = true;
      if (interval !== null) deps.scheduler.clearInterval(interval);
      unsubscribe?.();
      summary.quit = quit;
      emit(deps.renderer.finish(summary));
      resolve(summary);
    };

    const record = (phase: Phase, completed: boolean, at: number, elapsedMs: number, totalMs: number): void => {
      if (!completed && elapsedMs < 1000) return;
      const minutes = round2((completed ? totalMs : elapsedMs) / 60_000);
      deps.record({
        id: newId(),
        type: phase,
        task: deps.task,
        start: new Date(phaseStartedAt).toISOString(),
        end: new Date(at).toISOString(),
        minutes,
        completed,
      });
      if (phase === "work") summary.focusMinutes = round2(summary.focusMinutes + minutes);
      else summary.breakMinutes = round2(summary.breakMinutes + minutes);
    };

    const handle = (events: TimerEvent[]): void => {
      for (const event of events) {
        if (event.kind === "complete") {
          finish(false);
          return;
        }
        record(event.phase, event.completed, event.at, event.elapsedMs, event.totalMs);
        if (event.completed) {
          if (event.phase === "work") summary.workDone += 1;
          else if (event.phase === "break") summary.breaksDone += 1;
          else summary.longsDone += 1;
          deps.notify?.(event.phase);
        }
        emit(
          deps.renderer.phaseEnd({
            phase: event.phase,
            completed: event.completed,
            minutes: round2((event.completed ? event.totalMs : event.elapsedMs) / 60_000),
            next: timer.state.finished ? null : timer.state.phase,
          }),
        );
        phaseStartedAt = event.at;
      }
      if (!settled) emit(deps.renderer.frame(timer.state));
    };

    interval = deps.scheduler.setInterval(() => handle(timer.update()), tickMs);
    unsubscribe = deps.keys.subscribe((key) => {
      if (settled) return;
      if (key === " " || key === "p" || key === "P") {
        if (timer.state.paused) timer.resume();
        else timer.pause();
        emit(deps.renderer.frame(timer.state));
      } else if (key === "s" || key === "S") {
        handle(timer.skip());
      } else if (key === "q" || key === "Q" || key === "\u0003") {
        handle(timer.update());
        if (settled) return;
        const state = timer.state;
        record(state.phase, false, deps.clock.now(), state.totalMs - state.remainingMs, state.totalMs);
        finish(true);
      }
    });
    emit(deps.renderer.frame(timer.state));
  });
}
