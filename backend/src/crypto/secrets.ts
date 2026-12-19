import { BadRequestException, Logger } from '@nestjs/common';
import {
  AadPart,
  configurationVariableAad,
  connectionCredentialAad,
  constantVariableAad,
  hookHeaderAad,
  vaultTokenAad,
} from './aad';
import { DecryptionError, InvalidSecretError } from './envelope';
import { decryptSecret, encryptSecret } from './keys';

/**
 * The secrets Tower stores, each encrypted with the AAD of its context
 * (docs/cryptography-4.0.md, section 5). Values are encrypted where plaintext
 * enters and decrypted where it is used; nothing guesses whether a value is
 * encrypted.
 */

const logger = new Logger('Secrets');

// A password that cannot be decrypted, as a variable shows it
export const UNREADABLE = 'unreadable';

/**
 * A secret that cannot be decrypted is needed: nothing is served, delivered
 * or sent instead of it.
 */
export class UnreadableSecretError extends Error {
  constructor(what: string) {
    super(`${what} cannot be decrypted`);
    this.name = 'UnreadableSecretError';
  }
}

/**
 * What a delivery or Hook stopped by such a secret records; the log says
 * which secret (docs/cryptography-4.0.md, section 10).
 */
export const UNREADABLE_SECRET = 'a secret could not be decrypted';

// Test instrumentation only: counts configuration/constant password
// decryptions without recording values, names, ciphertext, or key material.
let passwordDecryptionCount = 0;
export const resetPasswordDecryptionCount = () => {
  passwordDecryptionCount = 0;
};
export const getPasswordDecryptionCount = () => passwordDecryptionCount;
export const recordPasswordDecryption = () => {
  passwordDecryptionCount++;
};

const badSecret = (e: unknown, what: string) =>
  e instanceof InvalidSecretError
    ? new BadRequestException(`${what}: ${e.message}`)
    : e;

//====================================================
// Password variables of configurations and constants
//====================================================

export type VariableKind = 'configuration' | 'constant';

export const variableAad = (
  kind: VariableKind,
  metadata: unknown,
  name: string,
) =>
  kind === 'configuration'
    ? configurationVariableAad(metadata, name)
    : constantVariableAad(metadata, name);

/**
 * Encrypts the password variables of a record about to be saved. An empty
 * password is encrypted like any other; a missing one is empty.
 */
export const encryptVariables = (
  kind: VariableKind,
  metadata: unknown,
  variables: any[],
) => {
  for (const variable of variables ?? []) {
    if (variable?.type !== 'password') {
      continue;
    }
    if (variable.valueState === UNREADABLE) {
      throw new BadRequestException(
        `Password ${variable.name} cannot be decrypted: enter a new value`,
      );
    }
    try {
      variable.value = encryptSecret(
        variableAad(kind, metadata, variable.name),
        variable.value ?? '',
      );
    } catch (e) {
      throw badSecret(e, `Password ${variable.name}`);
    }
    delete variable.valueState;
  }
};

/** Decrypt one password only; the caller must authorize the record first. */
export const decryptPasswordVariable = (
  kind: VariableKind,
  doc: any,
  name: string,
) => {
  const variable = (doc?.variables ?? []).find(
    (el: any) => el?.type === 'password' && el.name === name,
  );
  if (!variable || variable.valueState === UNREADABLE) {
    return doc;
  }
  try {
    recordPasswordDecryption();
    variable.value = decryptSecret(
      variableAad(kind, doc.__metadata, variable.name),
      variable.value,
    );
  } catch (e) {
    variable.value = null;
    variable.valueState = UNREADABLE;
    logger.error(
      `Password ${JSON.stringify(`${variable.name}`)} of ${kind}${
        doc._id ? ` ${doc._id}` : ''
      } cannot be decrypted (${e instanceof DecryptionError ? e.reason : (e?.name ?? 'error')})`,
    );
  }
  return doc;
};

/**
 * Decrypts the password variables of a stored record. A password that cannot
 * be decrypted has no value and the state `unreadable`.
 */
export const decryptVariables = (kind: VariableKind, doc: any) => {
  if (!Array.isArray(doc?.variables)) {
    return doc;
  }

  for (const variable of doc.variables) {
    if (variable?.type !== 'password' || variable.valueState === UNREADABLE) {
      continue;
    }
    try {
      recordPasswordDecryption();
      variable.value = decryptSecret(
        variableAad(kind, doc.__metadata, variable.name),
        variable.value,
      );
    } catch (e) {
      variable.value = null;
      variable.valueState = UNREADABLE;
      logger.error(
        `Password ${JSON.stringify(`${variable.name}`)} of ${kind}${
          doc._id ? ` ${doc._id}` : ''
        } cannot be decrypted (${
          e instanceof DecryptionError ? e.reason : (e?.name ?? 'error')
        })`,
      );
    }
  }

  return doc;
};

/**
 * Decrypt configuration passwords that survived constant-variable
 * resolution. A forced constant may replace a stored configuration value,
 * in which case that overwritten password is not needed by the operation.
 */
export const decryptEffectiveConfigurationPasswords = (
  original: any,
  effective: any,
) => {
  for (const variable of original?.variables ?? []) {
    if (variable?.type !== 'password' || typeof variable.value !== 'string') {
      continue;
    }
    const resolved = (effective?.variables ?? []).find(
      (candidate: any) => candidate?.name === variable.name,
    );
    if (resolved?.value === variable.value) {
      decryptPasswordVariable('configuration', effective, variable.name);
    }
  }
  return effective;
};

/**
 * Refuses variables with a password that cannot be decrypted.
 */
export const assertReadable = (variables: any[]) => {
  const unreadable = (variables ?? []).find(
    (el) => el?.valueState === UNREADABLE,
  );
  if (unreadable) {
    throw new UnreadableSecretError(`Password ${unreadable.name}`);
  }
};

//====================================================
// Credentials of connections
//====================================================

const originOf = (url: unknown) => {
  try {
    return new URL(`${url}`).origin;
  } catch {
    return `${url ?? ''}`;
  }
};

/**
 * Where a connection's credentials are sent: they are bound to it, so that
 * they cannot be sent anywhere else without being entered again.
 */
export const connectionTarget = (connection: any): AadPart[] => {
  switch (connection?.system) {
    case 'LDAP':
      return [originOf(connection.url), `${connection.bindDN ?? ''}`];
    case 'Vault':
    case 'KubernetesConnection':
      return [originOf(connection.url)];
    case 'SCP':
      return [
        `${connection.host ?? ''}`,
        `${connection.port ?? 22}`,
        `${connection.username ?? ''}`,
      ];
    // Sent only to the fixed endpoints of the providers (AWS signs requests
    // without sending the secret): bound to the connection alone
    case 'AWSConnection':
    case 'AzureConnection':
      return [];
    default:
      throw new TypeError('Unknown connection type');
  }
};

export const credentialAad = (connection: any, field: string) =>
  connectionCredentialAad(
    `${connection._id}`,
    connection.system,
    field,
    connectionTarget(connection),
  );

export const encryptCredential = (
  connection: any,
  field: string,
  value: unknown,
) => {
  try {
    return encryptSecret(credentialAad(connection, field), value);
  } catch (e) {
    throw badSecret(e, field);
  }
};

/**
 * The plaintext of a saved credential, or undefined when none is saved.
 */
export const decryptCredential = (connection: any, field: string) => {
  const value = connection?.[field];
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  try {
    return decryptSecret(credentialAad(connection, field), value);
  } catch (e) {
    logger.error(
      `Credential ${field} of connection ${connection._id} cannot be decrypted (${
        e instanceof DecryptionError ? e.reason : (e?.name ?? 'error')
      })`,
    );
    throw new UnreadableSecretError(`Credential ${field} of the connection`);
  }
};

export const tokenAad = (connection: any, token: any) =>
  vaultTokenAad(
    `${connection._id}`,
    token.base,
    token.name,
    connectionTarget(connection),
  );

export const encryptVaultToken = (connection: any, token: any) => {
  try {
    return encryptSecret(tokenAad(connection, token), token.token);
  } catch (e) {
    throw badSecret(e, `The Vault token for ${token.base} ${token.name}`);
  }
};

export const decryptVaultToken = (connection: any, token: any) => {
  if (!token?.token) {
    return undefined;
  }
  try {
    return decryptSecret(tokenAad(connection, token), token.token);
  } catch (e) {
    logger.error(
      `The Vault token for ${JSON.stringify(`${token.base} ${token.name}`)} cannot be decrypted (${
        e instanceof DecryptionError ? e.reason : (e?.name ?? 'error')
      })`,
    );
    throw new UnreadableSecretError('The Vault token');
  }
};

//====================================================
// Sensitive headers of Hooks
//====================================================

export interface HookContext {
  hookId: string;
  hookObjectId: string;
  url: string;
}

export const headerAad = (context: HookContext, name: string) =>
  hookHeaderAad(
    `${context.hookId}`,
    `${context.hookObjectId}`,
    name,
    originOf(context.url),
  );

export const encryptHeader = (
  context: HookContext,
  name: string,
  value: unknown,
) => {
  try {
    return encryptSecret(headerAad(context, name), value);
  } catch (e) {
    throw badSecret(e, `Header ${name}`);
  }
};

export const decryptHeader = (context: HookContext, header: any) => {
  try {
    return decryptSecret(headerAad(context, header.name), header.value);
  } catch (e) {
    logger.error(
      `Header ${JSON.stringify(`${header.name}`)} of Hook ${context.hookObjectId} cannot be decrypted (${
        e instanceof DecryptionError ? e.reason : (e?.name ?? 'error')
      })`,
    );
    throw new UnreadableSecretError(`Header ${header.name}`);
  }
};

/**
 * Fields to read: with the combination of the record when its variables are
 * read, since passwords are decrypted with it.
 */
export const withCombination = <T>(fields: T): T =>
  Array.isArray(fields) &&
  fields.includes('variables') &&
  !fields.includes('__metadata')
    ? ([...fields, '__metadata'] as T)
    : fields;
