import { BadRequestException } from '@nestjs/common';
import {
  decryptHeader,
  encryptHeader,
  HookContext,
} from '../../crypto/secrets';

/**
 * Sensitive values of Hooks.
 *
 * Headers: a sensitive header's value is encrypted when saved, bound to the
 * Hook and the origin of its URL, used only to call the Hook, and never
 * returned: responses have `valueConfigured`
 * instead. Authentication headers are always sensitive. In a change, a
 * sensitive header without a value keeps the saved one, unless the URL is
 * now on another origin, where it would be sent to an endpoint it was never
 * meant for. A sensitive header becomes ordinary only with a new value.
 *
 * Payloads: `payload` of a Hook is `nonSensitive` (the default): variables of
 * sensitive types are left out; or `all`: they are sent, passwords decrypted.
 */

export type PayloadPolicy = 'nonSensitive' | 'all';
export const PAYLOAD_POLICIES: PayloadPolicy[] = ['nonSensitive', 'all'];

// Variables whose value is a secret, or refers to one
export const SENSITIVE_TYPES = [
  'password',
  'Vault',
  'AWS SM',
  'AZURE keyVault',
];

// Compared in lower case
export const AUTH_HEADERS = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'x-api-key',
  'api-key',
  'apikey',
  'x-auth-token',
  'x-access-token',
  'x-amz-security-token',
  'private-token',
];

export const isAuthHeader = (name: string) =>
  AUTH_HEADERS.includes(`${name}`.trim().toLowerCase());

const originOf = (url: unknown) => {
  try {
    return new URL(`${url}`).origin;
  } catch {
    return `${url}`;
  }
};

const sameName = (a: string, b: string) =>
  `${a}`.trim().toLowerCase() === `${b}`.trim().toLowerCase();

/**
 * What the sensitive headers of a Hook are bound to.
 */
export const hookContextOf = (
  hookId: unknown,
  hookObject: any,
): HookContext => ({
  hookId: `${hookId}`,
  hookObjectId: `${hookObject?._id}`,
  url: `${hookObject?.url ?? ''}`,
});

/**
 * The headers of a Hook as saved, from those sent and those saved before.
 */
export const mergeHeaders = (
  sent: unknown,
  context: HookContext,
  previous?: { url?: string; headers?: any[] },
) => {
  const url = context.url;
  if (!Array.isArray(sent)) {
    throw new BadRequestException('headers must be a list');
  }

  const moved = !!previous && originOf(previous.url) !== originOf(url);

  return sent.map((header: any) => {
    const name = typeof header?.name === 'string' ? header.name.trim() : '';
    if (!name) {
      throw new BadRequestException('A header needs a name');
    }
    if (header.value !== undefined && typeof header.value !== 'string') {
      throw new BadRequestException(
        `The value of header ${name} must be a text`,
      );
    }

    const sensitive = header.sensitive === true || isAuthHeader(name);
    const saved = (previous?.headers ?? []).find((el) =>
      sameName(el.name, name),
    );

    if (sensitive) {
      if (header.value) {
        return {
          name,
          sensitive,
          value: encryptHeader(context, name, header.value),
        };
      }
      if (header.value === '') {
        throw new BadRequestException(`Enter a value for header ${name}`);
      }
      if (!saved?.value) {
        throw new BadRequestException(`Enter a value for header ${name}`);
      }
      if (moved) {
        throw new BadRequestException(
          `The URL is on another server now: enter the value of header ${name} again`,
        );
      }
      return {
        name,
        sensitive,
        // An ordinary header becoming sensitive is encrypted now
        value:
          saved.sensitive === false
            ? encryptHeader(context, name, saved.value)
            : saved.value,
      };
    }

    if (header.value === undefined) {
      throw new BadRequestException(
        saved?.sensitive
          ? `Header ${name} was sensitive: enter its value to make it ordinary`
          : `Enter a value for header ${name}`,
      );
    }
    return { name, sensitive, value: header.value };
  });
};

/**
 * A Hook as responses show it: without the values of sensitive headers.
 */
export const publicHookObject = (hook: any) => {
  const plain = typeof hook?.toObject === 'function' ? hook.toObject() : hook;
  if (!plain) {
    return plain;
  }

  return {
    ...plain,
    payload: plain.payload ?? 'nonSensitive',
    headers: (plain.headers ?? []).map((header: any) =>
      header.sensitive === false
        ? { name: header.name, value: header.value, sensitive: false }
        : {
            name: header.name,
            sensitive: true,
            valueConfigured: !!header.value,
          },
    ),
  };
};

export const publicHook = (hook: any) => {
  const plain = typeof hook?.toObject === 'function' ? hook.toObject() : hook;
  return plain
    ? { ...plain, hooks: (plain.hooks ?? []).map(publicHookObject) }
    : plain;
};

/**
 * Headers to call a Hook with. A sensitive header that cannot be decrypted
 * stops the call.
 */
export const requestHeaders = (headers: any[], context: HookContext) => {
  const result: Record<string, string> = {};
  for (const header of headers ?? []) {
    result[header.name] =
      header.sensitive === false
        ? header.value
        : decryptHeader(context, header);
  }
  return result;
};

/**
 * Values of sensitive headers, to be removed from errors.
 */
export const secretsOf = (headers: any[], context: HookContext) =>
  (headers ?? [])
    .filter((el) => el.sensitive !== false && el.value)
    .map((el) => {
      try {
        return decryptHeader(context, el);
      } catch {
        return undefined;
      }
    })
    .filter((el) => el);

/**
 * The data a Hook's template is rendered with, by its payload policy.
 * Passwords have to be decrypted already.
 */
export const payloadOf = (data: any, policy: PayloadPolicy | undefined) => {
  const result: any = {};
  for (const key in data ?? {}) {
    if (key !== '_id' && key !== 'variables') {
      result[key] = data[key];
    }
  }

  // As the saved document gives it
  if (data?._id !== undefined && result.id === undefined) {
    result.id = `${data._id}`;
  }

  if (Array.isArray(data?.variables)) {
    result.variables = data.variables
      .filter(
        (el: any) => policy === 'all' || !SENSITIVE_TYPES.includes(el?.type),
      )
      .map((el: any) => ({ ...el }));
  }

  return result;
};

/**
 * Hooks saved before 4.0.0: every header becomes sensitive, its value
 * encrypted, and the payload has no sensitive values.
 */
export const migratedHookObject = (hook: any, hookId: unknown) => {
  let changed = false;
  const result = { ...hook };
  if (!PAYLOAD_POLICIES.includes(result.payload)) {
    result.payload = 'nonSensitive';
    changed = true;
  }
  result.headers = (hook.headers ?? []).map((header: any) => {
    if (typeof header.sensitive === 'boolean') {
      return header;
    }
    changed = true;
    return {
      name: header.name,
      sensitive: true,
      value: header.value
        ? encryptHeader(hookContextOf(hookId, hook), header.name, header.value)
        : header.value,
    };
  });
  return changed ? result : null;
};
