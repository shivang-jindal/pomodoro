import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { main } from "../src/main.ts";
import type { CliOverrides } from "../src/main.ts";
import { appendSession, loadHistory } from "../src/store.ts";
import { VERSION } from "../src/version.ts";
import { FakeClock, FakeKeys, FakeScheduler, MemoryWriter, session, tempHome } from "./helpers.ts";

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

const NO_HOME = path.join(process.cwd(), "unused-home");

function startRun(argv: string[], home: string, overrides: CliOverrides = {}) {
  const stdout = new MemoryWriter();
  const stderr = new MemoryWriter();
  const promise = main(argv, { env: { POMODORO_HOME: home }, stdout, stderr, overrides }).then(
    (code): RunResult => ({ code, stdout: stdout.text, stderr: stderr.text }),
  );
  return { promise, stdout, stderr };
}

async function run(argv: string[], home: string, overrides: CliOverrides = {}): Promise<RunResult> {
  return startRun(argv, home, overrides).promise;
}

test("--help prints usage and exits 0", async () => {
  const result = await run(["--help"], NO_HOME);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Usage:/);
  assert.match(result.stdout, /pomodoro start/);
});

test("no arguments prints help", async () => {
  const result = await run([], NO_HOME);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Usage:/);
});

test("--version prints the version", async () => {
  const result = await run(["--version"], NO_HOME);
  assert.equal(result.code, 0);
  assert.equal(result.stdout, `pomodoro ${VERSION}\n`);
});

test("unknown commands are usage errors", async () => {
  const result = await run(["nope"], NO_HOME);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /Unknown command "nope"/);
});

test("invalid start values are usage errors", async () => {
  const result = await run(["start", "--work", "0"], NO_HOME);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /positive number of minutes/);
});

test("a start option does not take the next option as its value", async () => {
  const result = await run(["start", "--task", "--work", "1"], NO_HOME);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /Missing value for --task/);
});

test("unknown stats flags are usage errors", async () => {
  const result = await run(["stats", "--bogus"], NO_HOME);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /Unknown option "--bogus"/);
});

test("config --set persists settings that later commands read", async () => {
  const home = tempHome();
  try {
    const saved = await run(["config", "--set", "work=30", "--set", "bell=false"], home.dir);
    assert.equal(saved.code, 0);
    const shown = await run(["config"], home.dir);
    assert.equal(shown.code, 0);
    assert.match(shown.stdout, /work = 30/);
    assert.match(shown.stdout, /bell = false/);
    assert.match(shown.stdout, /config: /);
  } finally {
    home.cleanup();
  }
});

test("config --set refuses to overwrite a corrupt config", async () => {
  const home = tempHome();
  try {
    writeFileSync(path.join(home.dir, "config.json"), "{ broken");
    const result = await run(["config", "--set", "work=30"], home.dir);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /Cannot update/);
    assert.equal(readFileSync(path.join(home.dir, "config.json"), "utf8"), "{ broken");
  } finally {
    home.cleanup();
  }
});

test("config --set with an unknown key is a usage error", async () => {
  const home = tempHome();
  try {
    const result = await run(["config", "--set", "nope=1"], home.dir);
    assert.equal(result.code, 2);
    assert.match(result.stderr, /Unknown config key/);
  } finally {
    home.cleanup();
  }
});

test("log --json prints the stored sessions newest first", async () => {
  const home = tempHome();
  try {
    appendSession(home.dir, session({ id: "a", start: "2026-03-10T09:00:00.000Z" }));
    appendSession(home.dir, session({ id: "b", start: "2026-03-10T10:00:00.000Z", type: "break", minutes: 5 }));
    const result = await run(["log", "--json"], home.dir);
    assert.equal(result.code, 0);
    const parsed = JSON.parse(result.stdout) as Array<{ id: string }>;
    assert.deepEqual(parsed.map((entry) => entry.id), ["b", "a"]);
  } finally {
    home.cleanup();
  }
});

test("log prints a readable table", async () => {
  const home = tempHome();
  try {
    const start = new Date(2026, 2, 10, 9, 0);
    const end = new Date(2026, 2, 10, 9, 25);
    appendSession(home.dir, session({ start: start.toISOString(), end: end.toISOString() }));
    const result = await run(["log"], home.dir);
    assert.match(result.stdout, /2026-03-10 09:00-09:25\s+25m\s+work\s+done\s+writing/);
  } finally {
    home.cleanup();
  }
});

test("log says so when there is nothing recorded", async () => {
  const home = tempHome();
  try {
    const result = await run(["log"], home.dir);
    assert.equal(result.code, 0);
    assert.match(result.stdout, /No sessions recorded yet/);
  } finally {
    home.cleanup();
  }
});

test("stats prints the aggregated numbers", async () => {
  const home = tempHome();
  try {
    const now = new Date(2026, 2, 10, 12, 0);
    const start = new Date(2026, 2, 10, 9, 0);
    const end = new Date(2026, 2, 10, 9, 25);
    appendSession(home.dir, session({ start: start.toISOString(), end: end.toISOString(), minutes: 25 }));
    const result = await run(["stats"], home.dir, { clock: new FakeClock(now.getTime()) });
    assert.equal(result.code, 0);
    assert.match(result.stdout, /Pomodoros\s+1/);
    assert.match(result.stdout, /Focus time\s+25m/);
    assert.match(result.stdout, /Best day\s+2026-03-10/);
    assert.match(result.stdout, /writing/);
  } finally {
    home.cleanup();
  }
});

test("stats exits 1 with a clear message when history is corrupt", async () => {
  const home = tempHome();
  try {
    writeFileSync(path.join(home.dir, "sessions.json"), "garbage");
    const result = await run(["stats"], home.dir);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /not valid JSON/);
  } finally {
    home.cleanup();
  }
});

test("stats --json prints the summary as JSON", async () => {
  const home = tempHome();
  try {
    const now = new Date(2026, 2, 10, 12, 0);
    const start = new Date(2026, 2, 10, 9, 0);
    const end = new Date(2026, 2, 10, 9, 25);
    appendSession(home.dir, session({ start: start.toISOString(), end: end.toISOString(), minutes: 25 }));
    const result = await run(["stats", "--json"], home.dir, { clock: new FakeClock(now.getTime()) });
    assert.equal(result.code, 0);
    const parsed = JSON.parse(result.stdout) as { range: string; pomodoros: number; focusMinutes: number };
    assert.equal(parsed.range, "today");
    assert.equal(parsed.pomodoros, 1);
    assert.equal(parsed.focusMinutes, 25);
  } finally {
    home.cleanup();
  }
});

test("start runs a full set with injected timer pieces and stores sessions", async () => {
  const home = tempHome();
  try {
    const clock = new FakeClock(0);
    const scheduler = new FakeScheduler(clock);
    const keys = new FakeKeys();
    const pending = startRun(
      ["start", "--work", "1", "--break", "1", "--long", "1", "--cycles", "1", "--task", "demo"],
      home.dir,
      { clock, scheduler, keys, platform: "linux" },
    );
    scheduler.advance(60_000);
    scheduler.advance(60_000);
    const result = await pending.promise;
    assert.equal(result.code, 0);
    assert.match(result.stdout, /Set complete/);
    const stored = loadHistory(home.dir).sessions;
    assert.deepEqual(stored.map((entry) => entry.type), ["work", "long"]);
    assert.ok(stored.every((entry) => entry.task === "demo" && entry.completed));
  } finally {
    home.cleanup();
  }
});

test("start saves a partial session when quit", async () => {
  const home = tempHome();
  try {
    const clock = new FakeClock(0);
    const scheduler = new FakeScheduler(clock);
    const keys = new FakeKeys();
    const pending = startRun(["start", "--work", "1", "--cycles", "1"], home.dir, {
      clock,
      scheduler,
      keys,
      platform: "linux",
    });
    scheduler.advance(30_000);
    keys.press("q");
    const result = await pending.promise;
    assert.equal(result.code, 0);
    const stored = loadHistory(home.dir).sessions;
    assert.equal(stored.length, 1);
    assert.equal(stored[0].completed, false);
    assert.equal(stored[0].minutes, 0.5);
  } finally {
    home.cleanup();
  }
});
