import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import test from "node:test";
import { appendSession, historyPath, loadHistory, parseHistory } from "../src/store.ts";
import { session, tempHome } from "./helpers.ts";

test("missing history loads as empty", () => {
  const home = tempHome();
  try {
    assert.deepEqual(loadHistory(home.dir), { sessions: [], problems: [] });
  } finally {
    home.cleanup();
  }
});

test("appendSession creates the file and keeps prior sessions", () => {
  const home = tempHome();
  try {
    appendSession(home.dir, session({ id: "a" }));
    appendSession(home.dir, session({ id: "b", type: "break", minutes: 5 }));
    const loaded = loadHistory(home.dir);
    assert.deepEqual(loaded.sessions.map((entry) => entry.id), ["a", "b"]);
    assert.deepEqual(loaded.problems, []);
    const raw = JSON.parse(readFileSync(historyPath(home.dir), "utf8")) as { schemaVersion: number };
    assert.equal(raw.schemaVersion, 1);
    assert.deepEqual(readdirSync(home.dir), ["sessions.json"]);
  } finally {
    home.cleanup();
  }
});

test("corrupt history is never overwritten", () => {
  const home = tempHome();
  try {
    writeFileSync(historyPath(home.dir), "not json");
    assert.throws(() => appendSession(home.dir, session()), /not valid JSON/);
    assert.equal(readFileSync(historyPath(home.dir), "utf8"), "not json");
  } finally {
    home.cleanup();
  }
});

test("invalid entries are skipped with problems and block appends", () => {
  const home = tempHome();
  try {
    writeFileSync(
      historyPath(home.dir),
      JSON.stringify({ schemaVersion: 1, sessions: [{ type: "work" }, session({ id: "ok" })] }),
    );
    const loaded = loadHistory(home.dir);
    assert.equal(loaded.sessions.length, 1);
    assert.equal(loaded.sessions[0].id, "ok");
    assert.equal(loaded.problems.length, 1);
    assert.throws(() => appendSession(home.dir, session()), /Cannot save/);
  } finally {
    home.cleanup();
  }
});

test("a history without a sessions array is reported", () => {
  const { sessions, problems } = parseHistory({ schemaVersion: 1 });
  assert.deepEqual(sessions, []);
  assert.deepEqual(problems, ['missing the "sessions" array']);
});

test("non-object history payloads are reported", () => {
  const { sessions, problems } = parseHistory("nope");
  assert.deepEqual(sessions, []);
  assert.deepEqual(problems, ["expected a JSON object"]);
});

test("entries with broken timestamps or minutes are dropped", () => {
  const { sessions, problems } = parseHistory({
    sessions: [
      session({ id: "good" }),
      session({ id: "bad-start", start: "yesterday" }),
      session({ id: "bad-minutes", minutes: -1 }),
      session({ id: "bad-type", type: "nap" as never }),
    ],
  });
  assert.deepEqual(sessions.map((entry) => entry.id), ["good"]);
  assert.equal(problems.length, 3);
});
