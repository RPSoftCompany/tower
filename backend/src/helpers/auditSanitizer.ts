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
/**
 * 2: errors are recorded as a structured summary (redaction.errorFormat)
 */
export const SANITIZER_VERSION = 2;

// searchText and text (Find variable) may be a variable's value, headers of
// hooks often contain tokens
export const SENSITIVE_NAME =
  /passw(or)?d|passphrase|secret|token|credential|authorization|cookie|session|(api|access|private)_?-?key|^key$|^headers$|^searchText$|^text$/i;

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
  '(?:passw(?:or)?d|passphrase|secret|token|credential|api[_-]?key|access[_-]?key|private[_-]?key|session[_-]?id)';

// Credentials as they appear in free text, such as an error message.
//
// Each rule takes time in proportion to the length of the text. A match tried
// at every position of a long run of characters reads the rest of the run
// each time: a request of 100 KB, which an unauthenticated client can send,
// kept the server busy for seconds (test/auditSanitizer.spec.ts). So a rule is
// tried only where its run starts (the lookbehind): the part of a match in
// the run always ends where the run ends, so what follows the run decides,
// and only the first place in the run where a match can start matters. A
// lookahead finds it, and is not tried again: (?=(...))\1 is not backtracked.
const TEXT_RULES: Array<[RegExp, string]> = [
  [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
    REDACTED,
  ],
  [
    /\b(Bearer|Basic|Token|Negotiate)\s+[A-Za-z0-9._~+/=-]+/gi,
    `$1 ${REDACTED}`,
  ],
  [
    /(?<![A-Za-z0-9_-])(?=([A-Za-z0-9_-]*?)\beyJ)\1eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]*)?/g,
    `$1${REDACTED}`,
  ],
  [
    /(?<![a-z0-9+.-])(?=([a-z0-9+.-]*?)\b[a-z])\1([a-z][a-z0-9+.-]*:\/\/)[^/\s:@]+:[^/\s@]+@/gi,
    `$1$2${REDACTED}@`,
  ],
  // A name with one of the words, then = or :, then the value. The lookahead
  // finds the word once; the name is then the whole run
  [
    new RegExp(
      `(?<![\\w.-])(?=[\\w.-]*?${SECRET_WORD})([\\w.-]+)(["']?\\s*[:=]\\s*["']?)([^\\s"',;&}\\]]+)`,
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
      /**
       * unparseable: not in a form that can be checked; historical: an error
       * description saved as free text, which cannot be checked reliably;
       * omitted: the error message was not recorded, nothing else was
       */
      reason: 'unparseable' | 'unsupported' | 'historical' | 'omitted';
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
 * An error description saved as a structured summary, from Tower 4.0
 */
export const STRUCTURED_ERROR = 'structured';

/**
 * A stored error description, ready to be returned. Only structured summaries
 * are disclosed, and of them only the permitted fields: free text saved
 * before them may hold secrets in forms no pattern finds, so it is withheld.
 *
 * @param stored The stored value
 * @param redaction The redaction metadata of the record, if any
 */
export const errorOf = (
  stored: unknown,
  redaction?: { errorFormat?: string; errorDescription?: boolean },
): AuditPayload => {
  if (stored === undefined || stored === null || stored === '') {
    return { state: 'notRecorded' };
  }

  if (redaction?.errorFormat !== STRUCTURED_ERROR) {
    return { state: 'withheld', reason: 'historical' };
  }

  if (typeof stored !== 'string') {
    return { state: 'withheld', reason: 'unsupported' };
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(stored);
  } catch (e) {
    return { state: 'withheld', reason: 'unparseable' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { state: 'withheld', reason: 'unsupported' };
  }

  const summary = errorSummaryOf(parsed);
  const dropped = Object.keys(parsed).length !== Object.keys(summary).length;
  const omitted = redaction.errorDescription === true;

  if (Object.keys(summary).length === 0) {
    return omitted || dropped
      ? { state: 'withheld', reason: 'omitted' }
      : { state: 'notRecorded' };
  }

  return {
    state: 'recorded',
    format: 'json',
    text: JSON.stringify(summary, null, 2),
    redactedBeforeSaving: omitted,
    redactedOnReading: dropped,
  };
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

//====================================================
// Errors: a structured summary, never arbitrary text
//====================================================

/**
 * Messages written in Tower's code as literals (of exceptions and of the
 * bad() helper of the audit log), and the defaults of the HTTP
 * exceptions: they contain no data of a request. Only these are recorded; any
 * other message, which may hold whatever an error carried, is not.
 * test/auditErrors.spec.ts checks the list against the sources.
 */
export const PERMITTED_ERROR_MESSAGES: ReadonlySet<string> = new Set([
  // Defaults of the HTTP exceptions
  'Bad Request',
  'Unauthorized',
  'Forbidden',
  'Forbidden resource',
  'Not Found',
  'Conflict',
  'Payload Too Large',
  'Too Many Requests',
  'Internal server error',
  'Internal Server Error',
  'Bad Gateway',
  'Service Unavailable',
  'Gateway Timeout',
  // Sign-in
  'This account is not allowed to log in',
  // Thrown by Tower
  'A Vault token needs a base and a name',
  'A header needs a name',
  'A record with these values already exists',
  'At least one base model has to be used',
  'Audit event not found',
  "Can't delete this connection",
  'Configuration validation failed. No comment provided',
  'Connection not provided',
  'Database is not available',
  'Tower is stopping',
  'Invalid base model',
  'Invalid connection details',
  'Invalid connection type',
  'Invalid date parameter',
  'Invalid filter',
  'Invalid hook object id',
  'Invalid regular expression',
  'Invalid search scope',
  'Unknown search target',
  'Unknown matching mode',
  'Unknown variable type',
  'Enter what to search for',
  'The search text is too long',
  'Enter the password to find',
  'The password contains characters that cannot be stored',
  'Passwords cannot be searched until an administrator rebuilds the password index',
  'Invalid role name',
  'Invalid system id',
  'Invalid user',
  'Invalid username or password',
  'There is no password of that name',
  'The password cannot be decrypted',
  'The password must be at most 1024 bytes of valid text',
  'Invalid value for type list',
  'Model filter is mandatory',
  'No configuration has these base values',
  'Not found',
  'SSO email is not verified',
  'SSO is not configured',
  'SSO username is missing, check OIDC_USERNAME_SOURCE_FIELD',
  'The Vault tokens are bound to the server they were saved for: enter them again',
  'These constant variables apply to configurations you are not allowed to access. Nothing was saved.',
  'This destination does not apply to the configuration',
  'This path cannot be opened: it does not exist, or you cannot see it.',
  'Too many failed logins, try again later',
  'Tower was not initialized correctly',
  'User blocked',
  'User is temporary blocked',
  'Username is already used by another account',
  'Values of bases must be strings',
  'Version has to be a number',
  'basedOnVersion is required: the latest version the change is based on, 0 when there is none',
  'bases is required',
  'destinationKey must be a string',
  'headers must be a list',
  'kind must be all, configuration or constants',
  'kind must be configuration or constants',
  'path must be a list of { base, value }',
  'tokens must be a list',
  'url is required',
  // Parameters of the audit log
  'Directions of order must be 1 or -1',
  'The filter is nested too deeply',
  'The value of $elemMatch is not valid',
  'The value of $not is not valid',
  'The value of $options is not valid',
  'entity must be at most 100 characters',
  'fields must be an object',
  'from must not be after to',
  'order must be an object or "field ASC|DESC"',
  'order must be asc or desc',
  'outcome must be success or failure',
  'statusCode must be a code such as 404, a family such as 4xx, or unknown',
  'user must be the id of a user, or none',
  'where must be an object',
]);

/** The recorded summary of an error */
export interface AuditErrorSummary {
  /** The class of the error, such as NotFoundException or MongoServerError */
  type?: string;
  /** A numeric code, or a code such as ECONNREFUSED */
  code?: number | string;
  /** Only a permitted message */
  message?: string;
}

const ERROR_TYPE = /^[A-Z][A-Za-z0-9]{0,63}$/;
const ERROR_CODE = /^[A-Z][A-Z0-9_]{1,39}$/;

const typeOk = (type: unknown): type is string =>
  typeof type === 'string' &&
  ERROR_TYPE.test(type) &&
  type !== 'Object' &&
  type !== 'String';

const codeOk = (code: unknown): code is number | string =>
  (typeof code === 'number' && Number.isInteger(code)) ||
  (typeof code === 'string' && ERROR_CODE.test(code));

const messageOk = (message: unknown): message is string =>
  typeof message === 'string' && PERMITTED_ERROR_MESSAGES.has(message);

/** The permitted fields of a summary; anything else is dropped */
const errorSummaryOf = (value: any): AuditErrorSummary => ({
  ...(typeOk(value.type) ? { type: value.type } : {}),
  ...(codeOk(value.code) ? { code: value.code } : {}),
  ...(messageOk(value.message) ? { message: value.message } : {}),
});

/**
 * An error for saving: its class, its code and its message only when the
 * message is permitted. Arbitrary messages are not saved, as no pattern can
 * tell reliably whether they hold a secret.
 *
 * @param error An error, or the message of one
 * @returns The summary as JSON, and whether a message was left out
 */
export const errorForAudit = (
  error: unknown,
): { value: string | undefined; omitted: boolean } => {
  if (error === undefined || error === null || error === '') {
    return { value: undefined, omitted: false };
  }

  const candidate: Record<string, unknown> = {};
  let message: unknown;

  if (typeof error === 'object') {
    const e = error as any;
    candidate.type = e.constructor?.name;
    candidate.code = e.code;
    // An HTTP exception answers with its response; validation answers a list
    message =
      typeof e.response === 'string'
        ? e.response
        : (e.response?.message ?? e.message);
  } else {
    message = `${error}`;
  }

  candidate.message = message;
  const summary = errorSummaryOf(candidate);
  const omitted =
    message !== undefined && message !== '' && summary.message === undefined;

  return { value: JSON.stringify(summary), omitted };
};
