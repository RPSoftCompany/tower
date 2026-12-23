import { aadOf } from './aad';
import { encryptSecret, decryptSecret } from './keys';
import type { StoredSecret } from './storedSecrets';

const fields = ['clientSecret', 'transactionSecret'] as const;
type Field = (typeof fields)[number];
export interface CredentialTarget {
  _id: string;
  type: 'oidc' | 'entra' | 'google' | 'github';
  issuer: string;
  tenantId?: string;
  clientId: string;
}
type Credentials = Partial<Record<Field, string>>;

export function settingCredentialAad(target: CredentialTarget, field: Field) {
  return aadOf(
    'authentication-credential',
    target._id,
    target.type,
    target.issuer,
    target.tenantId ?? '',
    target.clientId,
    field,
  );
}

// Undefined keeps a value only under the same authenticated context.
// Domain validation decides whether a cleared field is allowed when enabled.
export function updateCredentials(
  target: CredentialTarget,
  changes: Partial<Record<Field, string | null>>,
  saved?: { target: CredentialTarget; credentials: Credentials },
): Credentials {
  if (
    !changes ||
    typeof changes !== 'object' ||
    Object.getPrototypeOf(changes) !== Object.prototype ||
    Object.keys(changes).some((key) => !fields.some((name) => name === key))
  )
    throw new TypeError('Invalid credential fields');
  const result: Credentials = {};
  for (const field of fields) {
    const value = changes[field];
    if (value === null) continue;
    if (value === undefined) {
      const previous = saved?.credentials[field];
      if (previous !== undefined) {
        if (
          !settingCredentialAad(target, field).equals(
            settingCredentialAad(saved.target, field),
          )
        )
          throw new TypeError('Credential target changed');
        result[field] = previous;
      }
    } else {
      if (typeof value !== 'string' || value.length === 0)
        throw new TypeError('Invalid credential value');
      result[field] = encryptSecret(settingCredentialAad(target, field), value);
    }
  }
  return result;
}

export const publicCredentials = (value: Credentials) => ({
  clientSecretConfigured: !!value.clientSecret,
  transactionSecretConfigured: !!value.transactionSecret,
});

export const readCredential = (
  target: CredentialTarget,
  credentials: Credentials,
  field: Field,
) => decryptSecret(settingCredentialAad(target, field), credentials[field]);

export function settingSecrets(
  doc: CredentialTarget & { configuration?: { credentials?: Credentials } },
): StoredSecret[] {
  const credentials = doc.configuration?.credentials;
  if (!credentials) return [];
  return fields
    .filter((field) => credentials[field] !== undefined)
    .map((field) => ({
      path: 'configuration.credentials.' + field,
      label: 'provider credential ' + field,
      aad: settingCredentialAad(doc, field),
      value: credentials[field],
    }));
}
