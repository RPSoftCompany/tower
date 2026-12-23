import { Logger } from '@nestjs/common';
import { errorForLog } from './errorForLog';

const pendingTasks = new Set<Promise<void>>();

/** Waits for scheduled work to finish before its owning test module closes. */
export const waitForBackgroundTasks = async () => {
  while (pendingTasks.size > 0) {
    await Promise.all([...pendingTasks]);
  }
};

/**
 * Runs a function after the current request. Errors are only logged, because an
 * unhandled rejection would stop the whole process.
 */
export const runInBackground = (logger: Logger, fn: () => Promise<any>) => {
  const run = async () => {
    try {
      await fn();
    } catch (e) {
      logger.error(errorForLog(e));
    }
  };

  if (process.env.NODE_ENV !== 'test') {
    setTimeout(() => void run(), 100);
    return;
  }

  const task = new Promise<void>((resolve) => {
    setTimeout(async () => {
      await run();
      pendingTasks.delete(task);
      resolve();
    }, 100);
  });
  pendingTasks.add(task);
};
