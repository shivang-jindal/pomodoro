import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  applySetting,
  configPath,
  DEFAULT_CONFIG,
  loadConfig,
  parseConfig,
  pomodoroHome,
  saveConfig,
} from "../src/config.ts";
import { tempHome } from "./helpers.ts";

test("pomodoroHome prefers POMODORO_HOME and falls back to the user profile", () => {
  assert.equal(pomodoroHome({ POMODORO_HOME: "./data" }), path.resolve("./data"));
  assert.ok(pomodoroHome({}).endsWith(".pomodoro"));
});

test("missing config loads defaults", () => {
  const home = tempHome();
  try {
    const loaded = loadConfig(home.dir);
    assert.deepEqual(loaded.config, DEFAULT_CONFIG);
    assert.equal(loaded.problem, null);
    assert.equal(loaded.corrupt, false);
  } finally {
    home.cleanup();
  }
});

test("corrupt config JSON is reported, defaults are used and the file is left alone", () => {
  const home = tempHome();
  try {
    writeFileSync(configPath(home.dir), "{ nope");
    const loaded = loadConfig(home.dir);
    assert.equal(loaded.corrupt, true);
    assert.match(loaded.problem ?? "", /not valid JSON/);
    assert.deepEqual(loaded.config, DEFAULT_CONFIG);
    assert.equal(readFileSync(configPath(home.dir), "utf8"), "{ nope");
  } finally {
    home.cleanup();
  }
});

test("partial and invalid values are merged with defaults", () => {
  const { config, problems } = parseConfig({ work: 30, bell: "loud", cycles: 0 });
  assert.equal(config.work, 30);
  assert.equal(config.bell, true);
  assert.equal(config.cycles, 4);
  assert.equal(problems.length, 2);
});

test("non-object config payloads are rejected", () => {
  const { config, problems } = parseConfig([1, 2, 3]);
  assert.deepEqual(config, DEFAULT_CONFIG);
  assert.deepEqual(problems, ["expected a JSON object"]);
});

test("applySetting updates numbers, cycles and booleans", () => {
  let config = { ...DEFAULT_CONFIG };
  config = applySetting(config, "work=50");
  config = applySetting(config, "cycles=2");
  config = applySetting(config, "bell=off");
  assert.equal(config.work, 50);
  assert.equal(config.cycles, 2);
  assert.equal(config.bell, false);
});

test("applySetting rejects unknown keys and malformed values", () => {
  assert.throws(() => applySetting(DEFAULT_CONFIG, "nope=1"), /Unknown config key/);
  assert.throws(() => applySetting(DEFAULT_CONFIG, "work"), /key=value/);
  assert.throws(() => applySetting(DEFAULT_CONFIG, "work=-5"), /positive/);
  assert.throws(() => applySetting(DEFAULT_CONFIG, "cycles=1.5"), /whole number/);
  assert.throws(() => applySetting(DEFAULT_CONFIG, "bell=maybe"), /true or false/);
});

test("saveConfig writes atomically and round-trips", () => {
  const home = tempHome();
  try {
    saveConfig(home.dir, { ...DEFAULT_CONFIG, work: 42 });
    const loaded = loadConfig(home.dir);
    assert.equal(loaded.config.work, 42);
    assert.deepEqual(readdirSync(home.dir), ["config.json"]);
  } finally {
    home.cleanup();
  }
});
