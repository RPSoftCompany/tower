import { verifyOidc } from '../src/modules/sso/oidc';
import { configuration, newProvider } from '../src/modules/sso/provider';
import { useTestKeys } from './testKeys';
import { ProvidersService } from '../src/modules/sso/providers.service';
import { providerFixture } from './providerFixture';
import { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { generateKeyPairSync } from 'crypto';
import { createServer, Server } from 'http';
import { sign } from 'jsonwebtoken';
import { AddressInfo } from 'net';
import { TowerAuthGuard } from '../src/auth/towerAuthGuard';
import { AccessTokenService } from '../src/modules/access-token/access-token.service';
import { Audit } from '../src/modules/audits/audits.schema';
import { MembersService } from '../src/modules/members/members.service';
import { SsoController } from '../src/modules/sso/sso.controller';
import { SsoService } from '../src/modules/sso/sso.service';

// Only this in-process fake uses loopback HTTP. Exercise the real OIDC
// verification library. Deployment address checks have independent tests.
jest.mock('../src/modules/sso/trust', () => ({
  destination: () => undefined,
  transport: () => ({ proxy: false, maxRedirects: 0, timeout: 5000 }),
}));
// No database or running backend needed: runs against a fake identity provider.
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const otherKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const sharedSecret = 'shared-secret-shared-secret-shared-secret';
const originalEnv = { ...process.env };

const membersService = { findOrCreateSsoMember: jest.fn() };
const accessTokenService = { createAccessToken: jest.fn() };
const auditModel = { create: jest.fn() };

let idp: Server;
let issuer: string;
let app: INestApplication;
let url: string;

const startIdp = async () => {
  idp = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/token') {
      let form = '';
      req.on('data', (chunk) => {
        form += chunk;
      });
      req.on('end', () => {
        const input = new URLSearchParams(form);
        const jwt = sign(
          {
            iss: issuer,
            aud: 'app',
            sub: 'id',
            name: 'tester',
            tid: input.get('code'),
            nonce: 'nonce',
          },
          keys.privateKey,
          { algorithm: 'RS256', expiresIn: 600, keyid: 'key' },
        );
        res.end(
          JSON.stringify(
            input.get('code_verifier') === 'verifier' &&
              input.get('client_secret') === 'fictional'
              ? { access_token: 'unused', token_type: 'Bearer', id_token: jwt }
              : { error: 'invalid_grant' },
          ),
        );
      });
      return;
    }
    res.end(
      JSON.stringify(
        req.url.includes('well-known')
          ? {
              issuer,
              token_endpoint: issuer + '/token',
              authorization_endpoint: `${issuer}/auth`,
              jwks_uri: `${issuer}/jwks`,
            }
          : {
              keys: [
                {
                  ...keys.publicKey.export({ format: 'jwk' }),
                  kid: 'key',
                  use: 'sig',
                  alg: 'RS256',
                },
              ],
            },
      ),
    );
  });
  await new Promise<void>((resolve) => idp.listen(0, 'localhost', resolve));
  issuer = `http://localhost:${(idp.address() as AddressInfo).port}`;
};

const startApp = async (verificationKey: string, field = 'name') => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    OIDC_SECRET_PRIVATE_KEY: verificationKey,
    OIDC_SECRET: 'a-random-string-used-to-sign-cookies',
    OIDC_CALLBACK_HOST_OVERWRITE: 'http://localhost:3000',
    OIDC_CLIENT_ID: 'tower',
    OIDC_ISSUER_BASE_URL: issuer,
    OIDC_USERNAME_SOURCE_FIELD: field,
  });

  const module = await Test.createTestingModule({
    controllers: [SsoController],
    providers: [
      SsoService,
      {
        provide: ProvidersService,
        useValue: providerFixture(!verificationKey),
      },
      { provide: MembersService, useValue: membersService },
      { provide: AccessTokenService, useValue: accessTokenService },
      { provide: getModelToken(Audit.name), useValue: auditModel },
    ],
  }).compile();

  app = module.createNestApplication({ logger: false });
  await app.listen(0, 'localhost');
  url = `http://localhost:${(app.getHttpServer().address() as AddressInfo).port}`;
};

const callback = (body: Record<string, string>, cookie = '') =>
  fetch(`${url}/sso/callback`, {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie },
    body: new URLSearchParams(body),
  });

const login = async (
  claims: object = {},
  key: any = keys.privateKey,
  algorithm: any = 'RS256',
) => {
  const response = await fetch(`${url}/sso/login`, { redirect: 'manual' });
  const params = new URL(response.headers.get('location')).searchParams;
  const cookie = response.headers
    .getSetCookie()
    .map((el) => el.split(';')[0])
    .join('; ');

  const idToken = sign(
    {
      iss: issuer,
      aud: 'tower',
      sub: 'alice-id',
      name: 'alice',
      nonce: params.get('nonce'),
      ...claims,
    },
    key,
    {
      algorithm,
      expiresIn: 600,
      ...(algorithm === 'RS256' && { keyid: 'key' }),
    },
  );

  return callback({ id_token: idToken, state: params.get('state') }, cookie);
};

const expectRejected = (response: Response, status: number) => {
  expect(response.status).toBe(status);
  expect(response.headers.get('set-cookie') ?? '').not.toContain('accessToken');
  expect(accessTokenService.createAccessToken).not.toHaveBeenCalled();
};

beforeAll(startIdp);

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'warn').mockImplementation();
  membersService.findOrCreateSsoMember.mockResolvedValue({ id: 'member-id' });
  accessTokenService.createAccessToken.mockResolvedValue('tower-token');
});

afterEach(async () => {
  await app?.close();
  app = undefined;
  process.env = { ...originalEnv };
});

afterAll(() => idp.close());

describe('SSO login', () => {
  const pem = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();

  it('issues a Tower token for a valid ID token', async () => {
    await startApp(pem);
    const response = await login();

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/sso/callback',
    );
    expect(response.headers.get('set-cookie')).toMatch(
      /tower_session=tower-token; Max-Age=(?:599|600); [^,]*, [^,]*HttpOnly; SameSite=Strict/,
    );
    expect(membersService.findOrCreateSsoMember).toHaveBeenCalledWith(
      `${issuer}|alice-id`,
      'alice',
      expect.any(String),
      undefined,
    );
    const [ttl, id] = accessTokenService.createAccessToken.mock.calls[0];
    expect(id).toBe('member-id');
    expect(ttl).toBeGreaterThan(590);
    expect(ttl).toBeLessThanOrEqual(600);
    expect(auditModel.create).toHaveBeenCalledTimes(1);
    expect(auditModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'SUCCESS', userId: 'member-id' }),
    );
  });

  it('accepts tokens signed with a shared secret', async () => {
    await startApp(sharedSecret);
    expect((await login({}, sharedSecret, 'HS256')).status).toBe(302);
    jest.clearAllMocks();
    expectRejected(await login({}, 'x'.repeat(40), 'HS256'), 400);
  });

  it.each([
    ['audience', { aud: 'another-app' }],
    ['issuer', { iss: 'http://another-issuer' }],
    ['nonce', { nonce: 'another-nonce' }],
    ['missing nonce', { nonce: undefined }],
  ])('rejects a wrong %s', async (_, claims) => {
    await startApp(pem);
    expectRejected(await login(claims), 400);
  });

  it('rejects a wrong signature', async () => {
    await startApp(pem);
    expectRejected(await login({}, otherKeys.privateKey), 400);
  });

  it('rejects a valid token which is not a response to a login', async () => {
    await startApp(pem);
    const idToken = sign(
      { iss: issuer, aud: 'tower', sub: 'a', name: 'alice', nonce: 'n' },
      keys.privateKey,
      { algorithm: 'RS256', expiresIn: 600, keyid: 'key' },
    );
    expectRejected(await callback({ id_token: idToken }), 400);
  });

  it.each([[undefined], [''], [{ $ne: null }]])(
    'rejects username %p',
    async (name) => {
      await startApp(pem);
      expectRejected(await login({ name }), 401);
      expect(auditModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'ERROR', url: '/sso/callback' }),
      );
      expect(membersService.findOrCreateSsoMember).not.toHaveBeenCalled();
    },
  );

  it('rejects an unverified email', async () => {
    await startApp(pem, 'email');
    expectRejected(await login({ email: 'a@b.c', email_verified: false }), 401);
  });

  it('responds when the login was cancelled', async () => {
    await startApp(pem);
    expectRejected(await callback({ error: 'access_denied' }), 400);
  });

  it('is not available without the configuration', async () => {
    await startApp('');

    expect(await (await fetch(`${url}/sso/available`)).json()).toBe(false);
    expect((await callback({ id_token: 'x' })).status).toBe(404);
  });
});

// Member association is exercised against MongoDB in providers.e2e-spec.
it('exchanges the Entra code with PKCE and rejects another tenant even with a valid signature', async () => {
  useTestKeys();
  const tenantId = '73354db0-1f30-42ca-8b99-4584adbd031d';
  const p = {
    ...newProvider({ type: 'entra', clientId: 'app', tenantId }),
    issuer,
  };
  const c = configuration(p, {
    name: 'Entra',
    usernameClaim: 'name',
    credentials: { clientSecret: 'fictional' },
  });
  const verify = (code: string) =>
    verifyOidc(
      p,
      c,
      'https://tower.example/cb',
      'state',
      'nonce',
      'verifier',
      code,
    );
  await expect(verify(tenantId)).resolves.toMatchObject({
    subject: issuer + '|id',
    username: 'tester',
  });
  await expect(verify('another')).rejects.toThrow();
});

describe('TowerAuthGuard', () => {
  it('does not search for a session when the token has no nonce', async () => {
    const tokens = {
      verifyJWTToken: () => ({ iss: 'x' }),
      validateToken: jest.fn(),
    };
    const guard = new TowerAuthGuard(
      {} as any,
      tokens as any,
      {} as any,
      {} as any,
      {} as any,
    );
    expect(await (guard as any).validateToken({}, 'token')).toBeNull();
    expect(tokens.validateToken).not.toHaveBeenCalled();
  });
});
