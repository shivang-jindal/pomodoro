import assert from "node:assert/strict";
import test from "node:test";
import { filterByRange, summarize } from "../src/stats.ts";
import type { SessionRecord } from "../src/store.ts";
import { session } from "./helpers.ts";

const at = (year: number, month: number, day: number, hour = 9, minute = 0): Date =>
  new Date(year, month - 1, day, hour, minute);

const record = (start: Date, overrides: Partial<SessionRecord> = {}): SessionRecord =>
  session({
    start: start.toISOString(),
    end: new Date(start.getTime() + 25 * 60_000).toISOString(),
    ...overrides,
  });

const now = at(2026, 3, 10, 12);

test("today keeps only sessions from the current local day", () => {
  const sessions = [
    record(at(2026, 3, 10, 9)),
    record(at(2026, 3, 9, 23, 59)),
    record(at(2026, 3, 11, 0, 1)),
  ];
  assert.equal(filterByRange(sessions, "today", now).length, 1);
});

test("week keeps the last 7 days including today", () => {
  const sessions = [
    record(at(2026, 3, 4, 0, 0)),
    record(at(2026, 3, 3, 23, 59)),
    record(at(2026, 3, 10, 11)),
  ];
  const kept = filterByRange(sessions, "week", now);
  assert.equal(kept.length, 2);
});

test("all keeps everything", () => {
  const sessions = [record(at(2020, 1, 1)), record(at(2026, 3, 10))];
  assert.equal(filterByRange(sessions, "all", now).length, 2);
});

test("summarize counts completed work as pomodoros but sums all work minutes", () => {
  const sessions = [
    record(at(2026, 3, 10, 9), { minutes: 25, completed: true }),
    record(at(2026, 3, 10, 10), { minutes: 10, completed: false }),
    record(at(2026, 3, 10, 11), { type: "break", minutes: 5 }),
    record(at(2026, 3, 10, 11, 30), { type: "long", minutes: 15 }),
  ];
  const summary = summarize(sessions, "today", now);
  assert.equal(summary.sessions, 4);
  assert.equal(summary.pomodoros, 1);
  assert.equal(summary.focusMinutes, 35);
  assert.equal(summary.breakMinutes, 20);
});

test("best day picks the day with most pomodoros and breaks ties by recency", () => {
  const sessions = [
    record(at(2026, 3, 9, 9)),
    record(at(2026, 3, 9, 10)),
    record(at(2026, 3, 10, 9)),
    record(at(2026, 3, 10, 10)),
    record(at(2026, 3, 10, 11), { completed: false }),
  ];
  const summary = summarize(sessions, "all", now);
  assert.equal(summary.bestDay?.day, "2026-03-10");
  assert.equal(summary.bestDay?.pomodoros, 2);
  assert.equal(summary.bestDay?.focusMinutes, 75);
});

test("a day with more pomodoros wins outright", () => {
  const sessions = [
    record(at(2026, 3, 9, 9)),
    record(at(2026, 3, 9, 10)),
    record(at(2026, 3, 9, 11)),
    record(at(2026, 3, 10, 9)),
  ];
  assert.equal(summarize(sessions, "all", now).bestDay?.day, "2026-03-09");
});

test("byTask groups work sessions and sorts by focus time", () => {
  const sessions = [
    record(at(2026, 3, 10, 9), { task: "alpha", minutes: 25 }),
    record(at(2026, 3, 10, 10), { task: "beta", minutes: 50 }),
    record(at(2026, 3, 10, 11), { task: "", minutes: 5 }),
  ];
  const summary = summarize(sessions, "all", now);
  assert.deepEqual(
    summary.byTask.map((entry) => entry.task),
    ["beta", "alpha", "(no task)"],
  );
  assert.deepEqual(summary.byTask[0], { task: "beta", pomodoros: 1, focusMinutes: 50 });
});

test("breaks never create tasks or best days", () => {
  const summary = summarize([record(at(2026, 3, 10, 9), { type: "break", minutes: 5 })], "all", now);
  assert.equal(summary.breakMinutes, 5);
  assert.equal(summary.byTask.length, 0);
  assert.equal(summary.bestDay, null);
});

test("an empty history summarizes to zeros", () => {
  const summary = summarize([], "all", now);
  assert.equal(summary.pomodoros, 0);
  assert.equal(summary.focusMinutes, 0);
  assert.equal(summary.bestDay, null);
  assert.deepEqual(summary.byTask, []);
});
