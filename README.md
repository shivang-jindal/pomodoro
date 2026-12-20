# pomodoro

A zero-dependency terminal focus timer with history and stats - an open-source replacement for paid focus timers like Forest.

Your focus data should not be locked behind a subscription or a phone app. This is one small TypeScript CLI: a live countdown in your terminal, a JSON history you own, and stats you can read in a second. It runs on Node 24 with nothing to install.

## Features

- Live countdown with an ASCII progress bar, pause/resume, skip and quit
- Work / short break / long break cycles, with a long break after N work phases
- Every phase recorded to a local JSON history (task, type, start, end, minutes)
- Stats for today, the last 7 days or all time: pomodoros, focus minutes, break minutes, best day, per-task breakdown
- Settings persisted under `POMODORO_HOME`
- Shell completions for bash, zsh, fish and PowerShell
- Terminal bell on every phase change, plus a best-effort Windows toast with no extra dependency
- Raw stdin key handling on a TTY, a plain line-based fallback when piped

## Requirements

Node 24 or newer. There is no build step and there are no dependencies - Node runs the TypeScript directly with native type stripping.

## Install

```sh
git clone https://github.com/shivang-jindal/pomodoro.git
cd pomodoro
node src/cli.ts --help
```

To get a `pomodoro` command on your PATH, link it from the checkout:

```sh
npm link
```

## Usage

### Start a set

```sh
pomodoro start
pomodoro start --work 50 --break 10 --long 30 --cycles 2 --task "thesis"
```

```
pomodoro: 25m focus, 5m break, 15m long break, 4 cycles, task "thesis"
[########################----------------] 12:34  focus 2/4  thesis
```

A *set* is `--cycles` work phases, each followed by a break, ending with the long break. The command exits when the set ends or you quit. Minutes may be decimals (`--work 0.5` is 30 seconds).

### Keys while running

| Key | Action |
| --- | --- |
| `space` / `p` | pause or resume |
| `s` | skip the current phase |
| `q` / `Ctrl-C` | quit; the running phase is saved as a partial session |

When stdin is piped, send single characters (`q`, `s`, `p`) instead of words.

### Stats

```sh
pomodoro stats            # today
pomodoro stats --week     # last 7 days
pomodoro stats --all      # everything
pomodoro stats --week --json   # the same numbers as JSON, for scripts
```

```
Last 7 days (2026-12-13 to 2026-12-19)
  Pomodoros    7
  Focus time   3h 05m
  Break time   40m
  Best day     2026-12-18 (4 pomodoros)
  By task
    thesis  5 pomodoros  2h 10m
    inbox   2 pomodoros  55m
```

Pomodoros count completed focus phases. Focus and break time count what was actually spent, including phases you skipped or quit early.

### Log

```sh
pomodoro log          # readable table, newest first
pomodoro log --json   # the raw records
```

```
2026-12-19 15:44-15:45  25m  work   done     thesis
2026-12-19 15:19-15:44  25m  work   partial  thesis
```

### Config

```sh
pomodoro config                       # show settings and the file path
pomodoro config --set work=30 --set bell=false
```

| Key | Meaning | Default |
| --- | --- | --- |
| `work` | focus minutes | `25` |
| `break` | short break minutes | `5` |
| `long` | long break minutes | `15` |
| `cycles` | work phases per set | `4` |
| `bell` | terminal bell on phase change | `true` |
| `toast` | best-effort Windows toast | `true` |

Flags on `start` override saved settings for that run.

### Shell completions

`pomodoro completions <shell>` prints a completion script for bash, zsh, fish
or PowerShell.

```sh
# bash
pomodoro completions bash > ~/.local/share/bash-completion/completions/pomodoro

# zsh (a directory on your $fpath)
pomodoro completions zsh > "${fpath[1]}/_pomodoro"

# fish
pomodoro completions fish > ~/.config/fish/completions/pomodoro.fish

# PowerShell (appended to your profile)
pomodoro completions powershell >> $PROFILE
```

## Data

Everything lives under `POMODORO_HOME` (default `~/.pomodoro`):

```
config.json     settings
sessions.json   { "schemaVersion": 1, "sessions": [ ... ] }
```

Both files are written atomically (temp file, then rename), so a crash cannot leave a half-written file. A corrupt file is reported and never overwritten: fix or move it, and the tool picks up again. Delete the folder to start fresh.

## Notifications

Every phase change rings the terminal bell. On Windows, a toast is also attempted through the PowerShell that ships with Windows (WinRT), so it needs no extra package; it is best effort and silently does nothing if Windows notifications are disabled or PowerShell is missing. Set `POMODORO_NO_TOAST=1` or `pomodoro config --set toast=false` to turn it off. macOS and Linux get the bell only.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | success |
| `1` | data problem (corrupt history or config) |
| `2` | usage error |

## Limits

Honest boundaries:

- One set per run. After the long break the process exits; start it again for the next set.
- Terminal only: no phone app, no account, no synced devices, no gamified forest art.
- Single user, single process assumed. Two simultaneous runs can race on `sessions.json` and lose one session (read-modify-write).
- History is loaded whole for stats. Fine for years of sessions (a few hundred KB), not for millions.
- Stats group sessions by the local timezone of the machine doing the reading.
- The Windows toast is best effort; notification settings can suppress it. The bell is the reliable signal.
- A session that starts before midnight and ends after it is grouped under its start day.

## Development

No install step - Node 24 runs the TypeScript and the tests directly:

```sh
node --test
node src/cli.ts --help
```

CI runs the same on Node 24 (GitHub Actions). Layout:

```
src/cli.ts     entry point
src/main.ts    command dispatch and output
src/args.ts    argument parsing
src/timer.ts   the pomodoro state machine (pure, clock-injected)
src/runner.ts  wires timer, renderer, keys and storage
src/render.ts  TTY and plain renderers
src/config.ts  settings
src/store.ts   session history
src/stats.ts   aggregation
src/format.ts  clocks, bars, durations
src/input.ts   stdin keys
src/notify.ts  bell and Windows toast
test/          node:test suites with a fake clock and scheduler
```

## License

MIT - see [LICENSE](LICENSE).
