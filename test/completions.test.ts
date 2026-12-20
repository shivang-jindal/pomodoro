import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { main } from "../src/main.ts";
import { COMMANDS, completionScript, SHELLS } from "../src/completions.ts";
import { MemoryWriter } from "./helpers.ts";

const NO_HOME = path.join(process.cwd(), "unused-home");

async function run(argv: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const stdout = new MemoryWriter();
  const stderr = new MemoryWriter();
  const code = await main(argv, { env: { POMODORO_HOME: NO_HOME }, stdout, stderr });
  return { code, stdout: stdout.text, stderr: stderr.text };
}

test("every shell script names the program and every command", () => {
  for (const shell of SHELLS) {
    const script = completionScript(shell);
    assert.ok(script.includes("pomodoro"), `${shell} names the program`);
    for (const command of COMMANDS) {
      assert.ok(script.includes(command.name), `${shell} completes "${command.name}"`);
      for (const flag of command.flags ?? []) {
        const expected = shell === "fish" ? `-l ${flag.slice(2)}` : flag;
        assert.ok(script.includes(expected), `${shell} completes ${flag} for ${command.name}`);
      }
    }
  }
});

test("each shell gets its own idiomatic script", () => {
  assert.match(completionScript("bash"), /^# bash completion for pomodoro\n_pomodoro\(\)/);
  assert.match(completionScript("bash"), /complete -F _pomodoro pomodoro\n$/);
  assert.match(completionScript("zsh"), /^#compdef pomodoro\n/);
  assert.match(completionScript("fish"), /^# fish completion for pomodoro\n/);
  assert.match(completionScript("powershell"), /Register-ArgumentCompleter -Native -CommandName pomodoro/);
});

test("completions prints a script for every shell", async () => {
  for (const shell of SHELLS) {
    const result = await run(["completions", shell]);
    assert.equal(result.code, 0, shell);
    assert.equal(result.stderr, "");
    assert.ok(result.stdout.length > 0);
  }
});

test("an unknown shell is a usage error listing the supported shells", async () => {
  const result = await run(["completions", "tcsh"]);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /unknown shell "tcsh" \(expected bash, zsh, fish, powershell\)/);
});

test("completions without a shell or with extras is a usage error", async () => {
  assert.equal((await run(["completions"])).code, 2);
  assert.equal((await run(["completions", "bash", "zsh"])).code, 2);
});

test("help lists the completions command", async () => {
  assert.match((await run(["--help"])).stdout, /completions <bash\|zsh\|fish\|powershell>/);
});
