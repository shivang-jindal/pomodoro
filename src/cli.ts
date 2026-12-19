#!/usr/bin/env node
import { main } from "./main.ts";

const exitCode = await main(process.argv.slice(2), {
  env: process.env,
  stdout: process.stdout,
  stderr: process.stderr,
  stdin: process.stdin,
  signals: process,
});
process.exitCode = exitCode;
