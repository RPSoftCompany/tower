import { HttpException } from '@nestjs/common';
import { sanitizeText } from './auditSanitizer';

/**
 * An error as the server log shows it: class, code, and the message without
 * the credentials free text can hold (sanitizeText). An unexpected error
 * also has its stack, without the message line. The error object itself is
 * never logged: it can carry requests, headers or the values that failed.
 */
export const errorForLog = (error: unknown): string => {
  if (!(error instanceof Error)) {
    const type =
      error === null || error === undefined ? `${error}` : typeof error;
    return `Error (${type}): ${
      typeof error === 'string' ? sanitizeText(error).value : 'not shown'
    }`;
  }

  const e = error as Error & { code?: unknown };
  const code =
    typeof e.code === 'string' || typeof e.code === 'number'
      ? ` [${e.code}]`
      : '';
  const text = `${e.constructor?.name ?? 'Error'}${code}: ${
    sanitizeText(`${e.message ?? ''}`).value
  }`;

  // Answers to the request (4xx): the message says enough
  if (error instanceof HttpException && error.getStatus() < 500) {
    return text;
  }

  // Frames only: the first lines of a stack repeat the message
  const frames = `${e.stack ?? ''}`
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .join('\n');
  return frames ? `${text}\n${frames}` : text;
};

/**
 * Only the message of an error, for a line of the log that says what failed
 */
export const messageForLog = (error: unknown): string =>
  sanitizeText(`${error instanceof Error ? error.message : (error ?? '')}`)
    .value;
