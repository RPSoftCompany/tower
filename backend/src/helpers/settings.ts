import type { LogLevel } from '@nestjs/common';

/**
 * Settings read from the environment, with the defaults that
 * backend/.env_template describes when a setting is not set.
 */

/** Seconds an access token is valid: TTL, 86400 (one day) when not set */
export const DEFAULT_TOKEN_TTL = 86400;

export const tokenTtl = (): number => {
  const text = process.env.TTL?.trim();
  if (!text) {
    return DEFAULT_TOKEN_TTL;
  }

  const seconds = Number(text);
  if (!Number.isInteger(seconds) || seconds <= 0) {
    throw new Error(`TTL must be a whole number of seconds, not "${text}"`);
  }

  return seconds;
};

/**
 * Headers searched for an access token besides Authorization:
 * TOKEN_HEADERS, a JSON array of names, none when not set
 */
export const tokenHeaders = (): string[] => {
  const text = process.env.TOKEN_HEADERS?.trim();
  if (!text) {
    return [];
  }

  let headers: unknown;
  try {
    headers = JSON.parse(text);
  } catch {
    headers = undefined;
  }

  if (
    !Array.isArray(headers) ||
    !headers.every((el) => typeof el === 'string' && el.trim() !== '')
  ) {
    throw new Error(
      'TOKEN_HEADERS must be a JSON array of header names, such as ["Authorization"]',
    );
  }

  return headers;
};

/**
 * Largest body of a request, in MiB: MAX_REQUEST_SIZE, 10 when not set.
 * Enough for a file of variables at the limit of an import (5 MiB), saved.
 */
export const DEFAULT_MAX_REQUEST_SIZE = 10;

export const maxRequestSize = (): number => {
  const text = process.env.MAX_REQUEST_SIZE?.trim();
  if (!text) {
    return DEFAULT_MAX_REQUEST_SIZE;
  }

  const mebibytes = Number(text);
  if (!Number.isFinite(mebibytes) || mebibytes <= 0) {
    throw new Error(
      `MAX_REQUEST_SIZE must be a positive number of MiB, not "${text}"`,
    );
  }

  return mebibytes;
};

/**
 * Seconds to read all secrets of a configuration from Vault, AWS and Azure:
 * SECRETS_TIMEOUT, 5 when not set
 */
export const DEFAULT_SECRETS_TIMEOUT = 5;

export const secretsTimeout = (): number => {
  const text = process.env.SECRETS_TIMEOUT?.trim();
  if (!text) {
    return DEFAULT_SECRETS_TIMEOUT;
  }

  const seconds = Number(text);
  // At most an hour: a timer of Node cannot be longer than 24 days
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 3600) {
    throw new Error(
      `SECRETS_TIMEOUT must be a positive number of seconds, at most 3600, not "${text}"`,
    );
  }

  return seconds;
};

/**
 * Days audit records are kept: AUDIT_TTL, undefined (kept indefinitely)
 * when not set
 */
export const auditTtlDays = (): number | undefined => {
  const text = process.env.AUDIT_TTL?.trim();
  if (!text) {
    return undefined;
  }

  const days = Number(text);
  if (!Number.isFinite(days) || days <= 0) {
    throw new Error(
      `AUDIT_TTL must be a positive number of days, not "${text}"`,
    );
  }

  return days;
};

/**
 * Levels written to the log: LOG_LEVEL, a JSON array of levels. NestJS hides
 * the levels that are not listed, so warnings have to be named.
 */
export const DEFAULT_LOG_LEVELS: LogLevel[] = ['log', 'warn', 'error'];

export const logLevels = (): LogLevel[] =>
  process.env.LOG_LEVEL
    ? JSON.parse(process.env.LOG_LEVEL)
    : DEFAULT_LOG_LEVELS;
