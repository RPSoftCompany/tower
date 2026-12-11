import { INestApplication } from '@nestjs/common';
import { createPublicKey } from 'crypto';
import { auth, ConfigParams } from 'express-openid-connect';
import * as fs from 'fs';
import * as process from 'process';
import { SsoService } from './sso.service';

/**
 * Checks if all environment variables required by SSO are set.
 */
export const isSsoConfigured = () =>
  !!(
    process.env.OIDC_SECRET_PRIVATE_KEY &&
    process.env.OIDC_SECRET &&
    (process.env.OIDC_CALLBACK_HOST ||
      process.env.OIDC_CALLBACK_HOST_OVERWRITE) &&
    process.env.OIDC_CLIENT_ID &&
    process.env.OIDC_ISSUER_BASE_URL
  );

/**
 * OIDC_SECRET_PRIVATE_KEY is either the provider's public key or certificate,
 * or a shared secret. Asymmetric signatures are verified with the keys published
 * by the provider, so here the key only tells which algorithm is expected.
 */
const getSigningConfig = () => {
  let key = process.env.OIDC_SECRET_PRIVATE_KEY;
  if (fs.existsSync(key)) {
    key = fs.readFileSync(key).toString();
  }

  try {
    createPublicKey(key);
    return { idTokenSigningAlg: 'RS256' };
  } catch (e) {
    return { idTokenSigningAlg: 'HS256', clientSecret: key };
  }
};

/**
 * Registers the SSO middleware. It has to be called before the static file
 * serving is configured.
 */
export const setupSso = (app: INestApplication) => {
  if (!isSsoConfigured()) {
    return;
  }

  const ssl = process.env.SSL_KEY_PATH && process.env.SSL_CERT_PATH;
  const baseURL =
    process.env.OIDC_CALLBACK_HOST_OVERWRITE ||
    `${ssl ? 'https' : 'http'}://${process.env.OIDC_CALLBACK_HOST}`;

  const config: ConfigParams = {
    ...getSigningConfig(),
    authRequired: false,
    secret: process.env.OIDC_SECRET,
    baseURL,
    clientID: process.env.OIDC_CLIENT_ID,
    issuerBaseURL: process.env.OIDC_ISSUER_BASE_URL,
    routes: {
      // Only used to build the redirect URI. The middleware is mounted under /sso,
      // so the callback itself is handled by the SsoController
      callback: '/sso/callback',
    },
    // UI page opened after the login
    getLoginState: () => ({
      returnTo:
        process.env.NODE_ENV === 'development'
          ? 'http://localhost:9000/sso/callback'
          : `${baseURL.replace(/\/+$/, '')}/sso/callback`,
    }),
    // Called only with an ID token that was already verified
    afterCallback: async (req, res, session) => {
      const { token, ttl } = await app.get(SsoService).login(session.id_token);

      // Read and removed by the UI
      res.cookie('accessToken', token, {
        maxAge: Math.min(ttl, 60) * 1000,
        sameSite: 'lax',
        secure: baseURL.startsWith('https://'),
      });

      // Tower uses its own tokens, the library does not need to keep a session
      return {} as any;
    },
  };

  app.getHttpAdapter().use('/sso', auth(config));
};
