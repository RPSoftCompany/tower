import { Membership, identifier } from './membership';
import { BadRequestException } from '@nestjs/common';
import { createPublicKey, randomUUID } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import {
  CredentialTarget,
  publicCredentials,
  updateCredentials,
} from '../../crypto/settingsCredentials';
import { providers } from './oauth';
import { callbackUrl, getBaseUrl, route } from './sso.urls';
import { destination } from './trust';

export interface Configuration {
  name: string;
  membership?: Membership;
  usernameClaim?: string;
  algorithm?: 'RS256' | 'HS256';
  allowed?: string[];
  credentials: ReturnType<typeof updateCredentials>;
}
export interface Provider extends CredentialTarget {
  schemaVersion: 1;
  revision: number;
  securityRevision?: number;
  enabled: boolean;
  alias?: 'google' | 'github' | 'sso';
  configuration?: Configuration;
}

export function check(value: unknown): asserts value {
  if (!value) throw new BadRequestException();
}
export function fields(
  value: unknown,
  keys: string[],
): asserts value is Record<string, any> {
  check(
    value &&
      typeof value === 'object' &&
      Object.getPrototypeOf(value) === Object.prototype &&
      Object.keys(value).every((key) => keys.includes(key)),
  );
}
function required(value: unknown): string {
  check(
    typeof value === 'string' &&
      value.trim() &&
      value === value.trim() &&
      !/[\x00-\x1f]/.test(value),
  );
  return value;
}

export function newProvider(input: unknown): Provider {
  fields(input, ['type', 'issuer', 'clientId', 'tenantId']);
  const { type, tenantId } = input;
  const provider: Provider = {
    _id: randomUUID(),
    schemaVersion: 1,
    revision: 0,
    enabled: false,
    type,
    clientId: required(input.clientId),
    issuer: '',
  };
  check(type === 'entra' || tenantId === undefined);
  check(type === 'oidc' || input.issuer === undefined);
  switch (type) {
    case 'oidc':
      provider.issuer = required(input.issuer);
      check(!/[?#|]/.test(provider.issuer));
      try {
        destination(provider.issuer);
      } catch {
        throw new BadRequestException();
      }
      break;
    case 'entra':
      check(
        /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(required(tenantId)),
      );
      provider.tenantId = tenantId.toLowerCase();
      provider.issuer =
        'https://login.microsoftonline.com/' + provider.tenantId + '/v2.0';
      break;
    case 'google':
      provider.issuer = 'https://accounts.google.com';
      break;
    case 'github':
      provider.issuer = 'https://github.com';
      break;
    default:
      throw new BadRequestException();
  }
  return provider;
}

// A save replaces non-secret fields. Only omitted credentials carry over.
export function configuration(p: Provider, input: unknown): Configuration {
  const oidc = p.type === 'oidc';
  const social = p.type === 'google' || p.type === 'github';
  fields(input, [
    'name',
    'credentials',
    ...(!social ? ['membership'] : []),
    ...(social ? ['allowed'] : ['usernameClaim']),
    ...(oidc ? ['algorithm'] : []),
  ]);
  const changes = input.credentials === undefined ? {} : input.credentials;
  fields(
    changes,
    oidc ? ['clientSecret', 'transactionSecret'] : ['clientSecret'],
  );
  for (const secret of Object.values(changes))
    check(secret === null || (typeof secret === 'string' && secret.length > 0));
  if (changes.transactionSecret) check(changes.transactionSecret.length >= 32);
  const old = p.configuration;
  const result: Configuration = {
    name: required(input.name),
    credentials: updateCredentials(
      p,
      changes,
      old && { target: p, credentials: old.credentials },
    ),
  };
  // Old clients omit membership when editing unrelated fields. Only an explicit null disables it.
  if (input.membership === undefined) result.membership = old?.membership;
  else if (input.membership !== null) {
    const m = input.membership;
    fields(
      m,
      oidc ? ['source', 'policy', 'claim', 'scope'] : ['source', 'policy'],
    );
    check(m.policy === 'combined' || m.policy === 'externalOnly');
    if (oidc) {
      check(['token', 'userinfo'].includes(m.source) && identifier(m.claim));
      check(
        m.scope === undefined ||
          (identifier(m.scope) &&
            /^[A-Za-z0-9.:_/-]+$/.test(m.scope) &&
            m.scope !== 'offline_access'),
      );
    } else check(p.type === 'entra' && m.source === 'graph');
    result.membership = {
      source: m.source,
      policy: m.policy,
      claim: m.claim,
      scope: m.scope,
    };
  }
  if (social) {
    check(Array.isArray(input.allowed) && input.allowed.length);
    result.allowed = input.allowed.map((s: unknown) => {
      const value = required(s).toLowerCase();
      check(
        p.type === 'github'
          ? /^[a-z0-9-]+$/.test(value)
          : /^[a-z0-9.-]+$/.test(value),
      );
      return value;
    });
  } else {
    result.usernameClaim = required(input.usernameClaim);
    if (oidc) {
      check(['HS256', 'RS256'].includes(input.algorithm));
      result.algorithm = input.algorithm;
    }
  }
  return result;
}

export function complete(p: Provider, c: Configuration) {
  check(c && getBaseUrl());
  if (p.type === 'oidc') {
    destination(p.issuer);
    check(c.credentials.transactionSecret);
    if (c.algorithm === 'RS256' && c.membership?.source !== 'userinfo') return;
  }
  check(c.credentials.clientSecret);
}
const describe = (c?: Configuration) =>
  c && {
    name: c.name,
    membership: c.membership,
    allowed: c.allowed,
    usernameClaim: c.usernameClaim,
    algorithm: c.algorithm,
    ...publicCredentials(c.credentials),
  };
export const description = (p: Provider) => ({
  id: p._id,
  type: p.type,
  clientId: p.clientId,
  issuer: p.issuer,
  tenantId: p.tenantId,
  revision: p.revision,
  enabled: p.enabled,
  callbackUrl: callbackUrl(p),
  loginPath: route(p) + '/login',
  configuration: describe(p.configuration),
});

const oidcKeys = [
  'OIDC_SECRET_PRIVATE_KEY',
  'OIDC_SECRET',
  'OIDC_USERNAME_SOURCE_FIELD',
  'OIDC_CLIENT_ID',
  'OIDC_ISSUER_BASE_URL',
];
export const legacyKeys = [
  ...oidcKeys,
  ...Object.values(providers).flatMap((p) => Object.values(p.env)),
];

/**
 * Old deployment settings that cannot be imported. The message names the
 * settings and what is wrong, never a value, so that it can be logged.
 */
export class LegacySettingsError extends Error {}

const describeKeys = (keys: string[]) => {
  const set = keys.filter((k) => process.env[k]);
  const unset = keys.filter((k) => !process.env[k]);
  return `set: ${set.join(', ') || 'none'}; not set: ${unset.join(', ') || 'none'}`;
};

function importing<T>(name: string, keys: string[], work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof LegacySettingsError) throw error;
    const hint =
      error?.message === 'Untrusted identity provider destination'
        ? ' Its address must use https and, if private, be allowed by TOWER_IDP_TRUST.'
        : '';
    throw new LegacySettingsError(
      `The ${name} settings are incomplete or invalid (${describeKeys(keys)}).${hint}`,
    );
  }
}

export function legacyProviders() {
  const env = process.env;
  const result: Provider[] = [];
  const need = (value: unknown, problem: string) => {
    if (!value)
      throw new LegacySettingsError(`${problem} (${describeKeys(oidcKeys)}).`);
  };
  function add(p: Provider, alias: Provider['alias'], values: unknown) {
    p.alias = alias;
    p.configuration = configuration(p, values);
    complete(p, p.configuration);
    p.enabled = true;
    p.revision = 1;
    result.push(p);
  }
  if (oidcKeys.some((key) => env[key]))
    importing('OpenID Connect (OIDC_*)', oidcKeys, () => {
      need(env.OIDC_CLIENT_ID?.trim(), 'OIDC_CLIENT_ID is not set');
      need(env.OIDC_ISSUER_BASE_URL?.trim(), 'OIDC_ISSUER_BASE_URL is not set');
      let trusted = true;
      try {
        destination(env.OIDC_ISSUER_BASE_URL);
      } catch {
        trusted = false;
      }
      need(
        trusted,
        'OIDC_ISSUER_BASE_URL must be an https address without ?, # or |, and ' +
          'its origin must be listed in TOWER_IDP_TRUST, such as ' +
          '[{"origin": "https://id.example.com"}]',
      );
      let key = env.OIDC_SECRET_PRIVATE_KEY;
      need(
        key?.trim(),
        'OIDC_SECRET_PRIVATE_KEY is not set, but other OIDC_* settings are',
      );
      if (existsSync(key)) key = readFileSync(key, 'utf8');
      else
        need(
          !/^(?:\/|\.\.?\/|[a-z]:\\)/i.test(key) || key.includes('-----BEGIN'),
          'OIDC_SECRET_PRIVATE_KEY looks like a file path, but there is no such file',
        );
      need(key.trim(), 'OIDC_SECRET_PRIVATE_KEY names an empty file');
      let algorithm = 'HS256';
      try {
        createPublicKey(key);
        algorithm = 'RS256';
      } catch {
        need(
          !key.includes('-----BEGIN'),
          'OIDC_SECRET_PRIVATE_KEY holds a key that cannot be read',
        );
      }
      const p = newProvider({
        type: 'oidc',
        clientId: env.OIDC_CLIENT_ID,
        issuer: env.OIDC_ISSUER_BASE_URL,
      });
      add(p, 'sso', {
        name: 'SSO',
        usernameClaim: env.OIDC_USERNAME_SOURCE_FIELD,
        algorithm,
        credentials: {
          transactionSecret: env.OIDC_SECRET,
          ...(algorithm === 'HS256' ? { clientSecret: key } : {}),
        },
      });
    });
  for (const type of ['google', 'github'] as const) {
    const { id, secret, allowed } = providers[type].env;
    if (!env[id] && !env[secret] && !env[allowed]) continue;
    const name =
      type === 'google' ? 'Google (SSO_GOOGLE_*)' : 'GitHub (SSO_GITHUB_*)';
    importing(name, [id, secret, allowed], () =>
      add(newProvider({ type, clientId: env[id] }), type, {
        name: type === 'google' ? 'Google' : 'GitHub',
        allowed: required(env[allowed]?.trim())
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        credentials: { clientSecret: env[secret] },
      }),
    );
  }
  return result;
}

// The name and enabled toggle do not affect a provider exchange.
export function securitySettings(p: Provider) {
  const c = p.configuration;
  return JSON.stringify([
    p.type,
    p.clientId,
    p.tenantId,
    p.issuer,
    callbackUrl(p),
    c.allowed,
    c.usernameClaim,
    c.algorithm,
    c.membership
      ? [
          c.membership.policy,
          c.membership.source,
          c.membership.claim,
          c.membership.scope,
        ]
      : null,
  ]);
}
