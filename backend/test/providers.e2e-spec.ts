import { INestApplication } from '@nestjs/common';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import axios from 'axios';
import { randomUUID } from 'crypto';
import { sign } from 'jsonwebtoken';
import { Connection, Types } from 'mongoose';
import { hashPassword } from '../src/crypto/passwords';
import { readCredential } from '../src/crypto/settingsCredentials';
import { GroupsModule } from '../src/modules/groups/groups.module';
import { MembersService } from '../src/modules/members/members.service';
import { AccessTokenService } from '../src/modules/access-token/access-token.service';
import { ProvidersService } from '../src/modules/sso/providers.service';
import { SsoModule } from '../src/modules/sso/sso.module';
import { SsoService } from '../src/modules/sso/sso.service';
import { legacyKeys } from '../src/modules/sso/provider';
import { clearKeys, useTestKeys } from './testKeys';

describe('database-managed authentication', () => {
  const env = { ...process.env };
  const name = 'tower_provider_' + randomUUID();
  const modules: TestingModule[] = [];
  const issuer = 'https://accounts.google.com';
  const password = 'fictional-local-password';
  const clientSecret = 'fictional-google-credential';
  const userId = new Types.ObjectId();
  const req = {
    __userData: { _id: userId },
    ip: '127.0.0.1',
    __accessToken: randomUUID(),
  };
  let db: Connection['db'];
  let first: ProvidersService;
  let other: ProvidersService;
  let hash: string;
  const store = () => db.collection<any>('authenticationProvider');
  const tokens = () => db.collection<any>('AccessToken');
  const members = () => db.collection('member');
  const marker = () =>
    db
      .collection<any>('systemSetting')
      .findOne({ _id: 'authenticationMigration' });
  const create = {
    revision: 0,
    identity: { type: 'google', clientId: 'client2' },
    configuration: {
      name: 'Second',
      allowed: ['example.com'],
      credentials: { clientSecret },
    },
  };
  beforeAll(async () => {
    useTestKeys();
    hash = await hashPassword(password);
    for (let i = 0; i < 2; i++) {
      modules.push(
        await Test.createTestingModule({
          imports: [
            MongooseModule.forRoot(process.env.DATABASE_URL, { dbName: name }),
            GroupsModule,
            SsoModule,
          ],
        }).compile(),
      );
    }
    const connection = modules[0].get<Connection>(getConnectionToken());
    expect(connection.name).toBe(name);
    db = connection.db;
    first = modules[0].get(ProvidersService);
    other = modules[1].get(ProvidersService);
  });
  beforeEach(async () => {
    for (const k of [
      ...legacyKeys,
      'OIDC_CALLBACK_HOST',
      'OIDC_CALLBACK_HOST_OVERWRITE',
      'TOWER_IDP_TRUST',
    ])
      delete process.env[k];
    Object.assign(process.env, {
      TOWER_PUBLIC_URL: 'https://tower.example.com',
      SSO_GOOGLE_CLIENT_ID: 'first',
      SSO_GOOGLE_CLIENT_SECRET: clientSecret,
      SSO_GOOGLE_ALLOWED_DOMAINS: 'example.com',
    });
    for (const collection of [
      'authenticationProvider',
      'externalIdentity',
      'systemSetting',
      'AccessToken',
      'audit',
      'member',
      'ssoTransaction',
    ])
      await db.collection(collection).deleteMany({});
    await members().insertOne({
      _id: userId,
      type: 'local',
      username: 'admin',
      isAdmin: true,
      groups: [],
      password: hash,
      newUser: false,
    });
    await tokens().insertOne({
      _id: req.__accessToken,
      userId,
      ttl: 3600,
      created: new Date(),
    });
  });
  afterAll(async () => {
    process.env = env;
    clearKeys();
    try {
      if (db?.databaseName === name) await db.dropDatabase();
    } finally {
      await Promise.all(modules.map((m) => m.close()));
    }
  });
  const verify = () => first.reauthenticate(req, { password });
  async function failAudit(work: () => Promise<unknown>) {
    await db.command({
      collMod: 'audit',
      validator: { impossible: { $exists: true } },
    });
    try {
      await expect(work()).rejects.toThrow();
    } finally {
      await db.command({ collMod: 'audit', validator: {} });
    }
  }

  it('imports all legacy methods once under concurrent startup, protects credentials and ignores later inputs', async () => {
    Object.assign(process.env, {
      OIDC_SECRET_PRIVATE_KEY: 'a'.repeat(32),
      OIDC_SECRET: 'b'.repeat(32),
      OIDC_CLIENT_ID: 'generic',
      OIDC_ISSUER_BASE_URL: 'https://id.example.com',
      OIDC_USERNAME_SOURCE_FIELD: 'name',
      TOWER_IDP_TRUST: '[{"origin":"https://id.example.com"}]',
      SSO_GITHUB_CLIENT_ID: 'gh',
      SSO_GITHUB_CLIENT_SECRET: 'github-secret',
      SSO_GITHUB_ALLOWED_ORGANIZATIONS: 'fictional',
    });
    await Promise.all([first.onModuleInit(), other.onModuleInit()]);
    expect(await marker()).toMatchObject({ schemaVersion: 1 });
    expect(await store().countDocuments()).toBe(3);
    expect(await db.collection('audit').countDocuments()).toBe(1);
    const p = await first.lookup('google');
    expect(readCredential(p, p.active.credentials, 'clientSecret')).toBe(
      clientSecret,
    );
    const publicData = await first.list(req);
    expect(publicData.providers.map((p) => p.callbackUrl).sort()).toEqual(
      ['/sso/callback', '/sso/github/callback', '/sso/google/callback'].map(
        (path) => 'https://tower.example.com' + path,
      ),
    );
    const records = JSON.stringify([
      publicData,
      await db.collection('audit').find().toArray(),
      await store().find().toArray(),
    ]);
    for (const secret of [
      clientSecret,
      'a'.repeat(32),
      'b'.repeat(32),
      'github-secret',
    ])
      expect(records).not.toContain(secret);
    expect(JSON.stringify(publicData)).not.toContain(
      p.active.credentials.clientSecret,
    );
    process.env.OIDC_SECRET_PRIVATE_KEY = '/missing/path';
    delete process.env.SSO_GOOGLE_CLIENT_SECRET;
    await first.onModuleInit();
    expect(await other.lookup('google')).toEqual(p);
  });
  it('marks an empty first boot and never seeds from later deployment values', async () => {
    for (const key of legacyKeys) delete process.env[key];
    await first.onModuleInit();
    expect(await marker()).toBeTruthy();
    process.env.SSO_GOOGLE_CLIENT_ID = 'later';
    await other.onModuleInit();
    expect(await store().countDocuments()).toBe(0);
  });

  it('aborts incomplete imports and failed audit commits, supports retry and refuses unmarked data', async () => {
    delete process.env.SSO_GOOGLE_ALLOWED_DOMAINS;
    await expect(first.onModuleInit()).rejects.toThrow();
    expect(await marker()).toBeNull();
    process.env.SSO_GOOGLE_ALLOWED_DOMAINS = 'example.com';
    await store().insertOne({ _id: 'preserve' });
    await expect(first.onModuleInit()).rejects.toThrow();
    expect(await marker()).toBeNull();
    expect(await store().deleteOne({ _id: 'preserve' })).toHaveProperty(
      'deletedCount',
      1,
    );
    await failAudit(() => first.onModuleInit());
    expect(await store().countDocuments()).toBe(0);
    expect(await marker()).toBeNull();
    await other.onModuleInit();
    await verify();
    await failAudit(() => first.change(req, 'draft', null, create));
    expect(await store().countDocuments()).toBe(1);
  });
  it('preserves verified subjects, IDs, groups and integration tokens, quarantines collisions and requires review', async () => {
    const ids = await members().insertMany(
      ['verified', 'legacy', 'mixed', 'duplicate', 'other'].map(
        (username, i) => ({
          type: 'openId',
          username,
          groups: ['operators'],
          technicalUser: i === 2,
          ...(i === 1 ? {} : { ssoSubject: issuer + '|' + Math.min(i, 3) }),
        }),
      ),
    );
    const [verified, legacy, mixed] = Object.values(ids.insertedIds);
    await tokens().insertMany([
      { _id: 'permanent', userId: mixed, ttl: -1 },
      { _id: 'legacy', userId: verified, ttl: 3600 },
    ]);
    await first.onModuleInit();
    const p = await first.lookup('google');
    expect((await tokens().findOne({ _id: 'legacy' })).providerId).toBe(p._id);
    const login = (sub: string, username: string) =>
      modules[0]
        .get(SsoService)
        .createSession(p, issuer + '|' + sub, username, 180);
    expect((await login('0', 'renamed')).userId).toBe(String(verified));
    expect((await members().findOne({ _id: verified })).groups).toEqual([
      'operators',
    ]);
    for (const [sub, username] of [
      ['1', 'legacy'],
      ['3', 'different'],
      ['2', 'mixed'],
      ['new', 'admin'],
    ])
      await expect(login(sub, username)).rejects.toThrow();
    await members().updateOne({ _id: verified }, { $set: { blocked: true } });
    await expect(login('0', 'renamed')).rejects.toThrow();
    await members().insertOne({ type: 'ldap', username: 'directory' });
    await expect(login('another', 'directory')).rejects.toThrow();
    const review = (await first.list(req)).review;
    expect(review).toHaveLength(4);
    expect(review.find((r) => r.memberId.equals(mixed))).toMatchObject({
      technical: true,
      permanent: true,
    });
    const service = modules[0].get(MembersService);
    await expect(
      service.setAsTechnicalUser(String(verified), true),
    ).rejects.toThrow();
    await expect(
      service.upsert(String(verified), { technicalUser: true }),
    ).rejects.toThrow();
    await expect(
      service.upsert(String(verified), { type: 'local' as any }),
    ).rejects.toThrow();
    await verify();
    const bind = (memberId: Types.ObjectId) =>
      first.change(req, 'associate', p._id, {
        revision: 1,
        memberId: String(memberId),
        verifiedSubject: '1',
      });
    await expect(bind(mixed)).rejects.toThrow();
    await bind(legacy);
    const updated = await other.lookup('google');
    expect(
      (
        await modules[1]
          .get(SsoService)
          .createSession(updated, issuer + '|1', 'renamed', 180)
      ).userId,
    ).toBe(String(legacy));
    await other.change(req, 'disable', p._id, { revision: 2 });
    expect(await tokens().countDocuments({ providerId: p._id })).toBe(0);
    expect(await tokens().countDocuments({ _id: 'permanent' })).toBe(1);
    await expect(login('0', 'verified')).rejects.toThrow();
  });
  it('preserves active versions, requires proof and a successful test, enforces revisions and identity boundaries', async () => {
    await first.onModuleInit();
    const p = await first.lookup('google');
    await expect(
      first.change(req, 'draft', null, create),
    ).rejects.toMatchObject({ status: 403 });
    const draft = await first.change(req, 'draft', p._id, {
      revision: 1,
      configuration: { name: 'changed', allowed: ['example.com'] },
    });
    expect(draft).toMatchObject({
      tested: false,
      active: { name: 'Google' },
      draft: { clientSecretConfigured: true },
    });
    await verify();
    await expect(
      other.change(req, 'activate', p._id, { revision: 2 }),
    ).rejects.toThrow();
    await expect(first.change(req, 'draft', p._id, create)).rejects.toThrow();
    await expect(
      other.change(req, 'disable', p._id, { revision: 1 }),
    ).rejects.toMatchObject({ status: 409 });
    const added = await first.change(req, 'draft', null, create);
    const second = await store().findOne({
      type: 'google',
      clientId: 'client2',
    });
    expect(added).toMatchObject({
      enabled: false,
      callbackUrl: 'https://tower.example.com/sso/' + second._id + '/callback',
    });
    await other.tested(second, userId);
    await first.change(req, 'activate', second._id, { revision: 2 });
    const login = modules[1].get(SsoService);
    const one = await login.createSession(
      await first.lookup('google'),
      issuer + '|1',
      'one',
      3600,
    );
    const two = await login.createSession(
      await first.lookup(second._id),
      issuer + '|1',
      'two',
      3600,
    );
    expect(one.userId).not.toBe(two.userId);
    const created = await members().findOne({ username: 'two' });
    expect(created).toMatchObject({
      type: 'openId',
      groups: [],
      technicalUser: false,
    });
    await first.change(req, 'delete', second._id, { revision: 3 });
    expect(await tokens().countDocuments({ providerId: second._id })).toBe(0);
    expect(await tokens().countDocuments({ providerId: p._id })).toBe(1);
    await first.onModuleInit();
    expect(await store().countDocuments()).toBe(1);
  });

  it('tests a draft over HTTP without issuing a session, refuses replay and activates across instances', async () => {
    await first.onModuleInit();
    const app: INestApplication = modules[1].createNestApplication({
      logger: false,
    });
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    const token = await modules[0]
      .get(AccessTokenService)
      .createAccessToken(3600, String(userId));
    const post = (path: string, data: unknown) =>
      fetch(url + '/authenticationProviders' + path, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });
    try {
      expect((await post('', create)).status).toBe(403);
      expect((await post('/reauthenticate', { password })).status).toBe(200);
      const response = await post('', create);
      expect(response.status).toBe(200);
      const { id } = (await response.json()) as any;
      const test = await post('/' + id + '/test', { revision: 1 });
      expect(test.status).toBe(200);
      const cookie = test.headers.get('set-cookie').split(';')[0];
      const target = new URL(((await test.json()) as any).url);
      const fake = jest.spyOn(axios, 'post').mockResolvedValue({
        data: {
          access_token: 'fictional',
          id_token: sign(
            {
              iss: issuer,
              aud: 'client2',
              sub: 'id',
              email: 'tester@example.com',
              email_verified: true,
              hd: 'example.com',
            },
            'fictional',
            { expiresIn: 60 },
          ),
        },
      });
      const callback = () =>
        fetch(
          url +
            '/sso/' +
            id +
            '/callback?code=fictional&state=' +
            target.searchParams.get('state'),
          { headers: { cookie }, redirect: 'manual' },
        );
      const success = await callback();
      expect(success.status).toBe(200);
      expect(success.headers.get('set-cookie')).not.toContain('tower_session');
      expect((await callback()).status).toBe(302);
      expect(fake).toHaveBeenCalledTimes(1);
      expect(await members().countDocuments({ type: 'openId' })).toBe(0);
      expect((await post('/' + id + '/activate', { revision: 2 })).status).toBe(
        200,
      );
      expect((await first.lookup(id)).enabled).toBe(true);
    } finally {
      jest.restoreAllMocks();
      await app.close();
    }
  });
});
