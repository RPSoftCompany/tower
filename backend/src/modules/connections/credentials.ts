import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { decryptSecret, keysLoaded } from '../../crypto/keys';
import {
  credentialAad,
  encryptCredential,
  encryptVaultToken,
  tokenAad,
  UNREADABLE,
} from '../../crypto/secrets';
import { prefixesOf } from './secretScopes';

/**
 * Credentials of connections. They are write-only: responses never contain
 * them, only `<field>Configured`, true when one is saved.
 * A Vault token of a base value has `tokenConfigured` instead of `token`.
 *
 * In a request that changes a connection, a credential is:
 * - left out (undefined): the saved one stays,
 * - a string that is not empty: it replaces the saved one,
 * - null: the saved one is removed, where the connection can work without it.
 * An empty string is refused, it would be unclear which of these it means.
 */
export const SECRET_FIELDS: Record<string, string[]> = {
  LDAP: ['bindCredentials'],
  Vault: ['globalToken'],
  SCP: ['key', 'password'],
  AWSConnection: ['secretAccessKey'],
  AzureConnection: ['clientSecret'],
  KubernetesConnection: ['token'],
};

export const configuredField = (field: string) => `${field}Configured`;
export const stateField = (field: string) => `${field}State`;

// Whether a saved value can be decrypted; nothing is logged, since reads
// only say it (docs/cryptography-4.0.md, section 10)
const readable = (aad: Buffer, value: unknown) => {
  if (!keysLoaded()) {
    return true;
  }
  try {
    decryptSecret(aad, value);
    return true;
  } catch {
    return false;
  }
};

/**
 * A connection as the API returns it: without credentials.
 *
 * @param projected only some fields were read: a credential not read is not
 * reported as missing
 */
export const publicConnection = (connection: any, projected = false) => {
  if (!connection) {
    return connection;
  }

  const plain =
    typeof connection.toObject === 'function'
      ? connection.toObject()
      : { ...connection };

  // The fields that bind a credential are all there: its state can be told
  const complete = !projected;
  for (const field of SECRET_FIELDS[plain.system] ?? []) {
    if (field in plain || !projected) {
      plain[configuredField(field)] = !!plain[field];
    }
    if (
      complete &&
      plain[field] &&
      !readable(credentialAad(plain, field), plain[field])
    ) {
      plain[stateField(field)] = UNREADABLE;
    }
    delete plain[field];
  }

  if (Array.isArray(plain.tokens) && plain.system === 'Vault') {
    plain.tokens = plain.tokens.map(({ token, ...el }) => ({
      ...el,
      tokenConfigured: !!token,
      ...(complete &&
      token &&
      !readable(tokenAad(plain, { ...el, token }), token)
        ? { tokenState: UNREADABLE }
        : {}),
    }));
  }

  return plain;
};

const invalid = (field: string) =>
  new BadRequestException(
    `${field} must be a new value, null to remove it, or left out to keep the saved one`,
  );

const enterAgain = (what: string) =>
  new BadRequestException(
    `${what} is bound to the server or account it was saved for: enter it again`,
  );

/**
 * Applies a credential of a request to a connection being changed, with its
 * other fields already changed. A new value is encrypted; a saved one is kept
 * only while the connection still points where it did (moved: it does not).
 */
export const applySecret = (
  connection: any,
  values: any,
  field: string,
  moved: boolean,
) => {
  const value = values?.[field];

  if (value === undefined) {
    if (moved && connection.get(field)) {
      throw enterAgain(field);
    }
    return;
  }

  if (value === null) {
    connection.set(field, undefined);
    return;
  }

  if (typeof value !== 'string' || value === '') {
    throw invalid(field);
  }

  connection.set(field, encryptCredential(connection, field, value));
};

/**
 * A new connection, with a new identity and its credentials encrypted: empty
 * ones are not saved.
 */
export const secretsOfNew = (values: any) => {
  const result = { ...values, _id: new Types.ObjectId() };
  for (const field of SECRET_FIELDS[values?.system] ?? []) {
    if (result[field] === null || result[field] === '') {
      delete result[field];
    } else if (result[field] !== undefined) {
      if (typeof result[field] !== 'string') {
        throw invalid(field);
      }
      result[field] = encryptCredential(result, field, result[field]);
    }
  }

  return result;
};

/**
 * Vault tokens of base values, for a Vault connection with its other fields
 * already changed. A token left out keeps the one saved for the same base
 * value, unless the connection points to another server now (moved); a base
 * value left out of the list is removed with its token. New tokens are
 * encrypted.
 */
export const mergeVaultTokens = (
  connection: any,
  saved: any[],
  tokens: any,
  moved: boolean,
) => {
  if (!Array.isArray(tokens)) {
    throw new BadRequestException('tokens must be a list');
  }

  return tokens.map((el) => {
    const base = el?.base;
    const name = el?.name;
    if (!base || !name) {
      throw new BadRequestException('A Vault token needs a base and a name');
    }

    if (el.token === undefined) {
      const previous = (saved ?? []).find(
        (token) => token.base === base && token.name === name,
      );
      if (!previous?.token) {
        throw new BadRequestException(
          `No Vault token is saved for ${base} ${name}: send one`,
        );
      }
      if (moved) {
        throw enterAgain(`The Vault token for ${base} ${name}`);
      }

      return {
        base,
        name,
        token: previous.token,
        prefixes:
          prefixesOf('Vault', el.prefixes, 'prefixes') ??
          previous.prefixes ??
          [],
      };
    }

    if (typeof el.token !== 'string' || el.token === '') {
      throw invalid(`The Vault token for ${base} ${name}`);
    }

    return {
      base,
      name,
      token: encryptVaultToken(connection, { base, name, token: el.token }),
      prefixes: prefixesOf('Vault', el.prefixes, 'prefixes') ?? [],
    };
  });
};

/**
 * Removes the credentials given from a message.
 */
export const withoutSecrets = (message: string, secrets: unknown[]) => {
  let result = `${message ?? ''}`;
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length >= 4) {
      result = result.split(secret).join('***');
    }
  }

  return result;
};
