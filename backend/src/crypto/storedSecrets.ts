import { SECRET_FIELDS } from '../modules/connections/credentials';
import { hookContextOf } from '../modules/hooks/hookSecrets';
import { parseValue } from './envelope';
import { settingSecrets } from './settingsCredentials';
import {
  credentialAad,
  headerAad,
  tokenAad,
  variableAad,
  VariableKind,
} from './secrets';

/**
 * Every place a secret encrypted with the data key is stored, with the AAD
 * it is bound to (docs/cryptography-4.0.md, section 5.2). tower-keys reads
 * them to verify, to find which keys are used, and to re-encrypt them. A new
 * kind of stored secret must be added here.
 */

export interface StoredSecret {
  // Where it is in its document, for an update
  path: string;
  aad: Buffer;
  value: unknown;
  // What it is, for reports: never a value
  label: string;
}

export interface SecretCollection {
  name: string;
  // Only documents that can hold one
  filter: object;
  secretsOf: (doc: any) => StoredSecret[];
}

const variables =
  (kind: VariableKind) =>
  (doc: any): StoredSecret[] =>
    (Array.isArray(doc.variables) ? doc.variables : []).flatMap(
      (variable: any, index: number) =>
        variable?.type === 'password' &&
        variable.value !== undefined &&
        variable.value !== null
          ? [
              {
                path: `variables.${index}.value`,
                aad: variableAad(kind, doc.__metadata, variable.name),
                value: variable.value,
                label: `password ${JSON.stringify(`${variable.name}`)}`,
              },
            ]
          : [],
    );

const PASSWORDS = { 'variables.type': 'password' };

const connectionSecrets = (doc: any): StoredSecret[] => {
  const found: StoredSecret[] = [];
  for (const field of SECRET_FIELDS[doc.system] ?? []) {
    if (doc[field] !== undefined && doc[field] !== null && doc[field] !== '') {
      found.push({
        path: field,
        aad: credentialAad(doc, field),
        value: doc[field],
        label: `credential ${field}`,
      });
    }
  }
  if (doc.system === 'Vault' && Array.isArray(doc.tokens)) {
    doc.tokens.forEach((token: any, index: number) => {
      if (token?.token) {
        found.push({
          path: `tokens.${index}.token`,
          aad: tokenAad(doc, token),
          value: token.token,
          label: `Vault token ${JSON.stringify(`${token.base} ${token.name}`)}`,
        });
      }
    });
  }
  return found;
};

const hookSecrets = (doc: any): StoredSecret[] =>
  (Array.isArray(doc.hooks) ? doc.hooks : []).flatMap(
    (hookObject: any, index: number) =>
      (Array.isArray(hookObject?.headers) ? hookObject.headers : []).flatMap(
        (header: any, headerIndex: number) =>
          header?.sensitive === true && header.value
            ? [
                {
                  path: `hooks.${index}.headers.${headerIndex}.value`,
                  aad: headerAad(
                    hookContextOf(doc._id, hookObject),
                    header.name,
                  ),
                  value: header.value,
                  label: `header ${JSON.stringify(`${header.name}`)} of Hook ${hookObject._id}`,
                },
              ]
            : [],
      ),
  );

export const SECRET_COLLECTIONS: SecretCollection[] = [
  {
    name: 'configuration',
    filter: PASSWORDS,
    secretsOf: variables('configuration'),
  },
  {
    name: 'maxConfiguration',
    filter: PASSWORDS,
    secretsOf: variables('configuration'),
  },
  {
    name: 'constantVariable',
    filter: PASSWORDS,
    secretsOf: variables('constant'),
  },
  {
    name: 'maxConstantVariable',
    filter: PASSWORDS,
    secretsOf: variables('constant'),
  },
  { name: 'connection', filter: {}, secretsOf: connectionSecrets },
  { name: 'authenticationProvider', filter: {}, secretsOf: settingSecrets },
  {
    name: 'hook',
    filter: { 'hooks.headers.sensitive': true },
    secretsOf: hookSecrets,
  },
];

/**
 * The id of the key a stored value is encrypted with, or undefined when it
 * is not a value of the tv3 format.
 */
export const keyIdOf = (value: unknown): string | undefined => {
  try {
    return parseValue(value).keyId;
  } catch {
    return undefined;
  }
};
