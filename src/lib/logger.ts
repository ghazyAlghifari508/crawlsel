type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_RANK: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const REDACTED = "[REDACTED]";

const SENSITIVE_KEY =
  /(?:secret|token|password|passwd|api[-_]?key|authorization|cookie|credential|private[-_]?key|session)/i;

/** Values that look like credentials even under innocuous keys. */
const SENSITIVE_VALUE_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = [
  { pattern: /(bearer\s+)[a-z0-9._~+/=-]{12,}/gi, replacement: "$1[REDACTED]" },
  {
    // Base64-ish blobs only when they mix letters, digits and both cases, so
    // ordinary long identifiers and hashes are not mangled.
    pattern: /\b(?=[A-Za-z0-9+/=_-]*\d)(?=[A-Za-z0-9+/=_-]*[A-Z])[A-Za-z0-9+/=_-]{40,}\b/g,
    replacement: REDACTED,
  },
  { pattern: /postgres(?:ql)?:\/\/[^\s"']+/gi, replacement: REDACTED },
  { pattern: /https?:\/\/[^/\s"']+:[^@\s"']+@/gi, replacement: REDACTED },
];

interface LoggerContext {
  [key: string]: unknown;
}

export interface Logger {
  debug(message: string, context?: LoggerContext): void;
  info(message: string, context?: LoggerContext): void;
  warn(message: string, context?: LoggerContext): void;
  error(message: string, context?: LoggerContext): void;
  child(bindings: LoggerContext): Logger;
}

export interface LoggerOptions {
  level?: LogLevel;
  bindings?: LoggerContext;
  /** Test seam; defaults to JSON lines on stdout. */
  sink?: (line: string) => void;
  now?: () => Date;
}

const MAX_DEPTH = 5;
const MAX_ARRAY = 25;
const MAX_STRING = 2_000;

function redactString(value: string): string {
  let result = value;
  for (const { pattern, replacement } of SENSITIVE_VALUE_PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  return result.length > MAX_STRING ? `${result.slice(0, MAX_STRING)}…` : result;
}

export function redactContext(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (depth > MAX_DEPTH) return "[Truncated]";
  if (typeof value === "string") return redactString(value);
  if (value === null || typeof value !== "object") {
    return typeof value === "bigint" ? value.toString() : value;
  }
  if (seen.has(value)) return "[Circular]";
  seen.add(value);
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY).map((entry) => redactContext(entry, depth + 1, seen));
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
      ...(value.stack ? { stack: redactString(value.stack) } : {}),
    };
  }
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Map) {
    return redactContext(Object.fromEntries(value), depth, seen);
  }
  if (value instanceof Set) {
    return [...value].slice(0, MAX_ARRAY).map((entry) => redactContext(entry, depth + 1, seen));
  }
  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
    output[key] = SENSITIVE_KEY.test(key) ? REDACTED : redactContext(entry, depth + 1, seen);
  }
  return output;
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const level = options.level ?? "info";
  const sink = options.sink ?? ((line: string) => process.stdout.write(`${line}\n`));
  const now = options.now ?? (() => new Date());
  const minimum = LEVEL_RANK[level];

  const build = (bindings: LoggerContext): Logger => {
    const emit =
      (entryLevel: LogLevel) =>
      (message: string, context: LoggerContext = {}): void => {
        if (LEVEL_RANK[entryLevel] < minimum) return;
        const record = {
          ...(redactContext({ ...bindings, ...context }) as Record<string, unknown>),
          timestamp: now().toISOString(),
          level: entryLevel,
          message: redactString(message),
        };
        try {
          sink(JSON.stringify(record));
        } catch {
          sink(
            JSON.stringify({
              timestamp: now().toISOString(),
              level: entryLevel,
              message,
              logSerializationError: true,
            }),
          );
        }
      };
    return {
      debug: emit("debug"),
      info: emit("info"),
      warn: emit("warn"),
      error: emit("error"),
      child: (childBindings) => build({ ...bindings, ...childBindings }),
    };
  };

  return build(options.bindings ?? {});
}
