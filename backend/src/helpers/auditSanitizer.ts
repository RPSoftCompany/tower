/**
 * Removes credentials and protected values from what the audit log records
 * and returns. Used when a record is saved and again whenever one is read, so
 * records saved before Tower 3.7, which stored requests as they came, are
 * never returned raw.
 */

/** Replaces a removed value */
export const REDACTED = '[REDACTED]';

/** What Tower 3.7 put in place of a removed value */
export const LEGACY_MASK = '***';

/** Version of these rules, recorded with each record saved by them */
export const SANITIZER_VERSION = 1;

// searchText is a variable's value, headers of hooks often contain tokens
export const SENSITIVE_NAME =
  /passw(or)?d|passphrase|secret|token|credential|authorization|cookie|session|(api|access|private)_?-?key|^key$|^headers$|^searchText$/i;

/** Types of variables whose values are not protected */
const PLAIN_TYPES = [
  'string',
  'number',
  'list',
  'text',
  'boolean',
  'Vault',
  'AWS SM',
  'AZURE keyVault',
];

const SECRET_WORD =
  '[\\w.-]*(?:passw(?:or)?d|passphrase|secret|token|credential|api[_-]?key|access[_-]?key|private[_-]?key|session[_-]?id)[\\w.-]*';

// Credentials as they appear in free text, such as an error message
const TEXT_RULES: Array<[RegExp, string]> = [
  [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
    REDACTED,
  ],
  [
    /\b(Bearer|Basic|Token|Negotiate)\s+[A-Za-z0-9._~+/=-]+/gi,
    `$1 ${REDACTED}`,
  ],
  [/\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]*)?/g, REDACTED],
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^/\s:@]+:[^/\s@]+@/gi, `$1${REDACTED}@`],
  [
    new RegExp(
      `(${SECRET_WORD})(["']?\\s*[:=]\\s*["']?)([^\\s"',;&}\\]]+)`,
      'gi',
    ),
    `$1$2${REDACTED}`,
  ],
  // Opaque strings long enough to be keys or tokens
  [
    /(?<![\w+=-])(?=[A-Za-z0-9+_=-]*\d)(?=[A-Za-z0-9+_=-]*[A-Za-z])[A-Za-z0-9+_-]{32,}={0,2}(?![\w+=-])/g,
    REDACTED,
  ],
];

/**
 * Historical paths that may hold a credential: they are left out of searches
 * and filters on the path, so matching cannot reveal what was removed.
 * MongoDB evaluates it, so it uses no lookbehind.
 */
export const SENSITIVE_PATH =
  /eyJ|[A-Za-z0-9+_=-]{32,}|passw|passphrase|secret|token|credential|session|bearer|private.?key|api.?key|access.?key|:\/\/[^/]*@/i;

export interface Sanitized<T> {
  value: T;
  /** Something was removed now */
  redacted: boolean;
  /** A value removed before the record was saved was found */
  masked: boolean;
}

/**
 * Removes credentials from free text.
 */
export const sanitizeText = (text: string): Sanitized<string> => {
  let value = text;

  for (const [pattern, replacement] of TEXT_RULES) {
    value = value.replace(pattern, replacement);
  }

  return { value, redacted: value !== text, masked: false };
};

interface State {
  redacted: boolean;
  masked: boolean;
}

const removed = (state: State, value: any) => {
  if (value === REDACTED || value === LEGACY_MASK) {
    state.masked = true;
  } else if (value !== undefined && value !== null && value !== '') {
    state.redacted = true;
  }

  return REDACTED;
};

const isVariable = (value: any) =>
  Object.prototype.hasOwnProperty.call(value, 'value') &&
  (Object.prototype.hasOwnProperty.call(value, 'type') ||
    Object.prototype.hasOwnProperty.call(value, 'name'));

const redact = (value: any, state: State, name = ''): any => {
  if (value === null || value === undefined || typeof value === 'boolean') {
    return value;
  }

  if (SENSITIVE_NAME.test(name)) {
    return removed(state, value);
  }

  if (Array.isArray(value)) {
    return value.map((el) => redact(el, state));
  }

  if (typeof value === 'object') {
    // A configuration or constant variable: its value is kept only when its
    // type is known not to be protected
    const secretVariable =
      isVariable(value) &&
      (!PLAIN_TYPES.includes(value.type) ||
        SENSITIVE_NAME.test(`${value.name}`));

    return Object.fromEntries(
      Object.entries(value).map(([key, el]) => [
        key,
        secretVariable && key === 'value'
          ? removed(state, el)
          : redact(el, state, key),
      ]),
    );
  }

  if (typeof value === 'string') {
    // For example, the filter query parameter
    if (/^\s*[{[]/.test(value)) {
      try {
        return JSON.stringify(redact(JSON.parse(value), state));
      } catch (e) {
        // Looks like JSON but is not: it cannot be checked
        return removed(state, value);
      }
    }

    const text = sanitizeText(value);
    state.redacted ||= text.redacted;

    return text.value;
  }

  return value;
};

/**
 * Removes credentials and protected values from a parsed request part.
 */
export const sanitizeValue = (value: any): Sanitized<any> => {
  const state = { redacted: false, masked: false };

  return { value: redact(value, state), ...state };
};

/** A request part or error as the audit log returns it */
export type AuditPayload =
  | { state: 'notRecorded' }
  | { state: 'empty' }
  | {
      state: 'withheld';
      /** unparseable: not in a form that can be checked */
      reason: 'unparseable' | 'unsupported';
    }
  | {
      state: 'recorded';
      format: 'json' | 'text';
      text: string;
      /**
       * Values were removed before the record was saved: true or false when
       * the record says so, or a removed value was found; null when unknown
       */
      redactedBeforeSaving: boolean | null;
      /** Values were removed now, as the record was read */
      redactedOnReading: boolean;
    };

const recorded = (
  format: 'json' | 'text',
  sanitized: Sanitized<string>,
  savedRedaction: boolean | undefined,
): AuditPayload => ({
  state: 'recorded',
  format,
  text: sanitized.value,
  redactedBeforeSaving:
    savedRedaction !== undefined
      ? savedRedaction || sanitized.masked
      : sanitized.masked || null,
  redactedOnReading: sanitized.redacted,
});

const isEmptyJson = (value: any) =>
  value === null ||
  (Array.isArray(value) && value.length === 0) ||
  (typeof value === 'object' && Object.keys(value).length === 0);

/**
 * A stored request body or query, serialized as JSON, ready to be returned.
 * What cannot be parsed is withheld: it cannot be checked.
 *
 * @param stored The stored value
 * @param savedRedaction Whether values were removed before saving, if the
 *  record says; undefined for records saved before Tower 4.0
 */
export const payloadOf = (
  stored: unknown,
  savedRedaction?: boolean,
): AuditPayload => {
  if (stored === undefined || stored === null) {
    return { state: 'notRecorded' };
  }

  if (typeof stored !== 'string') {
    return { state: 'withheld', reason: 'unsupported' };
  }

  if (stored.trim() === '') {
    return { state: 'empty' };
  }

  let parsed: any;

  try {
    parsed = JSON.parse(stored);
  } catch (e) {
    return { state: 'withheld', reason: 'unparseable' };
  }

  if (isEmptyJson(parsed)) {
    return { state: 'empty' };
  }

  const sanitized = sanitizeValue(parsed);

  return recorded(
    'json',
    {
      ...sanitized,
      value: JSON.stringify(sanitized.value, null, 2),
    },
    savedRedaction,
  );
};

/**
 * A stored error description, ready to be returned. JSON is sanitized as
 * JSON; text by the patterns of credentials.
 */
export const errorOf = (
  stored: unknown,
  savedRedaction?: boolean,
): AuditPayload => {
  if (stored === undefined || stored === null || stored === '') {
    return { state: 'notRecorded' };
  }

  if (typeof stored !== 'string') {
    return { state: 'withheld', reason: 'unsupported' };
  }

  if (/^\s*[{[]/.test(stored)) {
    const payload = payloadOf(stored, savedRedaction);

    return payload.state === 'empty' ? { state: 'notRecorded' } : payload;
  }

  return recorded('text', sanitizeText(stored), savedRedaction);
};

/**
 * A request path without the credentials it may hold.
 */
export const pathOf = (stored: unknown) =>
  typeof stored === 'string' ? sanitizeText(stored).value : REDACTED;

/**
 * Serializes a request part for saving, without the secrets it contains.
 */
export const serializeForAudit = (
  value: any,
): Sanitized<string | undefined> => {
  if (value === undefined || value === null || value === '') {
    return { value: undefined, redacted: false, masked: false };
  }

  const sanitized = sanitizeValue(value);

  return { ...sanitized, value: JSON.stringify(sanitized.value) };
};

/**
 * An error description for saving, without the secrets it contains.
 */
export const errorForAudit = (error: any): Sanitized<string | undefined> => {
  if (error === undefined || error === null || error === '') {
    return { value: undefined, redacted: false, masked: false };
  }

  if (typeof error === 'object') {
    return serializeForAudit(error);
  }

  const text = `${error}`;

  if (/^\s*[{[]/.test(text)) {
    try {
      return serializeForAudit(JSON.parse(text));
    } catch (e) {
      return { value: REDACTED, redacted: true, masked: false };
    }
  }

  return sanitizeText(text);
};
