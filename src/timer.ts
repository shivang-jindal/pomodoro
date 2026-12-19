import type { Clock } from "./clock.ts";

export type Phase = "work" | "break" | "long";

/** Durations in minutes; cycles is a whole number. */
export interface Durations {
  work: number;
  break: number;
  long: number;
  cycles: number;
}

export interface PhaseEndEvent {
  kind: "phase-end";
  phase: Phase;
  /** True when the phase ran to its full length. */
  completed: boolean;
  at: number;
  elapsedMs: number;
  totalMs: number;
}

export interface CompleteEvent {
  kind: "complete";
  at: number;
}

export type TimerEvent = PhaseEndEvent | CompleteEvent;

export interface TimerState {
  phase: Phase;
  remainingMs: number;
  totalMs: number;
  paused: boolean;
  finished: boolean;
  /** Work phases that ended (completed or skipped) - drives the cycle position. */
  workDone: number;
  breaksDone: number;
  longsDone: number;
  cycles: number;
}

interface Normalized {
  workMs: number;
  breakMs: number;
  longMs: number;
  cycles: number;
}

const minutesToMs = (minutes: number, label: string): number => {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) {
    throw new RangeError(`${label} must be a positive number of minutes`);
  }
  return Math.round(minutes * 60_000);
};

/**
 * A pure pomodoro state machine. It never waits on its own: callers feed it
 * `update(now)` from a scheduler (or directly, in tests) and react to events.
 * One instance runs exactly one set: `cycles` work phases, their breaks, and
 * the long break, then a `complete` event.
 */
export class PomodoroTimer {
  readonly #durations: Normalized;
  readonly #clock: Clock;
  #phase: Phase = "work";
  #totalMs: number;
  #remainingMs: number;
  #endsAt: number | null;
  #paused = false;
  #finished = false;
  #workDone = 0;
  #breaksDone = 0;
  #longsDone = 0;

  constructor(durations: Durations, clock: Clock) {
    if (!Number.isInteger(durations.cycles) || durations.cycles < 1) {
      throw new RangeError("cycles must be a whole number >= 1");
    }
    this.#durations = {
      workMs: minutesToMs(durations.work, "work"),
      breakMs: minutesToMs(durations.break, "break"),
      longMs: minutesToMs(durations.long, "long"),
      cycles: durations.cycles,
    };
    this.#clock = clock;
    this.#totalMs = this.#phaseDuration();
    this.#remainingMs = this.#totalMs;
    this.#endsAt = this.#clock.now() + this.#remainingMs;
  }

  get state(): TimerState {
    return {
      phase: this.#phase,
      remainingMs: this.#remainingMs,
      totalMs: this.#totalMs,
      paused: this.#paused,
      finished: this.#finished,
      workDone: this.#workDone,
      breaksDone: this.#breaksDone,
      longsDone: this.#longsDone,
      cycles: this.#durations.cycles,
    };
  }

  /** Advance the clock to `now`, returning every phase boundary crossed. */
  update(now: number = this.#clock.now()): TimerEvent[] {
    const events: TimerEvent[] = [];
    if (this.#paused || this.#finished) return events;
    if (this.#endsAt === null) this.#endsAt = now + this.#remainingMs;
    while (!this.#finished) {
      if (now < this.#endsAt) {
        this.#remainingMs = this.#endsAt - now;
        break;
      }
      const endedAt = this.#endsAt;
      events.push({
        kind: "phase-end",
        phase: this.#phase,
        completed: true,
        at: endedAt,
        elapsedMs: this.#totalMs,
        totalMs: this.#totalMs,
      });
      const overshoot = now - endedAt;
      this.#advance();
      if (this.#finished) {
        events.push({ kind: "complete", at: endedAt });
        break;
      }
      // The next phase was already running for `overshoot` ms.
      this.#remainingMs = this.#totalMs - overshoot;
      this.#endsAt = now + this.#remainingMs;
    }
    return events;
  }

  pause(now: number = this.#clock.now()): void {
    if (this.#paused || this.#finished) return;
    if (this.#endsAt !== null) this.#remainingMs = Math.max(0, this.#endsAt - now);
    this.#endsAt = null;
    this.#paused = true;
  }

  resume(now: number = this.#clock.now()): void {
    if (!this.#paused) return;
    this.#paused = false;
    this.#endsAt = now + this.#remainingMs;
  }

  /** End the current phase early. The next phase starts immediately. */
  skip(now: number = this.#clock.now()): TimerEvent[] {
    if (this.#finished) return [];
    let remaining = this.#remainingMs;
    if (!this.#paused && this.#endsAt !== null) remaining = Math.max(0, this.#endsAt - now);
    const events: TimerEvent[] = [
      {
        kind: "phase-end",
        phase: this.#phase,
        completed: false,
        at: now,
        elapsedMs: this.#totalMs - remaining,
        totalMs: this.#totalMs,
      },
    ];
    this.#paused = false;
    this.#advance();
    if (this.#finished) events.push({ kind: "complete", at: now });
    return events;
  }

  #phaseDuration(): number {
    if (this.#phase === "work") return this.#durations.workMs;
    if (this.#phase === "break") return this.#durations.breakMs;
    return this.#durations.longMs;
  }

  #advance(): void {
    const ended = this.#phase;
    if (ended === "work") {
      this.#workDone += 1;
      this.#phase = this.#workDone % this.#durations.cycles === 0 ? "long" : "break";
    } else if (ended === "break") {
      this.#breaksDone += 1;
      this.#phase = "work";
    } else {
      this.#longsDone += 1;
      this.#finished = true;
    }
    this.#totalMs = this.#finished ? 0 : this.#phaseDuration();
    this.#remainingMs = this.#totalMs;
    this.#endsAt = null;
  }
}
