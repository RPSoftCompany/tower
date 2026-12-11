import * as process from 'process';

/**
 * Public address of Tower, null if it is not configured.
 */
export const getBaseUrl = (): string | null => {
  const ssl = process.env.SSL_KEY_PATH && process.env.SSL_CERT_PATH;
  const host = process.env.OIDC_CALLBACK_HOST;
  const url =
    process.env.OIDC_CALLBACK_HOST_OVERWRITE ||
    (host && `${ssl ? 'https' : 'http'}://${host}`);

  return url ? url.replace(/\/+$/, '') : null;
};

/**
 * Address of the UI, which in development is a separate server.
 */
export const getUiUrl = () =>
  process.env.NODE_ENV === 'development'
    ? 'http://localhost:9000'
    : getBaseUrl();
