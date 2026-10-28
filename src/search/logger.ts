/**
 * Minimal logging abstraction for the `search` module.
 *
 * Defaults to `console`, but host applications can swap in their own
 * implementation (e.g. to route into a structured logger, or suppress
 * output entirely) via `setLogger`.
 */
export interface Logger {
  warn(message: string): void;
  error(message: string): void;
}

const consoleLogger: Logger = {
  warn: (message) => console.warn(message),
  error: (message) => console.error(message),
};

let activeLogger: Logger = consoleLogger;

/** Replace the logger used by this module (e.g. to silence or redirect output). */
export function setLogger(logger: Logger): void {
  activeLogger = logger;
}

/** Restore the default `console`-backed logger. */
export function resetLogger(): void {
  activeLogger = consoleLogger;
}

export function getLogger(): Logger {
  return activeLogger;
}
