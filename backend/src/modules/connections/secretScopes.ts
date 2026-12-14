import { BadRequestException } from '@nestjs/common';

/**
 * Variable types whose value refers to a secret read with a credential of a
 * connection: the path of a Vault secret, the id of an AWS secret, the name of
 * an Azure secret.
 */
export const SECRET_TYPES = ['Vault', 'AWS SM', 'AZURE keyVault'];

/**
 * Whether a credential with these prefixes may read the secret a variable
 * refers to. Without prefixes, any secret its credential can read, as before.
 */
export const allowsSecret = (prefixes: unknown, reference: string) =>
  !Array.isArray(prefixes) ||
  prefixes.length === 0 ||
  prefixes.some(
    (prefix) => typeof prefix === 'string' && reference.startsWith(prefix),
  );

/**
 * Prefixes as saved: trimmed, non-empty, without duplicates. Undefined keeps
 * what is saved; anything but a list of strings is refused.
 */
export const prefixesOf = (value: unknown, field: string) => {
  if (value === undefined) {
    return undefined;
  }

  if (
    value !== null &&
    (!Array.isArray(value) || value.some((el) => typeof el !== 'string'))
  ) {
    throw new BadRequestException(`${field} must be a list of strings`);
  }

  return [
    ...new Set(((value ?? []) as string[]).map((el) => el.trim())),
  ].filter((el) => el);
};

/**
 * The refusal of a reference outside the prefixes: the reference is the
 * user's own input, the prefixes are not shown.
 */
export const secretNotAllowed = (
  variable: string | undefined,
  reference: string,
) =>
  new BadRequestException(
    variable
      ? `Variable ${variable} refers to "${reference}", which is not among the secrets allowed for this configuration`
      : `The secret "${reference}" is not among the secrets allowed for this configuration`,
  );
