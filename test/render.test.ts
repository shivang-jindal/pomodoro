import assert from "node:assert/strict";
import test from "node:test";
import { createPlainRenderer, createTtyRenderer, cyclePosition, formatFrame } from "../src/render.ts";
import type { RunSummary } from "../src/runner.ts";
import type { TimerState } from "../src/timer.ts";

const state = (overrides: Partial<TimerState> = {}): TimerState => ({
  phase: "work",
  remainingMs: 20 * 60_000,
  totalMs: 25 * 60_000,
  paused: false,
  finished: false,
  workDone: 1,
  breaksDone: 0,
  longsDone: 0,
  cycles: 4,
  ...overrides,
});

test("formatFrame shows the bar, clock, phase, cycle and task", () => {
  assert.match(formatFrame(state(), 80, "writing"), /^\[#+-+\] 20:00  focus 2\/4  writing$/);
});

test("formatFrame marks a paused timer", () => {
  assert.match(formatFrame(state({ paused: true }), 80, ""), /PAUSED/);
});

test("formatFrame labels long breaks and clamps the cycle display", () => {
  const frame = formatFrame(state({ phase: "long", workDone: 4, remainingMs: 60_000 }), 80, "");
  assert.match(frame, /long break 4\/4/);
});

test("formatFrame truncates long tasks to the width", () => {
  const frame = formatFrame(state(), 40, "x".repeat(100));
  assert.equal(frame.length, 40);
});

test("cyclePosition stays within 1..cycles", () => {
  assert.equal(cyclePosition(state({ phase: "work", workDone: 0 })), 1);
  assert.equal(cyclePosition(state({ phase: "work", workDone: 9 })), 4);
  assert.equal(cyclePosition(state({ phase: "break", workDone: 2 })), 2);
  assert.equal(cyclePosition(state({ phase: "break", workDone: 0 })), 1);
});

test("the TTY renderer redraws only when the frame changes", () => {
  const renderer = createTtyRenderer("writing", 80);
  const first = renderer.frame(state());
  assert.ok(first?.startsWith("\r"));
  assert.equal(renderer.frame(state()), null);
  assert.notEqual(renderer.frame(state({ remainingMs: 19 * 60_000 })), null);
});

test("the TTY renderer clears the live line on phase changes", () => {
  const renderer = createTtyRenderer("", 80);
  renderer.frame(state());
  const line = renderer.phaseEnd({ phase: "work", completed: true, minutes: 25, next: "break" });
  assert.ok(line?.startsWith("\r\x1b[K"));
  assert.match(line ?? "", /focus done \(25m\)  next: break/);
});

test("the plain renderer suppresses frames but prints phase changes", () => {
  const renderer = createPlainRenderer();
  assert.equal(renderer.frame(state()), null);
  const line = renderer.phaseEnd({ phase: "break", completed: false, minutes: 2, next: "work" });
  assert.match(line ?? "", /break skipped \(2m\)  next: focus/);
});

test("both renderers print a summary line", () => {
  const summary: RunSummary = {
    quit: false,
    workDone: 2,
    breaksDone: 1,
    longsDone: 1,
    focusMinutes: 50,
    breakMinutes: 10,
  };
  assert.match(createTtyRenderer("", 80).finish(summary) ?? "", /Set complete\. 2 pomodoros, 50m focus, 10m breaks\./);
  assert.match(createPlainRenderer().finish({ ...summary, quit: true }) ?? "", /Session ended\./);
});
