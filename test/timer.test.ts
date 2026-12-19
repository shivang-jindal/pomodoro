import assert from "node:assert/strict";
import test from "node:test";
import { PomodoroTimer } from "../src/timer.ts";
import { FakeClock } from "./helpers.ts";

const durations = { work: 25, break: 5, long: 15, cycles: 2 };

test("a fresh timer starts a full work phase", () => {
  const timer = new PomodoroTimer(durations, new FakeClock(1000));
  const state = timer.state;
  assert.equal(state.phase, "work");
  assert.equal(state.remainingMs, 25 * 60_000);
  assert.equal(state.totalMs, 25 * 60_000);
  assert.equal(state.paused, false);
  assert.equal(state.finished, false);
  assert.equal(state.cycles, 2);
});

test("update before the phase ends only reduces the remaining time", () => {
  const clock = new FakeClock(0);
  const timer = new PomodoroTimer(durations, clock);
  clock.advance(60_000);
  assert.deepEqual(timer.update(), []);
  assert.equal(timer.state.remainingMs, 24 * 60_000);
});

test("finishing a work phase emits an event and starts the short break", () => {
  const clock = new FakeClock(0);
  const timer = new PomodoroTimer(durations, clock);
  clock.advance(25 * 60_000);
  const events = timer.update();
  assert.equal(events.length, 1);
  const [event] = events;
  assert.ok(event);
  assert.equal(event.kind, "phase-end");
  if (event.kind !== "phase-end") return;
  assert.equal(event.phase, "work");
  assert.equal(event.completed, true);
  assert.equal(event.elapsedMs, 25 * 60_000);
  assert.equal(event.totalMs, 25 * 60_000);
  assert.equal(timer.state.phase, "break");
  assert.equal(timer.state.remainingMs, 5 * 60_000);
  assert.equal(timer.state.workDone, 1);
});

test("a long break follows the last work phase of the set", () => {
  const clock = new FakeClock(0);
  const timer = new PomodoroTimer(durations, clock);
  clock.advance(25 * 60_000);
  timer.update(); // work 1 -> break
  clock.advance(5 * 60_000);
  timer.update(); // break -> work 2
  assert.equal(timer.state.phase, "work");
  assert.equal(timer.state.workDone, 1);
  clock.advance(25 * 60_000);
  timer.update(); // work 2 -> long
  assert.equal(timer.state.phase, "long");
  assert.equal(timer.state.workDone, 2);
  assert.equal(timer.state.breaksDone, 1);
  assert.equal(timer.state.remainingMs, 15 * 60_000);
});

test("the run finishes after the long break", () => {
  const clock = new FakeClock(0);
  const timer = new PomodoroTimer({ work: 1, break: 1, long: 1, cycles: 1 }, clock);
  clock.advance(60_000);
  timer.update(); // work -> long
  clock.advance(60_000);
  const events = timer.update();
  assert.equal(events.at(-1)?.kind, "complete");
  assert.equal(timer.state.finished, true);
  assert.equal(timer.state.longsDone, 1);
  assert.equal(timer.state.remainingMs, 0);
  assert.deepEqual(timer.update(), []);
});

test("pause freezes the countdown and resume continues from the same point", () => {
  const clock = new FakeClock(0);
  const timer = new PomodoroTimer(durations, clock);
  clock.advance(60_000);
  timer.update();
  timer.pause();
  clock.advance(10 * 60_000);
  assert.deepEqual(timer.update(), []);
  assert.equal(timer.state.remainingMs, 24 * 60_000);
  assert.equal(timer.state.paused, true);
  timer.resume();
  clock.advance(60_000);
  timer.update();
  assert.equal(timer.state.remainingMs, 23 * 60_000);
});

test("skip ends the phase early and reports the elapsed time", () => {
  const clock = new FakeClock(0);
  const timer = new PomodoroTimer(durations, clock);
  clock.advance(10 * 60_000);
  const [event] = timer.skip();
  assert.ok(event);
  assert.equal(event.kind, "phase-end");
  if (event.kind !== "phase-end") return;
  assert.equal(event.completed, false);
  assert.equal(event.elapsedMs, 10 * 60_000);
  assert.equal(event.totalMs, 25 * 60_000);
  assert.equal(timer.state.phase, "break");
  // A skipped work phase still moves the set forward.
  assert.equal(timer.state.workDone, 1);
});

test("skip works while paused and resumes the next phase", () => {
  const clock = new FakeClock(0);
  const timer = new PomodoroTimer(durations, clock);
  clock.advance(3 * 60_000);
  timer.update();
  timer.pause();
  clock.advance(5 * 60_000);
  const [event] = timer.skip();
  assert.ok(event);
  if (event.kind !== "phase-end") return assert.fail("expected phase-end");
  assert.equal(event.elapsedMs, 3 * 60_000);
  assert.equal(timer.state.paused, false);
  assert.equal(timer.state.phase, "break");
});

test("time past a boundary carries into the next phase", () => {
  const clock = new FakeClock(0);
  const timer = new PomodoroTimer(durations, clock);
  clock.advance(25 * 60_000 + 30_000);
  timer.update();
  assert.equal(timer.state.phase, "break");
  assert.equal(timer.state.remainingMs, 5 * 60_000 - 30_000);
});

test("a single update catches up across several phases", () => {
  const clock = new FakeClock(0);
  const timer = new PomodoroTimer({ work: 1, break: 1, long: 1, cycles: 2 }, clock);
  clock.advance(3 * 60_000 + 30_000);
  const events = timer.update();
  assert.equal(events.filter((event) => event.kind === "phase-end").length, 3);
  assert.equal(timer.state.phase, "long");
  assert.equal(timer.state.remainingMs, 30_000);
});

test("the run stops at the long break even with overshoot", () => {
  const clock = new FakeClock(0);
  const timer = new PomodoroTimer({ work: 1, break: 1, long: 1, cycles: 2 }, clock);
  clock.advance(10 * 60_000);
  const events = timer.update();
  assert.equal(events.at(-1)?.kind, "complete");
  assert.equal(timer.state.finished, true);
});

test("invalid durations are rejected", () => {
  const clock = new FakeClock(0);
  assert.throws(() => new PomodoroTimer({ work: 0, break: 5, long: 15, cycles: 4 }, clock), RangeError);
  assert.throws(() => new PomodoroTimer({ work: 25, break: Number.NaN, long: 15, cycles: 4 }, clock), RangeError);
  assert.throws(() => new PomodoroTimer({ work: 25, break: 5, long: 15, cycles: 0 }, clock), RangeError);
  assert.throws(() => new PomodoroTimer({ work: 25, break: 5, long: 15, cycles: 1.5 }, clock), RangeError);
});
