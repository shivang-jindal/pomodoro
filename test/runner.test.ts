import assert from "node:assert/strict";
import test from "node:test";
import { createPlainRenderer } from "../src/render.ts";
import { runPomodoro } from "../src/runner.ts";
import type { SessionRecord } from "../src/store.ts";
import type { Durations } from "../src/timer.ts";
import { FakeClock, FakeKeys, FakeScheduler, MemoryWriter } from "./helpers.ts";

function setup(durations: Durations = { work: 1, break: 1, long: 1, cycles: 2 }) {
  const clock = new FakeClock(0);
  const scheduler = new FakeScheduler(clock);
  const keys = new FakeKeys();
  const records: SessionRecord[] = [];
  const output = new MemoryWriter();
  const notified: string[] = [];
  let ids = 0;
  const promise = runPomodoro({
    durations,
    task: "test task",
    clock,
    scheduler,
    keys,
    renderer: createPlainRenderer(),
    record: (record) => records.push(record),
    write: (text) => output.write(text),
    notify: (phase) => notified.push(phase),
    newId: () => `id-${++ids}`,
  });
  return { clock, scheduler, keys, records, output, notified, promise };
}

test("runs a whole set and records each phase", async () => {
  const ctx = setup();
  ctx.scheduler.advance(60_000);
  ctx.scheduler.advance(60_000);
  ctx.scheduler.advance(60_000);
  ctx.scheduler.advance(60_000);
  const summary = await ctx.promise;
  assert.equal(summary.quit, false);
  assert.equal(summary.workDone, 2);
  assert.equal(summary.breaksDone, 1);
  assert.equal(summary.longsDone, 1);
  assert.equal(summary.focusMinutes, 2);
  assert.equal(summary.breakMinutes, 2);
  assert.deepEqual(ctx.records.map((record) => record.type), ["work", "break", "work", "long"]);
  assert.ok(ctx.records.every((record) => record.completed));
  assert.equal(ctx.records[0].start, new Date(0).toISOString());
  assert.equal(ctx.records[0].end, new Date(60_000).toISOString());
  assert.equal(ctx.records[3].minutes, 1);
  assert.equal(ctx.scheduler.pending, 0);
  assert.equal(ctx.keys.listeners, 0);
  assert.match(ctx.output.text, /Set complete\. 2 pomodoros/);
  assert.deepEqual(ctx.notified, ["work", "break", "work", "long"]);
});

test("skip records a partial session and does not count a pomodoro", async () => {
  const ctx = setup();
  ctx.scheduler.advance(30_000);
  ctx.keys.press("s");
  assert.equal(ctx.records.length, 1);
  assert.equal(ctx.records[0].completed, false);
  assert.equal(ctx.records[0].minutes, 0.5);
  ctx.keys.press("q");
  const summary = await ctx.promise;
  assert.equal(summary.quit, true);
  assert.equal(summary.workDone, 0);
  assert.equal(ctx.records.length, 1);
});

test("quit records the elapsed part of the running phase", async () => {
  const ctx = setup();
  ctx.scheduler.advance(45_000);
  ctx.keys.press("q");
  const summary = await ctx.promise;
  assert.equal(summary.quit, true);
  assert.equal(ctx.records.length, 1);
  assert.equal(ctx.records[0].completed, false);
  assert.equal(ctx.records[0].minutes, 0.75);
  assert.equal(summary.focusMinutes, 0.75);
});

test("pause stops the clock until resumed", async () => {
  const ctx = setup();
  ctx.scheduler.advance(30_000);
  ctx.keys.press(" ");
  ctx.scheduler.advance(60_000);
  ctx.keys.press(" ");
  ctx.scheduler.advance(30_000);
  assert.equal(ctx.records.length, 1);
  assert.equal(ctx.records[0].completed, true);
  assert.equal(ctx.records[0].minutes, 1);
  ctx.keys.press("q");
  await ctx.promise;
});

test("notify fires only when a phase completes", async () => {
  const ctx = setup();
  ctx.scheduler.advance(60_000);
  ctx.keys.press("s");
  ctx.keys.press("q");
  await ctx.promise;
  assert.deepEqual(ctx.notified, ["work"]);
});

test("quitting immediately records nothing", async () => {
  const ctx = setup();
  ctx.keys.press("q");
  const summary = await ctx.promise;
  assert.equal(summary.quit, true);
  assert.equal(ctx.records.length, 0);
  assert.equal(summary.workDone, 0);
  assert.equal(summary.focusMinutes, 0);
});
