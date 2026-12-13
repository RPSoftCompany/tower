import { BadRequestException } from '@nestjs/common';
import { prefixesOf } from './secretScopes';

/**
 * Credentials of connections. They are write-only: responses never contain
 * them, only `<field>Configured`, true when one is saved and can be decrypted.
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

  for (const field of SECRET_FIELDS[plain.system] ?? []) {
    if (field in plain || !projected) {
      plain[configuredField(field)] = !!plain[field];
    }
    delete plain[field];
  }

  if (Array.isArray(plain.tokens) && plain.system === 'Vault') {
    plain.tokens = plain.tokens.map(({ token, ...el }) => ({
      ...el,
      tokenConfigured: !!token,
    }));
  }

  return plain;
};

const invalid = (field: string) =>
  new BadRequestException(
    `${field} must be a new value, null to remove it, or left out to keep the saved one`,
  );

/**
 * Applies a credential of a request to a connection being changed.
 */
export const applySecret = (connection: any, values: any, field: string) => {
  const value = values?.[field];

  if (value === undefined) {
    return;
  }

  if (value === null) {
    connection.set(field, undefined);
    return;
  }

  if (typeof value !== 'string' || value === '') {
    throw invalid(field);
  }

  connection.set(field, value);
};

/**
 * Credentials of a new connection: empty ones are not saved.
 */
export const secretsOfNew = (values: any) => {
  const result = { ...values };
  for (const field of SECRET_FIELDS[values?.system] ?? []) {
    if (result[field] === null || result[field] === '') {
      delete result[field];
    } else if (
      result[field] !== undefined &&
      typeof result[field] !== 'string'
    ) {
      throw invalid(field);
    }
  }
  delete result._id;

  return result;
};

/**
 * Vault tokens of base values. A token left out keeps the one saved for the
 * same base value; a base value left out of the list is removed with its
 * token.
 */
export const mergeVaultTokens = (saved: any[], tokens: any) => {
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

      return {
        base,
        name,
        token: previous.token,
        prefixes:
          prefixesOf(el.prefixes, 'prefixes') ?? previous.prefixes ?? [],
      };
    }

    if (typeof el.token !== 'string' || el.token === '') {
      throw invalid(`The Vault token for ${base} ${name}`);
    }

    return {
      base,
      name,
      token: el.token,
      prefixes: prefixesOf(el.prefixes, 'prefixes') ?? [],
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
