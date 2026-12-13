/**
 * Additional authenticated data (AAD): what an encrypted value is and where
 * it belongs. A value decrypts only with the same AAD it was encrypted with,
 * so it cannot be moved to another record, field or purpose.
 *
 * Encoding: UTF-8 of the JSON text of an array that starts with the version
 * label, followed by strings, integers and arrays only. JSON string escaping
 * makes it unambiguous: no value can forge a separator.
 */

export const AAD_VERSION = 'tower/aad/v1';

export type AadPart = string | number | AadPart[];

const check = (part: unknown): void => {
  if (typeof part === 'string') {
    return;
  }
  if (typeof part === 'number' && Number.isSafeInteger(part)) {
    return;
  }
  if (Array.isArray(part)) {
    part.forEach(check);
    return;
  }

  throw new TypeError('AAD may only contain strings, integers and arrays');
};

export const aadOf = (...parts: AadPart[]): Buffer => {
  parts.forEach(check);
  return Buffer.from(JSON.stringify([AAD_VERSION, ...parts]), 'utf8');
};

const byKey = (a: [string, string], b: [string, string]) =>
  a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;

/**
 * The combination of a configuration or a level of constant variables, from
 * its stored __metadata: [base, value] pairs sorted by base. A base without a
 * value is left out, so the depth is part of it.
 */
export const combinationOf = (metadata: unknown): Array<[string, string]> => {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new TypeError('The record has no combination of base values');
  }

  return Object.entries(metadata as Record<string, unknown>)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([base, value]) => [base, `${value}`] as [string, string])
    .sort(byKey);
};

export const configurationVariableAad = (metadata: unknown, name: string) =>
  aadOf('configuration-variable', combinationOf(metadata), `${name}`);

export const constantVariableAad = (metadata: unknown, name: string) =>
  aadOf('constant-variable', combinationOf(metadata), `${name}`);

export const connectionCredentialAad = (
  connectionId: string,
  system: string,
  field: string,
  target: AadPart[],
) => aadOf('connection-credential', connectionId, system, field, target);

export const vaultTokenAad = (
  connectionId: string,
  base: string,
  name: string,
  target: AadPart[],
) => aadOf('vault-token', connectionId, `${base}`, `${name}`, target);

export const hookHeaderAad = (
  hookId: string,
  hookObjectId: string,
  headerName: string,
  urlOrigin: string,
) =>
  aadOf(
    'hook-header',
    hookId,
    `${hookObjectId}`,
    `${headerName}`.trim().toLowerCase(),
    urlOrigin,
  );

export const keyringKeyAad = (
  keyId: string,
  purpose: string,
  algorithm: string,
  format: number,
  masterKeyId: string,
) => aadOf('keyring-key', keyId, purpose, algorithm, format, masterKeyId);
