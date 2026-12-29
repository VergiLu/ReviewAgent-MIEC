export const REDACTED_VALUE = '[REDACTED]';

const EXACT_SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'cookie',
  'setcookie',
  'apikey',
  'secret',
  'text',
  'question',
  'content',
  'file',
]);

const SUBSTRING_SENSITIVE_TOKENS = [
  'password',
  'token',
  'secret',
  'apikey',
  'authorization',
  'cookie',
] as const;

const MAX_REDACTION_DEPTH = 10;

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[-_]/g, '');
}

function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key);
  if (EXACT_SENSITIVE_KEYS.has(normalized)) {
    return true;
  }

  return SUBSTRING_SENSITIVE_TOKENS.some((token) => normalized.includes(token));
}

function redactInternal(value: unknown, seen: WeakSet<object>, depth: number): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    if (/^bearer\s+\S+/i.test(value.trim())) {
      return REDACTED_VALUE;
    }
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return REDACTED_VALUE;
  }

  if (typeof value !== 'object') {
    return String(value);
  }

  if (seen.has(value)) {
    return '[Circular]';
  }

  if (depth >= MAX_REDACTION_DEPTH) {
    return '[MaxDepth]';
  }

  seen.add(value);
  try {
    if (value instanceof Error) {
      return {
        name: value.name,
        message: redactInternal(value.message, seen, depth + 1),
      };
    }

    if (Array.isArray(value)) {
      return value.map((item) => redactInternal(item, seen, depth + 1));
    }

    const redacted: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveKey(key)) {
        redacted[key] = REDACTED_VALUE;
      } else {
        redacted[key] = redactInternal(entryValue, seen, depth + 1);
      }
    }

    return redacted;
  } finally {
    seen.delete(value);
  }
}

export function redactForLog<T>(value: T): unknown {
  return redactInternal(value, new WeakSet<object>(), 0);
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  data?: unknown;
}

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface CreateLoggerOptions {
  silent?: boolean;
  sink?: (level: LogLevel, line: string) => void;
}

function defaultSink(level: LogLevel, line: string): void {
  if (level === 'warn' || level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const sink = options.sink ?? defaultSink;
  const silent = options.silent ?? process.env.NODE_ENV === 'test';

  const emit = (level: LogLevel, message: string, meta?: Record<string, unknown>): void => {
    if (silent) {
      return;
    }

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...(meta !== undefined ? { data: redactForLog(meta) } : {}),
    };

    sink(level, JSON.stringify(entry));
  };

  return {
    debug: (message, meta) => emit('debug', message, meta),
    info: (message, meta) => emit('info', message, meta),
    warn: (message, meta) => emit('warn', message, meta),
    error: (message, meta) => emit('error', message, meta),
  };
}

export const logger: Logger = createLogger();
