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
