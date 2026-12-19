import { spawn } from "node:child_process";
import type { Phase } from "./timer.ts";

export interface ChildLike {
  on(event: "error", listener: (error: Error) => void): unknown;
  unref(): void;
}

export type SpawnFn = (
  command: string,
  args: string[],
  options: { windowsHide: boolean; stdio: "ignore"; detached: boolean },
) => ChildLike;

export interface NotifyOptions {
  bell: boolean;
  toast: boolean;
  platform?: NodeJS.Platform;
  write: (text: string) => void;
  spawn?: SpawnFn;
  env?: Record<string, string | undefined>;
}

export function phaseMessage(phase: Phase): string {
  if (phase === "work") return "Focus session complete. Time for a break.";
  if (phase === "long") return "Long break over. Back to focus.";
  return "Break over. Back to focus.";
}

const defaultSpawn: SpawnFn = (command, args, options) =>
  spawn(command, args, options) as unknown as ChildLike;

/**
 * Ring the terminal bell, and on Windows also try a toast. The toast uses the
 * PowerShell that ships with Windows (WinRT), so it adds no dependency; it is
 * best effort and every failure is silent.
 */
export function notifyPhase(phase: Phase, options: NotifyOptions): void {
  if (options.bell) options.write("\u0007");
  const platform = options.platform ?? process.platform;
  if (!options.toast || platform !== "win32") return;
  if (options.env?.POMODORO_NO_TOAST === "1") return;
  try {
    showWindowsToast("Pomodoro", phaseMessage(phase), options.spawn ?? defaultSpawn);
  } catch {
    // best effort: the bell already played
  }
}

export function showWindowsToast(title: string, body: string, spawnFn: SpawnFn): void {
  const child = spawnFn(
    "powershell",
    ["-NoProfile", "-NonInteractive", "-Command", toastScript(title, body)],
    { windowsHide: true, stdio: "ignore", detached: true },
  );
  child.on("error", () => {
    // no PowerShell, notifications disabled, whatever - ignore
  });
  child.unref();
}

function psQuote(text: string): string {
  return `'${text.replaceAll("'", "''")}'`;
}

/** PowerShell 5.1 snippet using built-in WinRT types. No modules required. */
export function toastScript(title: string, body: string): string {
  const appId = "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe";
  return [
    "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null",
    "$template = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
    "$text = $template.GetElementsByTagName('text')",
    `$text.Item(0).AppendChild($template.CreateTextNode(${psQuote(title)})) | Out-Null`,
    `$text.Item(1).AppendChild($template.CreateTextNode(${psQuote(body)})) | Out-Null`,
    "$toast = [Windows.UI.Notifications.ToastNotification]::new($template)",
    `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier(${psQuote(appId)}).Show($toast)`,
  ].join("; ");
}
