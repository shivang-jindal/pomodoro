import { round2 } from "./format.ts";
import type { SessionRecord } from "./store.ts";

export type Range = "today" | "week" | "all";

export interface TaskStats {
  task: string;
  pomodoros: number;
  focusMinutes: number;
}

export interface DayStats {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  pomodoros: number;
  focusMinutes: number;
}

export interface StatsSummary {
  range: Range;
  sessions: number;
  pomodoros: number;
  focusMinutes: number;
  breakMinutes: number;
  bestDay: DayStats | null;
  byTask: TaskStats[];
}

export function localDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** --today: same local day. --week: the last 7 days including today. --all: everything. */
export function filterByRange(sessions: SessionRecord[], range: Range, now: Date): SessionRecord[] {
  if (range === "all") return [...sessions];
  const today = localDay(now);
  if (range === "today") {
    return sessions.filter((session) => localDay(new Date(session.start)) === today);
  }
  const since = startOfDay(now);
  since.setDate(since.getDate() - 6);
  const from = since.getTime();
  return sessions.filter((session) => Date.parse(session.start) >= from);
}

export function summarize(sessions: SessionRecord[], range: Range, now: Date): StatsSummary {
  const scoped = filterByRange(sessions, range, now);
  let pomodoros = 0;
  let focusMinutes = 0;
  let breakMinutes = 0;
  const tasks = new Map<string, TaskStats>();
  const days = new Map<string, DayStats>();

  for (const session of scoped) {
    if (session.type === "work") {
      focusMinutes += session.minutes;
      if (session.completed) pomodoros += 1;

      const task = session.task.trim() || "(no task)";
      const taskStats = tasks.get(task) ?? { task, pomodoros: 0, focusMinutes: 0 };
      taskStats.focusMinutes += session.minutes;
      if (session.completed) taskStats.pomodoros += 1;
      tasks.set(task, taskStats);

      const day = localDay(new Date(session.start));
      const dayStats = days.get(day) ?? { day, pomodoros: 0, focusMinutes: 0 };
      dayStats.focusMinutes += session.minutes;
      if (session.completed) dayStats.pomodoros += 1;
      days.set(day, dayStats);
    } else {
      breakMinutes += session.minutes;
    }
  }

  let bestDay: DayStats | null = null;
  for (const day of days.values()) {
    if (day.pomodoros === 0) continue;
    if (
      bestDay === null ||
      day.pomodoros > bestDay.pomodoros ||
      (day.pomodoros === bestDay.pomodoros && day.day > bestDay.day)
    ) {
      bestDay = day;
    }
  }

  const byTask = [...tasks.values()].sort(
    (a, b) => b.focusMinutes - a.focusMinutes || a.task.localeCompare(b.task),
  );

  return {
    range,
    sessions: scoped.length,
    pomodoros,
    focusMinutes: round2(focusMinutes),
    breakMinutes: round2(breakMinutes),
    bestDay,
    byTask,
  };
}
