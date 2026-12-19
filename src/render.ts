import { formatClock, formatMinutes, plural, progressBar } from "./format.ts";
import type { PhaseEndInfo, Renderer, RunSummary } from "./runner.ts";
import type { Phase, TimerState } from "./timer.ts";

export function phaseLabel(phase: Phase): string {
  if (phase === "work") return "focus";
  if (phase === "long") return "long break";
  return "break";
}

/** 1-based position in the set, clamped to 1..cycles. */
export function cyclePosition(state: TimerState): number {
  const position = state.phase === "work" ? state.workDone + 1 : state.workDone;
  return Math.min(state.cycles, Math.max(1, position));
}

/** One-line live frame: [####------] 24:59  focus 2/4  task */
export function formatFrame(state: TimerState, width: number, task: string): string {
  const clock = formatClock(state.remainingMs);
  const label = state.paused ? "PAUSED" : phaseLabel(state.phase);
  const position = `${cyclePosition(state)}/${state.cycles}`;
  // "[" + "]" + space + clock + 2 spaces + label + space + position
  const fixed = 2 + 1 + clock.length + 2 + label.length + 1 + position.length;
  const taskSuffix = task ? 2 : 0;
  const barWidth = Math.max(10, Math.min(40, width - fixed - taskSuffix - task.length));
  const roomForTask = Math.max(0, width - fixed - barWidth - 2);
  const shownTask = task.slice(0, roomForTask);
  const fraction = state.totalMs <= 0 ? 0 : 1 - state.remainingMs / state.totalMs;
  const bar = progressBar(fraction, barWidth);
  return `[${bar}] ${clock}  ${label} ${position}${shownTask ? `  ${shownTask}` : ""}`;
}

function finishLine(summary: RunSummary): string {
  const head = summary.quit ? "Session ended." : "Set complete.";
  return `${head} ${plural(summary.workDone, "pomodoro")}, ${formatMinutes(summary.focusMinutes)} focus, ${formatMinutes(summary.breakMinutes)} breaks.`;
}

function phaseEndLine(info: PhaseEndInfo): string {
  const status = info.completed ? "done" : "skipped";
  const next = info.next ? `  next: ${phaseLabel(info.next)}` : "";
  return `${phaseLabel(info.phase)} ${status} (${formatMinutes(info.minutes)})${next}`;
}

/** Live one-line display for a TTY: redraws in place, writes only on change. */
export function createTtyRenderer(task: string, width: number): Renderer {
  let last = "";
  return {
    frame(state) {
      const line = formatFrame(state, width, task);
      if (line === last) return null;
      last = line;
      return `\r${line}\x1b[K`;
    },
    phaseEnd(info) {
      last = "";
      return `\r\x1b[K${phaseEndLine(info)}\n`;
    },
    finish(summary) {
      return `\r\x1b[K${finishLine(summary)}\n`;
    },
  };
}

/** Plain fallback for pipes and logs: no live bar, one line per phase change. */
export function createPlainRenderer(): Renderer {
  return {
    frame: () => null,
    phaseEnd(info) {
      return `${phaseEndLine(info)}\n`;
    },
    finish(summary) {
      return `${finishLine(summary)}\n`;
    },
  };
}
