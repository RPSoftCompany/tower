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
import { setupSso } from '../src/modules/sso/sso.config';
import { SsoController } from '../src/modules/sso/sso.controller';
import { SsoService } from '../src/modules/sso/sso.service';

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
    res.end(
      JSON.stringify(
        req.url.includes('well-known')
          ? {
              issuer,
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

const startApp = async (verificationKey: string) => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    OIDC_SECRET_PRIVATE_KEY: verificationKey,
    OIDC_SECRET: 'a-random-string-used-to-sign-cookies',
    OIDC_CALLBACK_HOST_OVERWRITE: 'http://localhost:3000',
    OIDC_CLIENT_ID: 'tower',
    OIDC_ISSUER_BASE_URL: issuer,
    OIDC_USERNAME_SOURCE_FIELD: 'name',
  });

  const module = await Test.createTestingModule({
    controllers: [SsoController],
    providers: [
      SsoService,
      { provide: MembersService, useValue: membersService },
      { provide: AccessTokenService, useValue: accessTokenService },
      { provide: getModelToken(Audit.name), useValue: auditModel },
    ],
  }).compile();

  app = module.createNestApplication({ logger: false });
  setupSso(app);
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
      true,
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
    await startApp(pem);
    process.env.OIDC_USERNAME_SOURCE_FIELD = 'email';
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

describe('MembersService.findOrCreateSsoMember', () => {
  const serviceFor = (members: any[]) => {
    const model = {
      findOne: (where: any) => ({
        exec: async () =>
          members.find((member) =>
            Object.keys(where).every((key) => member[key] === where[key]),
          ),
      }),
      create: jest.fn(async (member) => member),
    };
    return {
      model,
      service: new MembersService(
        model as any,
        { find: async () => [] } as any,
        {} as any,
      ),
    };
  };

  it('finds a bound member, even if the username has changed', async () => {
    const member = { type: 'openId', username: 'old', ssoSubject: 'i|1' };
    const { service, model } = serviceFor([member]);
    expect(await service.findOrCreateSsoMember('i|1', 'new')).toBe(member);
    expect(model.create).not.toHaveBeenCalled();
  });

  it('binds an existing SSO member', async () => {
    const member: any = { type: 'openId', username: 'alice' };
    member.save = jest.fn(async () => member);
    const { service } = serviceFor([member]);
    await expect(
      service.findOrCreateSsoMember('i|1', 'alice'),
    ).rejects.toMatchObject({ status: 401 });
    expect(member.ssoSubject).toBeUndefined();

    expect(await service.findOrCreateSsoMember('i|1', 'alice', true)).toBe(
      member,
    );
    expect(member.ssoSubject).toBe('i|1');
    expect(member.save).toHaveBeenCalled();
  });

  it.each([
    { type: 'openId', username: 'alice', ssoSubject: 'i|2' },
    { type: 'local', username: 'alice' },
    { type: 'ldap', username: 'alice' },
  ])('does not take over %p', async (member) => {
    const { service } = serviceFor([member]);
    await expect(
      service.findOrCreateSsoMember('i|1', 'alice', true),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('creates a member without roles and with a random password', async () => {
    const { service, model } = serviceFor([]);
    await service.findOrCreateSsoMember('i|1', 'alice');
    expect(model.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'openId',
        username: 'alice',
        ssoSubject: 'i|1',
        groups: [],
        password: expect.stringMatching(/^[0-9a-f]{64}$/),
      }),
    );
  });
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
