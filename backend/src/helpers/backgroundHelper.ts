import { Logger } from '@nestjs/common';

/**
 * Runs a function after the current request. Errors are only logged, because an
 * unhandled rejection would stop the whole process.
 */
export const runInBackground = (logger: Logger, fn: () => Promise<any>) => {
  setTimeout(async () => {
    try {
      await fn();
    } catch (e) {
      logger.error(e);
    }
  }, 100);
};
