import axios from 'axios';
import { decode, JwtPayload } from 'jsonwebtoken';
import { transport } from './trust';
import { readCredential } from '../../crypto/settingsCredentials';
import type { Configuration, Provider as Registration } from './provider';

export interface Account {
  // Never changes, unlike the username
  subject: string;
  username: string;
  // Is it allowed to log in
  allowed: boolean;
  ttl?: number;
  matched?: string[];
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
    ...transport(GITHUB_API + path, 'github'),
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
        typeof claims?.sub !== 'string' ||
        !claims.sub ||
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

      if (
        user.status !== 200 ||
        !Number.isSafeInteger(user.data?.id) ||
        !user.data.login
      ) {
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

export async function exchange(
  p: Registration,
  c: Configuration,
  redirectUri: string,
  code: string,
  verifier: string,
) {
  const adapter = providers[p.type];
  if (p.type !== 'google' && p.type !== 'github')
    throw new Error('Invalid provider');
  const tokens = await axios.post(
    adapter.tokenUrl,
    new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: p.clientId,
      client_secret: readCredential(p, c.credentials, 'clientSecret'),
      code_verifier: verifier,
    }),
    {
      headers: { Accept: 'application/json' },
      ...transport(adapter.tokenUrl, p.type),
    },
  );
  if (
    typeof tokens.data?.access_token !== 'string' ||
    !tokens.data.access_token
  )
    throw new Error('Missing access token');
  return adapter.getAccount(tokens.data, c.allowed, p.clientId);
}
