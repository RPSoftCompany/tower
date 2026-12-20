export function origin(value: string, local = false) {
  const url = new URL(value);
  if (
    !/^https?:\/\/[^/?#@\\\s*]+\/?$/.test(value) ||
    (url.protocol !== 'https:' &&
      !(local && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  ) {
    throw new Error('Invalid origin');
  }
  return url.origin;
}

export const getBaseUrl = (): string | null => {
  const ssl = process.env.SSL_KEY_PATH && process.env.SSL_CERT_PATH;
  const host = process.env.OIDC_CALLBACK_HOST;
  const legacy =
    process.env.OIDC_CALLBACK_HOST_OVERWRITE ||
    (host && `${ssl ? 'https' : 'http'}://${host}`);
  const configured = process.env.TOWER_PUBLIC_URL;
  const base = configured === undefined ? null : origin(configured, true);
  if (!legacy) return base;
  const previous = legacy.replace(/\/+$/, '');
  // Never silently change an existing registration, including an explicit port.
  if (base && base !== previous)
    throw new Error('Conflicting Tower callback origins');
  if (
    new URL(previous).origin === 'null' ||
    !/^https?:\/\/[^/?#@\\\s*]+$/.test(previous)
  )
    throw new Error('Invalid legacy origin');
  return previous;
};

export const getUiUrl = () =>
  process.env.NODE_ENV === 'development'
    ? 'http://localhost:9000'
    : getBaseUrl();

export function route(provider: { _id: string; alias?: string }) {
  return provider.alias === 'sso'
    ? '/sso'
    : '/sso/' + (provider.alias || provider._id);
}
export const callbackUrl = (p: Parameters<typeof route>[0]) =>
  getBaseUrl() ? getBaseUrl() + route(p) + '/callback' : null;
