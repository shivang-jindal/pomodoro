import assert from "node:assert/strict";
import test from "node:test";
import { formatClock, formatMinutes, minutesLabel, plural, progressBar, round2 } from "../src/format.ts";

test("formatClock shows mm:ss under an hour", () => {
  assert.equal(formatClock(25 * 60_000), "25:00");
  assert.equal(formatClock(61_000), "1:01");
});

test("formatClock rounds partial seconds up and clamps negatives", () => {
  assert.equal(formatClock(999), "0:01");
  assert.equal(formatClock(1), "0:01");
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(-500), "0:00");
});

test("formatClock adds hours for long durations", () => {
  assert.equal(formatClock(3_723_000), "1:02:03");
});

test("progressBar fills proportionally with ASCII", () => {
  assert.equal(progressBar(0, 10), "----------");
  assert.equal(progressBar(0.5, 10), "#####-----");
  assert.equal(progressBar(1, 10), "##########");
});

test("progressBar clamps out-of-range values and invalid input", () => {
  assert.equal(progressBar(-2, 4), "----");
  assert.equal(progressBar(5, 4), "####");
  assert.equal(progressBar(Number.NaN, 4), "----");
  assert.equal(progressBar(0.5, 0), "#");
});

test("formatMinutes renders hours and padded minutes", () => {
  assert.equal(formatMinutes(125), "2h 05m");
  assert.equal(formatMinutes(45), "45m");
  assert.equal(formatMinutes(0), "0m");
  assert.equal(formatMinutes(-3), "0m");
  assert.equal(formatMinutes(0.4), "<1m");
});

test("plural agrees with the count", () => {
  assert.equal(plural(1, "pomodoro"), "1 pomodoro");
  assert.equal(plural(2, "pomodoro"), "2 pomodoros");
  assert.equal(plural(0, "pomodoro"), "0 pomodoros");
});

test("minutesLabel keeps one decimal only when needed", () => {
  assert.equal(minutesLabel(25), "25m");
  assert.equal(minutesLabel(12.34), "12.3m");
  assert.equal(minutesLabel(0.5), "0.5m");
});

test("round2 rounds to two decimals", () => {
  assert.equal(round2(0.1 + 0.2), 0.3);
  assert.equal(round2(1.234), 1.23);
  assert.equal(round2(2.5), 2.5);
});
