import { INestApplication, Logger } from '@nestjs/common';
import axios from 'axios';
import { createHash, randomBytes } from 'crypto';
import { Request, Response } from 'express';
import { decode, JwtPayload } from 'jsonwebtoken';
import * as process from 'process';
import { setSessionCookie } from '../../auth/sessionCookie';
import { getBaseUrl, getUiUrl } from './sso.urls';
import { SsoService } from './sso.service';
import { messageForLog } from '../../helpers/errorForLog';
import { tokenTtl } from '../../helpers/settings';

const logger = new Logger('SSO');

const COOKIE = 'tower_sso';
const TIMEOUT = 10000;

interface Account {
  // Never changes, unlike the username
  subject: string;
  username: string;
  // Is it allowed to log in
  allowed: boolean;
}

interface Provider {
  env: { id: string; secret: string; allowed: string };
  authorizeUrl: string;
  tokenUrl: string;
  params: Record<string, string>;
  /**
   * Returns the account of the user.
   */
  getAccount(
    tokens: any,
    allowed: string[],
    clientId: string,
  ): Promise<Account>;
}

const GITHUB_API = 'https://api.github.com';

const getGithub = (path: string, token: string) =>
  axios.get(`${GITHUB_API}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
    },
    timeout: TIMEOUT,
    maxRedirects: 0,
    // Organization which the user cannot see
    validateStatus: (status) => status === 200 || [403, 404].includes(status),
  });

export const providers: Record<string, Provider> = {
  google: {
    env: {
      id: 'SSO_GOOGLE_CLIENT_ID',
      secret: 'SSO_GOOGLE_CLIENT_SECRET',
      allowed: 'SSO_GOOGLE_ALLOWED_DOMAINS',
    },
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    params: { scope: 'openid email', prompt: 'select_account' },
    async getAccount(tokens, allowed, clientId) {
      // The signature does not need to be checked, the token comes directly from
      // Google (OpenID Connect Core 3.1.3.7)
      const claims = decode(tokens.id_token) as JwtPayload;

      if (
        !claims?.sub ||
        claims.aud !== clientId ||
        !['https://accounts.google.com', 'accounts.google.com'].includes(
          claims.iss,
        ) ||
        !(claims.exp > Date.now() / 1000)
      ) {
        throw new Error('Google returned an invalid ID token');
      }

      return {
        subject: `https://accounts.google.com|${claims.sub}`,
        username: `google:${String(claims.email).toLowerCase()}`,
        // hd is set only for accounts managed by a Google Workspace organization.
        // The domain of the email proves nothing
        allowed:
          typeof claims.email === 'string' &&
          claims.email_verified === true &&
          allowed.includes(String(claims.hd ?? '').toLowerCase()),
      };
    },
  },
  github: {
    env: {
      id: 'SSO_GITHUB_CLIENT_ID',
      secret: 'SSO_GITHUB_CLIENT_SECRET',
      allowed: 'SSO_GITHUB_ALLOWED_ORGANIZATIONS',
    },
    authorizeUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    params: { scope: 'read:org', prompt: 'select_account' },
    async getAccount(tokens, allowed) {
      const user = await getGithub('/user', tokens.access_token);

      if (!Number.isInteger(user.data?.id) || !user.data.login) {
        throw new Error('GitHub did not return the user');
      }

      const account = {
        subject: `https://github.com|${user.data.id}`,
        username: `github:${user.data.login.toLowerCase()}`,
        allowed: false,
      };

      for (const organization of allowed) {
        const membership = await getGithub(
          `/user/memberships/orgs/${encodeURIComponent(organization)}`,
          tokens.access_token,
        );

        // Not yet accepted invitations are pending
        if (membership.status === 200 && membership.data?.state === 'active') {
          account.allowed = true;
          break;
        }
      }

      return account;
    },
  },
};

const getAllowed = (provider: Provider) =>
  (process.env[provider.env.allowed] ?? '')
    .split(',')
    .map((el) => el.trim().toLowerCase())
    .filter((el) => el);

const isConfigured = (provider: Provider) =>
  !!(
    process.env[provider.env.id] &&
    process.env[provider.env.secret] &&
    getAllowed(provider).length > 0 &&
    getBaseUrl()
  );

export const getOAuthProviders = () =>
  Object.keys(providers).filter((name) => isConfigured(providers[name]));

const getCookie = (req: Request) =>
  new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)\\.([\\w-]+)(?:;|$)`).exec(
    req.headers.cookie ?? '',
  );

/**
 * Registers the login with Google and GitHub (authorization code flow with PKCE).
 * It has to be called before the static file serving is configured.
 */
export const setupOAuth = (app: INestApplication) => {
  for (const [name, provider] of Object.entries(providers)) {
    const { id, secret, allowed } = provider.env;

    if (!isConfigured(provider)) {
      if (process.env[id] || process.env[secret]) {
        logger.error(
          `Login with ${name} is disabled: ${id}, ${secret}, ${allowed} and OIDC_CALLBACK_HOST or OIDC_CALLBACK_HOST_OVERWRITE have to be set`,
        );
      }
      continue;
    }

    const baseUrl = getBaseUrl();
    const secure = baseUrl.startsWith('https://');
    const redirectUri = `${baseUrl}/sso/${name}/callback`;
    const cookieOptions = {
      httpOnly: true,
      // The provider is another website, so it cannot be strict
      sameSite: 'lax' as const,
      secure,
      path: `/sso/${name}`,
    };

    const login = (_req: Request, res: Response) => {
      const state = randomBytes(32).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');

      res.cookie(COOKIE, `${state}.${verifier}`, {
        ...cookieOptions,
        maxAge: 10 * 60 * 1000,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.redirect(
        `${provider.authorizeUrl}?${new URLSearchParams({
          ...provider.params,
          response_type: 'code',
          client_id: process.env[id],
          redirect_uri: redirectUri,
          state,
          code_challenge: createHash('sha256')
            .update(verifier)
            .digest('base64url'),
          code_challenge_method: 'S256',
        })}`,
      );
    };

    const callback = async (req: Request, res: Response) => {
      const ssoService = app.get(SsoService);
      const fail = (reason: string) =>
        res.redirect(`${getUiUrl()}/login?ssoError=${reason}`);
      let account: Account | undefined;

      const cookie = getCookie(req);
      res.clearCookie(COOKIE, cookieOptions);
      res.setHeader('Cache-Control', 'no-store');

      try {
        const { state, code, error } = req.query;

        // The login was not started in this browser
        if (!cookie || state !== cookie[1]) {
          return fail('failed');
        }

        if (error || typeof code !== 'string') {
          await ssoService.audit(name, {
            error: `Login failed: ${error ?? 'no code received'}`,
          });
          return fail(error === 'access_denied' ? 'cancelled' : 'failed');
        }

        const tokens = await axios.post(
          provider.tokenUrl,
          new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri,
            client_id: process.env[id],
            client_secret: process.env[secret],
            code_verifier: cookie[2],
          }),
          {
            headers: { Accept: 'application/json' },
            timeout: TIMEOUT,
            maxRedirects: 0,
          },
        );

        // GitHub responds with the status 200 also when it fails
        if (!tokens.data?.access_token) {
          throw new Error(`no token received: ${tokens.data?.error}`);
        }

        account = await provider.getAccount(
          tokens.data,
          getAllowed(provider),
          process.env[id],
        );

        if (!account.allowed) {
          await ssoService.audit(name, {
            username: account.username,
            error: 'This account is not allowed to log in',
          });
          return fail('notAllowed');
        }

        const { token, ttl, userId } = await ssoService.createSession(
          account.subject,
          account.username,
          tokenTtl(),
        );
        await ssoService.audit(name, { userId, username: account.username });

        setSessionCookie(res, token, ttl, secure);
        res.redirect(`${getUiUrl()}/sso/callback`);
      } catch (e) {
        // Only the message, the error contains also the client secret
        logger.error(`Login with ${name} failed: ${messageForLog(e)}`);
        // Only its class and code are saved, never its message
        await ssoService.audit(name, {
          username: account?.username,
          error: e,
        });
        fail('failed');
      }
    };

    app.getHttpAdapter().get(`/sso/${name}/login`, login);
    app.getHttpAdapter().get(`/sso/${name}/callback`, callback);
  }
};
