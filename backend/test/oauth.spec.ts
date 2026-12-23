import { ProvidersService } from '../src/modules/sso/providers.service';
import { providerFixture } from './providerFixture';
import { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import axios from 'axios';
import { createHash } from 'crypto';
import { sign } from 'jsonwebtoken';
import { AddressInfo } from 'net';
import { AccessTokenService } from '../src/modules/access-token/access-token.service';
import { Audit } from '../src/modules/audits/audits.schema';
import { MembersService } from '../src/modules/members/members.service';
import { SsoController } from '../src/modules/sso/sso.controller';
import { SsoService } from '../src/modules/sso/sso.service';

// No database or running backend needed: Google and GitHub are simulated.
const originalEnv = { ...process.env };
const membersService = { findOrCreateSsoMember: jest.fn() };
const accessTokenService = { createAccessToken: jest.fn() };
const auditModel = { create: jest.fn() };

const googleClaims = {
  iss: 'https://accounts.google.com',
  aud: 'google-id',
  sub: '123',
  email: 'Alice@example.com',
  email_verified: true,
  hd: 'example.com',
};

let app: INestApplication;
let url: string;
let tokenResponse: any;
let user: any;
let memberships: Record<string, any>;
let post: jest.SpyInstance;
let get: jest.SpyInstance;

const googleTokens = (claims: object = {}, expiresIn = 600) => ({
  access_token: 'access',
  id_token: sign({ ...googleClaims, ...claims }, 'any', { expiresIn }),
});

const startApp = async (env: Record<string, string> = {}) => {
  for (const key of Object.keys(process.env)) {
    if (/^(OIDC|SSO|SSL)_/.test(key)) {
      delete process.env[key];
    }
  }

  Object.assign(process.env, {
    NODE_ENV: 'test',
    TTL: '3600',
    OIDC_CALLBACK_HOST_OVERWRITE: 'https://tower.example.com/',
    SSO_GOOGLE_CLIENT_ID: 'google-id',
    SSO_GOOGLE_CLIENT_SECRET: 'google-secret',
    SSO_GOOGLE_ALLOWED_DOMAINS: 'other.com, Example.com',
    SSO_GITHUB_CLIENT_ID: 'github-id',
    SSO_GITHUB_CLIENT_SECRET: 'github-secret',
    SSO_GITHUB_ALLOWED_ORGANIZATIONS: 'first,second',
    ...env,
  });

  const module = await Test.createTestingModule({
    controllers: [SsoController],
    providers: [
      SsoService,
      { provide: ProvidersService, useValue: providerFixture() },
      { provide: MembersService, useValue: membersService },
      { provide: AccessTokenService, useValue: accessTokenService },
      { provide: getModelToken(Audit.name), useValue: auditModel },
    ],
  }).compile();

  app = module.createNestApplication({ logger: false });
  await app.listen(0, 'localhost');
  url = `http://localhost:${(app.getHttpServer().address() as AddressInfo).port}`;
};

const open = (path: string, cookie = '') =>
  fetch(`${url}${path}`, { redirect: 'manual', headers: { cookie } });

const start = async (provider: string) => {
  const response = await open(`/sso/${provider}/login`);
  return {
    location: new URL(response.headers.get('location')),
    setCookie: response.headers.get('set-cookie'),
    cookie: response.headers.get('set-cookie').split(';')[0],
  };
};

const login = async (provider: string, query: Record<string, string> = {}) => {
  const { location, cookie } = await start(provider);
  const params = new URLSearchParams({
    code: 'the-code',
    state: location.searchParams.get('state'),
    ...query,
  });
  return open(`/sso/${provider}/callback?${params}`, cookie);
};

const expectRejected = (response: Response, reason: string) => {
  expect(response.status).toBe(302);
  expect(response.headers.get('location')).toBe(
    `https://tower.example.com/login?ssoError=${reason}`,
  );
  expect(response.headers.get('set-cookie') ?? '').not.toContain(
    'tower_session',
  );
  expect(membersService.findOrCreateSsoMember).not.toHaveBeenCalled();
  expect(accessTokenService.createAccessToken).not.toHaveBeenCalled();
};

const expectLoggedIn = (
  response: Response,
  subject: string,
  username: string,
) => {
  expect(response.headers.get('location')).toBe(
    'https://tower.example.com/sso/callback',
  );
  expect(response.headers.get('set-cookie')).toMatch(
    /tower_session=tower-token; Max-Age=3600; [^,]*, [^,]*HttpOnly; Secure; SameSite=Strict/,
  );
  // Must not be allowed to use an already existing member
  expect(membersService.findOrCreateSsoMember).toHaveBeenCalledWith(
    subject,
    username,
    expect.any(String),
    undefined,
  );
  expect(accessTokenService.createAccessToken).toHaveBeenCalledWith(
    3600,
    'member-id',
    expect.any(String),
    undefined,
    {
      providerId: membersService.findOrCreateSsoMember.mock.calls[0][2],
      securityRevision: 0,
    },
  );
};

beforeEach(() => {
  jest.resetAllMocks();
  membersService.findOrCreateSsoMember.mockResolvedValue({ id: 'member-id' });
  accessTokenService.createAccessToken.mockResolvedValue('tower-token');

  tokenResponse = googleTokens();
  user = { id: 7, login: 'Alice' };
  memberships = { second: { state: 'active' } };

  post = jest
    .spyOn(axios, 'post')
    .mockImplementation(async () => ({ status: 200, data: tokenResponse }));
  get = jest.spyOn(axios, 'get').mockImplementation(async (path: string) => {
    if (path === 'https://api.github.com/user') {
      return { status: 200, data: user };
    }
    const membership = memberships[path.split('/').pop()];
    return membership
      ? { status: 200, data: membership }
      : { status: 404, data: {} };
  });
});

afterEach(async () => {
  await app?.close();
  app = undefined;
  process.env = { ...originalEnv };
  jest.restoreAllMocks();
});

describe('login flow', () => {
  it.each([
    ['google', 'https://accounts.google.com/o/oauth2/v2/auth'],
    ['github', 'https://github.com/login/oauth/authorize'],
  ])('%s: starts the login', async (provider, address) => {
    await startApp();
    const { location, setCookie, cookie } = await start(provider);
    const [state, verifier] = cookie.split('=')[1].split('.');

    expect(location.origin + location.pathname).toBe(address);
    expect(Object.fromEntries(location.searchParams)).toMatchObject({
      response_type: 'code',
      client_id: `${provider}-id`,
      redirect_uri: `https://tower.example.com/sso/${provider}/callback`,
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    });
    expect(location.href).not.toContain(verifier);
    expect(location.href).not.toContain('secret');
    expect(setCookie).toMatch(
      new RegExp(`Path=/sso/${provider};.*HttpOnly; Secure; SameSite=Lax`),
    );
    expect((await start(provider)).cookie).not.toBe(cookie);
  });

  it('exchanges the code with the secret and the verifier', async () => {
    await startApp();
    const { location, cookie } = await start('google');
    await open(
      `/sso/google/callback?code=c&state=${location.searchParams.get('state')}`,
      cookie,
    );
    const [address, body] = post.mock.calls[0];
    expect(address).toBe('https://oauth2.googleapis.com/token');
    expect(Object.fromEntries(body)).toEqual({
      grant_type: 'authorization_code',
      code: 'c',
      redirect_uri: 'https://tower.example.com/sso/google/callback',
      client_id: 'google-id',
      client_secret: 'google-secret',
      code_verifier: cookie.split('.')[1],
    });
  });

  it.each(['google', 'github'])(
    '%s: rejects a login started elsewhere',
    async (provider) => {
      await startApp();
      const { location, cookie } = await start(provider);
      const path = `/sso/${provider}/callback?code=c&state=`;
      const state = location.searchParams.get('state');

      expectRejected(await open(path + state), 'failed');
      expectRejected(await open(path + 'x', cookie), 'failed');
      expectRejected(await open(path, cookie), 'failed');
      expectRejected(await open(path, 'tower_sso=.'), 'failed');
      expectRejected(
        await open(`${path}${state}&state=${state}`, cookie),
        'failed',
      );
      expect(post).not.toHaveBeenCalled();
    },
  );

  it('removes the cookie after the login', async () => {
    await startApp();
    expect((await login('google')).headers.get('set-cookie')).toMatch(
      /tower_sso=; Path=\/sso\/google; Expires=Thu, 01 Jan 1970/,
    );
  });

  it('responds when the login was cancelled', async () => {
    await startApp();
    expectRejected(
      await login('google', { error: 'access_denied' }),
      'cancelled',
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('rejects when the provider refuses the code or is not available', async () => {
    await startApp();
    tokenResponse = { error: 'bad_verification_code' };
    expectRejected(await login('github'), 'failed');
    post.mockRejectedValue(new Error('timeout'));
    expectRejected(await login('google'), 'failed');
  });

  it('does not log the client secret', async () => {
    await startApp();
    const error: any = new Error('Request failed');
    error.config = { data: 'google-secret' };
    post.mockRejectedValue(error);
    const output = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    const errors = jest.spyOn(process.stderr, 'write').mockReturnValue(true);
    await login('google');
    const written = JSON.stringify([output.mock.calls, errors.mock.calls]);
    output.mockRestore();
    errors.mockRestore();
    expect(written).not.toContain('google-secret');
  });

  it('rejects when the username is already used', async () => {
    await startApp();
    membersService.findOrCreateSsoMember.mockRejectedValue(new Error('used'));
    const response = await login('google');
    expect(response.headers.get('location')).toContain('ssoError=failed');
    expect(accessTokenService.createAccessToken).not.toHaveBeenCalled();
  });
});

describe('audit', () => {
  const entry = () => {
    expect(auditModel.create).toHaveBeenCalledTimes(1);
    return auditModel.create.mock.calls[0][0];
  };

  it('saves a login, without the code', async () => {
    await startApp();
    await login('google');
    expect(entry()).toMatchObject({
      entity: 'sso',
      url: '/sso/google/callback',
      status: 'SUCCESS',
      userId: 'member-id',
    });
    expect(JSON.stringify(entry())).not.toContain('the-code');
  });

  it('saves who was not allowed to log in', async () => {
    await startApp();
    tokenResponse = googleTokens({ hd: 'evil.com' });
    await login('google');
    expect(entry()).toMatchObject({
      status: 'ERROR',
      body: '{"username":"google:alice@example.com"}',
    });
  });

  it('saves a failure', async () => {
    await startApp();
    post.mockRejectedValue(new Error('timeout'));
    await login('github');
    expect(entry()).toMatchObject({
      status: 'ERROR',
      // The message is not saved, only the class of the error
      errorDescription: '{"type":"Error"}',
      redaction: expect.objectContaining({ errorDescription: true }),
    });
  });

  it('does not save requests sent without starting a login', async () => {
    await startApp();
    await open('/sso/google/callback?code=c&state=x');
    expect(auditModel.create).not.toHaveBeenCalled();
  });
});

describe('Google', () => {
  it('logs in a user of an allowed domain', async () => {
    await startApp();
    expectLoggedIn(
      await login('google'),
      'https://accounts.google.com|123',
      'google:alice@example.com',
    );
  });

  it.each([
    ['a personal account', { hd: undefined }],
    ['another domain', { hd: 'evil.com' }],
    ['a subdomain', { hd: 'sub.example.com' }],
    ['an unverified email', { email_verified: false }],
    ['no email', { email: undefined }],
  ])('rejects %s', async (_, claims) => {
    await startApp();
    tokenResponse = googleTokens(claims);
    expectRejected(await login('google'), 'notAllowed');
  });

  it.each([
    ['audience', { aud: 'other' }],
    ['issuer', { iss: 'https://evil.com' }],
    ['subject', { sub: undefined }],
  ])('rejects a wrong %s', async (_, claims) => {
    await startApp();
    tokenResponse = googleTokens(claims);
    expectRejected(await login('google'), 'failed');
  });

  it('rejects an expired and a missing ID token', async () => {
    await startApp();
    tokenResponse = googleTokens({}, -10);
    expectRejected(await login('google'), 'failed');
    tokenResponse = { access_token: 'access' };
    expectRejected(await login('google'), 'failed');
  });
});

describe('GitHub', () => {
  beforeEach(() => {
    tokenResponse = { access_token: 'access' };
  });

  it('logs in a member of an allowed organization', async () => {
    await startApp();
    expectLoggedIn(
      await login('github'),
      'https://github.com|7',
      'github:alice',
    );
    expect(get.mock.calls[0][1].headers.Authorization).toBe('Bearer access');
  });

  it.each([
    ['not a member', {}],
    ['only invited', { first: { state: 'pending' } }],
    ['a member of another organization', { evil: { state: 'active' } }],
  ])('rejects a user who is %s', async (_, value) => {
    await startApp();
    memberships = value;
    expectRejected(await login('github'), 'notAllowed');
  });

  it.each([[{}], [{ id: '7', login: 'alice' }], [{ id: 7 }]])(
    'rejects an invalid user %j',
    async (value) => {
      await startApp();
      user = value;
      expectRejected(await login('github'), 'failed');
    },
  );
});

describe('configuration', () => {
  const providers = async () =>
    (await fetch(`${url}/sso/providers`)).json() as Promise<string[]>;

  it('lists configured providers', async () => {
    await startApp();
    expect(await providers()).toEqual(['google', 'github']);
  });

  it.each([
    'SSO_GOOGLE_CLIENT_ID',
    'SSO_GOOGLE_CLIENT_SECRET',
    'SSO_GOOGLE_ALLOWED_DOMAINS',
  ])('refuses partial migration without %s', async (name) => {
    await expect(
      startApp({ [name]: name.endsWith('DOMAINS') ? ' , ' : '' }),
    ).rejects.toThrow();
  });

  it('refuses migration without the callback host', async () => {
    await expect(
      startApp({ OIDC_CALLBACK_HOST_OVERWRITE: '' }),
    ).rejects.toThrow();
  });
});
