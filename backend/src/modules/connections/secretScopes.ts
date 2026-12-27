import { BadRequestException } from '@nestjs/common';

/**
 * References to external secrets, and the scopes (allowed prefixes) that
 * limit them.
 *
 * Invariant: the resource Tower authorizes is exactly the resource it
 * requests. A reference is parsed once, strictly, for its provider; the
 * parsed form is the only thing allowsSecret accepts and the only thing
 * requests are made from. What cannot be read in exactly one way is refused,
 * never changed into something valid.
 */

/**
 * Variable types whose value refers to a secret read with a credential of a
 * connection: the path of a Vault secret, the id of an AWS secret, the name of
 * an Azure secret.
 */
export const SECRET_TYPES = ['Vault', 'AWS SM', 'AZURE keyVault'] as const;
export type SecretType = (typeof SECRET_TYPES)[number];

export const isSecretType = (type: unknown): type is SecretType =>
  SECRET_TYPES.includes(type as SecretType);

export interface VaultReference {
  readonly type: 'Vault';
  readonly reference: string;
  // All of them: those of the path, then the name of the value
  readonly segments: readonly string[];
  // The path after /v1/, each segment encoded
  readonly encodedPath: string;
  // The name of the value in the data of the secret
  readonly key: string;
}

export interface AwsReference {
  readonly type: 'AWS SM';
  readonly reference: string;
}

export interface AzureReference {
  readonly type: 'AZURE keyVault';
  readonly reference: string;
}

export type SecretReference = VaultReference | AwsReference | AzureReference;

const PROVIDERS: Record<SecretType, string> = {
  Vault: 'Vault',
  'AWS SM': 'AWS',
  'AZURE keyVault': 'Azure',
};

// Control and other invisible characters, and halves of surrogate pairs
const INVISIBLE = /[\p{C}\p{Zl}\p{Zp}]/u;

/**
 * Why a segment of a Vault path is refused, or undefined. Anything that a
 * URL parser, a proxy or Vault could read as something other than the text of
 * one segment: dots that climb, separators, and text already encoded.
 */
const vaultSegmentError = (segment: string) => {
  if (segment === '') {
    return 'it has an empty part: use single "/" between parts, and none at the start or the end';
  }
  if (segment === '.' || segment === '..') {
    return '"." and ".." are not allowed as parts of the path';
  }
  if (/[%\\?#]/.test(segment)) {
    return '"%", "\\", "?" and "#" are not allowed: write the path as it is in Vault, not encoded';
  }
  if (INVISIBLE.test(segment) || segment !== segment.trim()) {
    return 'it has control characters, or spaces around a part';
  }

  return undefined;
};

// https://docs.aws.amazon.com/secretsmanager/latest/apireference/API_CreateSecret.html
// and "!", in the names of secrets that AWS services manage (rds!db-...)
const AWS_NAME = /^[A-Za-z0-9/_+=.@!-]{1,512}$/;
const AWS_ARN =
  /^arn:aws[a-z-]*:secretsmanager:[a-z0-9-]+:\d{12}:secret:[A-Za-z0-9/_+=.@!-]{1,519}$/;
const AWS_ARN_PREFIX = /^arn:[A-Za-z0-9/_+=.@!:-]*$/;
const isArn = (value: string) => value.startsWith('arn:');

// https://learn.microsoft.com/azure/key-vault/general/about-keys-secrets-certificates
const AZURE_NAME = /^[A-Za-z0-9-]{1,127}$/;

const referenceError = (type: SecretType, value: unknown) => {
  if (typeof value !== 'string') {
    return 'it is not a text';
  }

  if (type === 'Vault') {
    const segments = value.split('/');
    return (
      segments.map(vaultSegmentError).find((el) => el) ??
      (segments.length < 2
        ? 'it needs the path of the secret, "/" and the name of the value'
        : undefined)
    );
  }

  if (type === 'AWS SM') {
    return AWS_NAME.test(value) || AWS_ARN.test(value)
      ? undefined
      : 'it is neither a name of a secret (letters, digits and /_+=.@!-) nor its ARN';
  }

  return AZURE_NAME.test(value)
    ? undefined
    : 'a name of a secret has only letters, digits and "-", at most 127';
};

/**
 * The only way to get a reference that can be authorized or requested.
 * Refused with 400 when it cannot be read in exactly one way. The message
 * does not repeat the value: it can be a secret typed in the wrong field.
 */
export const parseSecretReference = (
  type: SecretType,
  value: unknown,
  variable?: string,
): SecretReference => {
  const error = referenceError(type, value);
  if (error) {
    throw new BadRequestException(
      `${variable ? `Variable ${variable} has a reference` : 'A reference'} to a secret of ${PROVIDERS[type]} that is not valid: ${error}`,
    );
  }

  const reference = value as string;
  if (type === 'Vault') {
    const segments = reference.split('/');
    return Object.freeze({
      type,
      reference,
      segments: Object.freeze(segments),
      encodedPath: segments.slice(0, -1).map(encodeURIComponent).join('/'),
      key: segments[segments.length - 1],
    });
  }

  return Object.freeze({ type, reference });
};

/**
 * Why a scope is refused, or undefined
 */
const scopeError = (type: SecretType, scope: unknown) => {
  if (typeof scope !== 'string' || scope === '') {
    return 'it is empty';
  }
  if (type === 'Vault') {
    if (scope.includes('*')) {
      return '"*" is not a pattern here: a path allows everything below it';
    }
    return scope
      .replace(/\/$/, '')
      .split('/')
      .map(vaultSegmentError)
      .find((el) => el);
  }
  if (type === 'AWS SM') {
    return AWS_NAME.test(scope) || AWS_ARN_PREFIX.test(scope)
      ? undefined
      : 'it is not the beginning of a name of a secret (letters, digits and /_+=.@!-) or of an ARN';
  }

  return AZURE_NAME.test(scope)
    ? undefined
    : 'a name of a secret has only letters, digits and "-"';
};

const scopeAllows = (scope: unknown, secret: SecretReference): boolean => {
  // Saved before scopes were validated: it allows nothing
  if (typeof scope !== 'string' || scopeError(secret.type, scope)) {
    return false;
  }

  if (secret.type === 'Vault') {
    // Whole parts: "dev" does not allow "development". With "/" at the end,
    // only what is below it
    const below = scope.endsWith('/');
    const parts = scope.replace(/\/$/, '').split('/');
    return (
      secret.segments.length >= parts.length + (below ? 1 : 0) &&
      parts.every((part, i) => part === secret.segments[i])
    );
  }

  if (secret.type === 'AWS SM') {
    // Names and ARNs are different namespaces: a name that starts with "a"
    // must not allow every ARN
    return (
      isArn(scope) === isArn(secret.reference) &&
      secret.reference.startsWith(scope)
    );
  }

  // Key Vault does not distinguish the case of names
  return secret.reference.toLowerCase().startsWith(scope.toLowerCase());
};

/**
 * Whether a credential with these prefixes may read a secret. Without
 * prefixes, any secret its credential can read. Anything saved that is not a
 * list allows nothing.
 */
export const allowsSecret = (prefixes: unknown, secret: SecretReference) =>
  prefixes === undefined ||
  prefixes === null ||
  (Array.isArray(prefixes) &&
    (prefixes.length === 0 || prefixes.some((el) => scopeAllows(el, secret))));

/**
 * Prefixes as saved: trimmed, without duplicates. Undefined keeps what is
 * saved; anything but a list of valid prefixes is refused. An empty one is
 * too: a list with nothing else would mean any secret.
 */
export const prefixesOf = (type: SecretType, value: unknown, field: string) => {
  if (value === undefined) {
    return undefined;
  }

  if (
    value !== null &&
    (!Array.isArray(value) || value.some((el) => typeof el !== 'string'))
  ) {
    throw new BadRequestException(`${field} must be a list of strings`);
  }

  const prefixes = [
    ...new Set(((value ?? []) as string[]).map((el) => el.trim())),
  ];
  for (const prefix of prefixes) {
    const error = scopeError(type, prefix);
    if (error) {
      throw new BadRequestException(
        `${field} has a prefix that is not valid, "${prefix}": ${error}`,
      );
    }
  }

  return prefixes;
};

/**
 * The refusal of a reference outside the prefixes. Neither the reference,
 * which is the value of the variable, nor the prefixes are shown: errors are
 * logged and recorded.
 */
export const secretNotAllowed = (variable: string | undefined) =>
  new BadRequestException(
    `${variable ? `Variable ${variable} refers to a secret that` : 'The secret'} is not among the secrets allowed for this configuration`,
  );

/**
 * AWS or Azure did not give a secret. Their messages repeat the reference;
 * their error codes, such as ResourceNotFoundException, say enough.
 */
export const secretNotRead = (
  provider: 'AWS' | 'Azure',
  variable: string | undefined,
  e: any,
) => {
  const code = [e?.code, e?.name].find(
    (el) =>
      typeof el === 'string' &&
      el !== 'Error' &&
      /^[A-Za-z][A-Za-z0-9_]{2,60}$/.test(el),
  );
  return new BadRequestException(
    `${provider} did not return the secret${variable ? ` of the variable ${variable}` : ''}${code ? ` (${code})` : ''}`,
  );
};

/**
 * The URL of a Vault secret, or null when the address of the server is not
 * usable. The address is used as saved, so that paths of proxies keep
 * working. Checked after the URL is parsed: what is sent is what was
 * authorized.
 */
export const vaultSecretUrl = (
  server: string,
  secret: VaultReference,
): string | null => {
  let url: URL;
  try {
    url = new URL(server);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.search || url.hash) {
    return null;
  }

  const path = `${url.pathname.replace(/\/+$/, '')}/v1/${secret.encodedPath}`;
  url.pathname = path;

  return url.pathname === path && !url.search && !url.hash ? url.href : null;
};

/**
 * Whether a redirect of Vault may be followed, with the token: to the same
 * secret on the same server, or from http to https on the same host. A
 * redirect to another server would give it the token, even for the same
 * path; another path would read something that was not authorized.
 */
export const isSameVaultSecret = (
  from: string,
  to: string,
  secret: VaultReference,
) => {
  let source: URL;
  let target: URL;
  try {
    source = new URL(from);
    target = new URL(to);
  } catch {
    return false;
  }

  const sameServer =
    target.origin === source.origin ||
    (source.protocol === 'http:' &&
      target.protocol === 'https:' &&
      target.hostname === source.hostname);

  return (
    sameServer &&
    !target.search &&
    !target.hash &&
    [source.pathname, `/v1/${secret.encodedPath}`].includes(target.pathname)
  );
};
