import { INestApplication } from '@nestjs/common';
import { createPublicKey } from 'crypto';
import { auth, ConfigParams } from 'express-openid-connect';
import * as fs from 'fs';
import * as process from 'process';
import { setSessionCookie } from '../../auth/sessionCookie';
import { setupOAuth } from './oauth';
import { SsoService } from './sso.service';
import { getBaseUrl, getUiUrl } from './sso.urls';

/**
 * Checks if all environment variables required by SSO are set.
 */
export const isSsoConfigured = () =>
  !!(
    process.env.OIDC_SECRET_PRIVATE_KEY &&
    process.env.OIDC_SECRET &&
    getBaseUrl() &&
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
  setupOAuth(app);

  if (!isSsoConfigured()) {
    return;
  }

  const baseURL = getBaseUrl();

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
      returnTo: `${getUiUrl()}/sso/callback`,
    }),
    // Called only with an ID token that was already verified
    afterCallback: async (req, res, session) => {
      const ssoService = app.get(SsoService);
      let login: Awaited<ReturnType<SsoService['login']>>;

      try {
        login = await ssoService.login(session.id_token);
      } catch (e) {
        await ssoService.audit('sso', { error: e.message });
        throw e;
      }

      const { token, ttl, userId } = login;
      await ssoService.audit('sso', { userId });

      setSessionCookie(res as any, token, ttl, baseURL.startsWith('https://'));

      // Tower uses its own tokens, the library does not need to keep a session
      return {} as any;
    },
  };

  app.getHttpAdapter().use('/sso', auth(config));
};
