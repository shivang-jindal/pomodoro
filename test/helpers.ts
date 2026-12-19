import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Clock, Scheduler } from "../src/clock.ts";
import type { KeySource } from "../src/input.ts";
import type { SessionRecord } from "../src/store.ts";

/** A clock tests move by hand. */
export class FakeClock implements Clock {
  #time: number;

  constructor(start: number = Date.parse("2026-03-10T09:00:00.000Z")) {
    this.#time = start;
  }

  now(): number {
    return this.#time;
  }

  set(time: number): void {
    this.#time = time;
  }

  advance(ms: number): void {
    this.#time += ms;
  }
}

/** Fires interval callbacks at their exact due times while the clock advances. */
export class FakeScheduler implements Scheduler {
  readonly #clock: FakeClock;
  readonly #timers = new Map<number, { fn: () => void; every: number; next: number }>();
  #sequence = 1;

  constructor(clock: FakeClock) {
    this.#clock = clock;
  }

  setInterval(fn: () => void, ms: number): unknown {
    const id = this.#sequence++;
    this.#timers.set(id, { fn, every: ms, next: this.#clock.now() + ms });
    return id;
  }

  clearInterval(handle: unknown): void {
    this.#timers.delete(Number(handle));
  }

  get pending(): number {
    return this.#timers.size;
  }

  advance(ms: number): void {
    const target = this.#clock.now() + ms;
    for (;;) {
      let due: { fn: () => void; every: number; next: number } | null = null;
      for (const timer of this.#timers.values()) {
        if (timer.next <= target && (due === null || timer.next < due.next)) due = timer;
      }
      if (due === null) break;
      this.#clock.set(due.next);
      due.next += due.every;
      due.fn();
    }
    this.#clock.set(target);
  }
}

export class FakeKeys implements KeySource {
  readonly #handlers = new Set<(key: string) => void>();

  subscribe(handler: (key: string) => void): () => void {
    this.#handlers.add(handler);
    return () => {
      this.#handlers.delete(handler);
    };
  }

  press(key: string): void {
    for (const handler of [...this.#handlers]) handler(key);
  }

  get listeners(): number {
    return this.#handlers.size;
  }
}

export class MemoryWriter {
  text = "";

  write(chunk: string): void {
    this.text += chunk;
  }
}

export function tempHome(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(path.join(tmpdir(), "pomodoro-test-"));
  return {
    dir,
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

export function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: "session-1",
    type: "work",
    task: "writing",
    start: "2026-03-10T09:00:00.000Z",
    end: "2026-03-10T09:25:00.000Z",
    minutes: 25,
    completed: true,
    ...overrides,
  };
}
