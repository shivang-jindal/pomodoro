import { VERSION } from "./version.ts";

export const HELP = `pomodoro ${VERSION} - a zero-dependency terminal focus timer

Usage:
  pomodoro start [options]        Run one pomodoro set with a countdown
  pomodoro stats [--today|--week|--all] [--json]
                                 Show focus statistics (default: --today)
  pomodoro log [--json]          List recorded sessions, newest first
  pomodoro config [--set key=value]
                                 Show or change saved settings
  pomodoro completions <bash|zsh|fish|powershell>
                                 Print a shell completion script
  pomodoro --help | --version

Start options (override saved config):
  --work <minutes>    Focus phase length          (default 25)
  --break <minutes>   Short break length          (default 5)
  --long <minutes>    Long break length           (default 15)
  --cycles <n>        Work phases per set         (default 4)
  --task <name>       Label for recorded sessions (default "focus")

  Minutes may be decimals (0.5 = 30 seconds). A set ends after the long break.

Keys while running:
  space, p    pause / resume
  s           skip the current phase
  q, Ctrl-C   quit (the current phase is saved as a partial session)

Config keys:
  work, break, long, cycles, bell, toast
  Example: pomodoro config --set work=30 --set bell=false

Environment:
  POMODORO_HOME        Data directory (default ~/.pomodoro)
  POMODORO_NO_TOAST=1  Disable the best-effort Windows toast

Exit codes: 0 success, 1 data problem, 2 usage error.
`;
