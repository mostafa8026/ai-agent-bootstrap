import { ConsoleLogger, LogLevel } from '@nestjs/common';
import { promises as fs } from 'fs';
import { dirname, join } from 'path';

type FileLoggerOptions = {
  logFilePath?: string;
  logLevels?: LogLevel[];
};

export class FileLogger extends ConsoleLogger {
  private readonly logFilePath: string;
  private readonly ensureDirPromise: Promise<void>;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(context?: string, options: FileLoggerOptions = {}) {
    super(context, { logLevels: options.logLevels });
    const envPath =
      options.logFilePath ??
      process.env.BACKEND_LOG_FILE ??
      process.env.LOG_FILE_PATH;
    this.logFilePath =
      (envPath && envPath.trim()) ||
      join(process.cwd(), 'logs', 'backend.log');
    this.ensureDirPromise = fs
      .mkdir(dirname(this.logFilePath), { recursive: true })
      .then(() => undefined)
      .catch(() => undefined);
  }

  log(message: unknown, context?: string) {
    super.log(message, context);
    this.enqueueWrite('LOG', message, context);
  }

  error(message: unknown, trace?: string, context?: string) {
    super.error(message, trace, context);
    this.enqueueWrite('ERROR', message, context, trace);
  }

  warn(message: unknown, context?: string) {
    super.warn(message, context);
    this.enqueueWrite('WARN', message, context);
  }

  debug(message: unknown, context?: string) {
    super.debug(message, context);
    this.enqueueWrite('DEBUG', message, context);
  }

  verbose(message: unknown, context?: string) {
    super.verbose(message, context);
    this.enqueueWrite('VERBOSE', message, context);
  }

  private enqueueWrite(
    level: string,
    message: unknown,
    context?: string,
    trace?: string
  ) {
    const line = this.formatLine(level, message, context, trace);
    this.writeQueue = this.writeQueue
      .then(() => this.ensureDirPromise)
      .then(() => fs.appendFile(this.logFilePath, line))
      .catch(() => undefined);
  }

  private formatLine(
    level: string,
    message: unknown,
    context?: string,
    trace?: string
  ): string {
    const timestamp = new Date().toISOString();
    const label = context ?? this.context ?? 'Nest';
    const payload = this.formatPayload(message);
    let line = `[${timestamp}] [${level}] [${label}] ${payload}\n`;
    if (trace) {
      line += `${trace}\n`;
    }
    return line;
  }

  private formatPayload(value: unknown): string {
    if (value instanceof Error) {
      return value.message || value.toString();
    }
    if (typeof value === 'string') {
      return value;
    }
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
}
