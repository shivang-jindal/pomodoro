export interface KeySource {
  subscribe(handler: (key: string) => void): () => void;
}

export interface StdinLike {
  isTTY?: boolean;
  setRawMode?(mode: boolean): void;
  setEncoding(encoding: string): void;
  on(event: "data", listener: (chunk: string) => void): unknown;
  off(event: "data", listener: (chunk: string) => void): unknown;
  resume(): void;
  pause(): void;
  unref?(): void;
}

export interface SignalSource {
  on(event: "SIGINT", listener: () => void): unknown;
  off(event: "SIGINT", listener: () => void): unknown;
}

export interface StdinKeys {
  source: KeySource;
  /** True when the terminal was put into raw mode. */
  raw: boolean;
  dispose(): void;
}

/**
 * Read single key presses from stdin. Uses raw mode on a TTY; when piped,
 * reads characters as they arrive (send one character per key).
 */
export function createStdinKeys(stdin: StdinLike, signals?: SignalSource): StdinKeys {
  const handlers = new Set<(key: string) => void>();
  const raw = Boolean(stdin.isTTY && stdin.setRawMode);
  const dispatch = (chunk: string): void => {
    for (const character of chunk) {
      for (const handler of [...handlers]) handler(character);
    }
  };
  const onData = (chunk: string): void => dispatch(chunk);
  const onSignal = (): void => dispatch("\u0003");
  if (raw) stdin.setRawMode?.(true);
  stdin.setEncoding("utf8");
  stdin.on("data", onData);
  signals?.on("SIGINT", onSignal);
  stdin.resume();
  return {
    raw,
    source: {
      subscribe(handler) {
        handlers.add(handler);
        return () => {
          handlers.delete(handler);
        };
      },
    },
    dispose() {
      stdin.off("data", onData);
      signals?.off("SIGINT", onSignal);
      if (raw) stdin.setRawMode?.(false);
      stdin.pause();
      stdin.unref?.();
    },
  };
}
