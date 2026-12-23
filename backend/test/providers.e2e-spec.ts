import { TowerAuthGuard } from '../src/auth/towerAuthGuard';
import { ExecutionsService } from '../src/modules/executions/executions.service';
import { newProvider, configuration } from '../src/modules/sso/provider';
import { INestApplication } from '@nestjs/common';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import axios from 'axios';
import { createHash, randomUUID } from 'crypto';
import type { Response } from 'express';
import { sign } from 'jsonwebtoken';
import { Connection, Types } from 'mongoose';
import { hashPassword } from '../src/crypto/passwords';
import { readCredential } from '../src/crypto/settingsCredentials';
import { GroupsModule } from '../src/modules/groups/groups.module';
import { MembersService } from '../src/modules/members/members.service';
import { AccessTokenService } from '../src/modules/access-token/access-token.service';
import { ProvidersService } from '../src/modules/sso/providers.service';
import { UsernameTakenException } from '../src/modules/sso/identities';
import { SsoModule } from '../src/modules/sso/sso.module';
import { SsoService } from '../src/modules/sso/sso.service';
import { start } from '../src/modules/sso/sso.config';
import * as oidc from '../src/modules/sso/oidc';
import * as graphDirectory from '../src/modules/sso/graphDirectory';
import { legacyKeys } from '../src/modules/sso/provider';
import { clearKeys, useTestKeys } from './testKeys';

describe('database-managed authentication', () => {
  const env = { ...process.env };
  const name = 'tower_provider_' + randomUUID();
  const modules: TestingModule[] = [];
  let receiver: INestApplication;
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
    enabled: true,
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
      'externalGroupMapping',
      'group',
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
      await receiver?.close();
      await Promise.all(modules.map((m) => m.close()));
    }
  });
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
    expect(readCredential(p, p.configuration.credentials, 'clientSecret')).toBe(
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
      p.configuration.credentials.clientSecret,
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

  it('says why it cannot start, naming settings and never their values', async () => {
    const reasons: string[] = [];
    const attempt = async () => {
      try {
        await first.onModuleInit();
        reasons.push('started');
      } catch (error) {
        reasons.push(error.message);
      }
    };
    process.env.TOWER_PUBLIC_URL =
      'http://tower.internal.example:3000/secret-path';
    await attempt();
    process.env.TOWER_PUBLIC_URL = 'https://tower.example.com';
    process.env.OIDC_CALLBACK_HOST_OVERWRITE = 'https://other.example.com';
    await attempt();
    delete process.env.OIDC_CALLBACK_HOST_OVERWRITE;
    process.env.TOWER_IDP_TRUST = '[{"origin": secret-value';
    await attempt();
    process.env.TOWER_IDP_TRUST = '[{"origin":"http://secret-value.example"}]';
    await attempt();
    delete process.env.TOWER_IDP_TRUST;
    Object.assign(process.env, {
      OIDC_CLIENT_ID: 'secret-client',
      OIDC_ISSUER_BASE_URL: 'https://id.example.com',
      OIDC_SECRET: 'secret-transaction-value',
    });
    await attempt();
    process.env.TOWER_IDP_TRUST = '[{"origin":"https://id.example.com"}]';
    await attempt();
    process.env.OIDC_SECRET_PRIVATE_KEY = '/secret/missing/key.pem';
    await attempt();
    expect(reasons).toEqual([
      expect.stringContaining(
        'Authentication cannot start: TOWER_PUBLIC_URL must be only a scheme',
      ),
      expect.stringContaining(
        'TOWER_PUBLIC_URL and OIDC_CALLBACK_HOST / OIDC_CALLBACK_HOST_OVERWRITE give different addresses',
      ),
      'Authentication cannot start: TOWER_IDP_TRUST is not valid JSON.',
      expect.stringContaining('TOWER_IDP_TRUST must be a JSON array'),
      expect.stringContaining(
        'OIDC_ISSUER_BASE_URL must be an https address without ?, # or |, and its origin must be listed in TOWER_IDP_TRUST',
      ),
      expect.stringContaining(
        'OIDC_SECRET_PRIVATE_KEY is not set, but other OIDC_* settings are (set: OIDC_SECRET, OIDC_CLIENT_ID, OIDC_ISSUER_BASE_URL; not set: OIDC_SECRET_PRIVATE_KEY, OIDC_USERNAME_SOURCE_FIELD)',
      ),
      expect.stringContaining(
        'OIDC_SECRET_PRIVATE_KEY looks like a file path, but there is no such file',
      ),
    ]);
    for (const reason of reasons)
      expect(reason).not.toMatch(
        /secret-|internal\.example|example\.com\/|other\.example/,
      );
    expect(await marker()).toBeNull();
  });

  it('aborts incomplete imports and failed audit commits, supports retry and refuses unmarked data', async () => {
    delete process.env.SSO_GOOGLE_ALLOWED_DOMAINS;
    await expect(first.onModuleInit()).rejects.toThrow(
      'The Google (SSO_GOOGLE_*) settings are incomplete or invalid (set: SSO_GOOGLE_CLIENT_ID, SSO_GOOGLE_CLIENT_SECRET; not set: SSO_GOOGLE_ALLOWED_DOMAINS)',
    );
    expect(await marker()).toBeNull();
    process.env.SSO_GOOGLE_ALLOWED_DOMAINS = 'example.com';
    await store().insertOne({ _id: 'preserve' });
    await expect(first.onModuleInit()).rejects.toThrow(
      'this database has authenticationProvider records, but no record',
    );
    expect(await marker()).toBeNull();
    expect(await store().deleteOne({ _id: 'preserve' })).toHaveProperty(
      'deletedCount',
      1,
    );
    await failAudit(() => first.onModuleInit());
    expect(await store().countDocuments()).toBe(0);
    expect(await marker()).toBeNull();
    await other.onModuleInit();
    await failAudit(() =>
      first.change(req, 'save', randomUUID(), { ...create, enabled: false }),
    );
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
    // Accounts under review are refused without saying why
    for (const [sub, username] of [
      ['3', 'different'],
      ['2', 'mixed'],
    ])
      await expect(login(sub, username)).rejects.not.toBeInstanceOf(
        UsernameTakenException,
      );
    for (const [sub, username] of [
      ['1', 'legacy'],
      ['new', 'admin'],
    ])
      await expect(login(sub, username)).rejects.toBeInstanceOf(
        UsernameTakenException,
      );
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
    await other.change(req, 'save', p._id, {
      revision: 2,
      enabled: false,
      configuration: { name: 'Google', allowed: ['example.com'] },
    });
    expect(await tokens().countDocuments({ providerId: p._id })).toBe(0);
    expect(await tokens().countDocuments({ _id: 'permanent' })).toBe(1);
    await expect(login('0', 'verified')).rejects.toThrow();
  });
  it('allows disabled saves, guards enablement, credentials, identity and stale edits independently', async () => {
    await first.onModuleInit();
    const { id } = await first.prepare(req);
    const save = (data: unknown) => other.change(req, 'save', id, data);
    await expect(save(create)).rejects.toMatchObject({ status: 422 });
    await expect(save({ ...create, enabled: false })).resolves.toMatchObject({
      revision: 1,
      enabled: false,
      configuration: { clientSecretConfigured: true },
    });
    const old = await first.lookup(id);
    const edit = {
      revision: 1,
      enabled: true,
      configuration: { name: 'Edited', allowed: ['example.com'] },
    };
    await expect(save(edit)).rejects.toMatchObject({ status: 422 });
    await expect(
      save({ ...edit, identity: create.identity }),
    ).rejects.toMatchObject({ status: 400 });
    await save({ ...edit, enabled: false });
    expect((await first.lookup(id)).configuration.credentials).toEqual(
      old.configuration.credentials,
    );
    await expect(save(edit)).rejects.toMatchObject({ status: 409 });
    const p = await first.lookup('google');
    await expect(
      first.change(req, 'save', p._id, {
        ...edit,
        configuration: create.configuration,
      }),
    ).rejects.toMatchObject({ status: 422 });
    await tokens().updateOne(
      { _id: req.__accessToken },
      { $set: { localReauthenticatedAt: new Date(0) } },
    );
    await first.change(req, 'save', p._id, edit);
    expect((await other.lookup('google')).configuration.name).toBe('Edited');
    const remove = () => first.change(req, 'delete', id, { revision: 2 });
    await members().updateOne({ _id: userId }, { $set: { newUser: true } });
    await expect(remove()).rejects.toMatchObject({ status: 403 });
    await members().updateOne(
      { _id: userId },
      { $set: { newUser: false, isAdmin: false } },
    );
    await expect(remove()).rejects.toMatchObject({ status: 403 });
    await expect(first.forTest(req, id, edit)).rejects.toMatchObject({
      status: 403,
    });
    await members().updateOne({ _id: userId }, { $set: { isAdmin: true } });
    const expiredToken = randomUUID();
    await tokens().insertOne({
      _id: expiredToken,
      userId,
      created: new Date(0),
      ttl: 3600,
    });
    await expect(
      first.change({ ...req, __accessToken: expiredToken }, 'delete', id, {
        revision: 2,
      }),
    ).rejects.toMatchObject({ status: 403 });
    await remove();
    expect(await first.lookup(id)).toBeNull();
  });

  it.each(['combined', 'externalOnly'])(
    'revalidates %s session grants across instances and queued deliveries',
    async (policy) => {
      await first.onModuleInit();
      const p = newProvider({
        type: 'entra',
        clientId: 'app',
        tenantId: randomUUID(),
      });
      p.configuration = configuration(p, {
        name: 'Work',
        usernameClaim: 'name',
        credentials: { clientSecret },
        membership: { policy, source: 'graph' },
      });
      p.enabled = true;
      p.revision = 1;
      await store().insertOne(p);
      const id = p._id;
      const groups = db.collection('group');
      const group = async (name: string, role: string) =>
        String((await groups.insertOne({ name, roles: [role] })).insertedId);
      const read = await group('read', 'configuration.view');
      const write = await group('write', 'configuration.modify');
      await group('manual', 'manualRole');
      const externalId = randomUUID();
      const map = (revision: number, groupId: string, mappingId?: string) =>
        first.change(req, 'mapping', id, {
          revision,
          groupId,
          externalId,
          mappingId,
        });
      const edge: any = await map(1, read);
      await expect(map(1, write)).rejects.toMatchObject({ status: 409 });
      await expect(map(2, read)).rejects.toMatchObject({ status: 409 });
      await failAudit(() => map(2, write));
      expect(await other.targets(p)).toEqual([externalId]);
      const auth = modules[0].get(AccessTokenService);
      const login = async (ids: string[]) => {
        const { token, userId } = await modules[1]
          .get(SsoService)
          .createSession(
            await other.lookup(id),
            p.issuer + '|tester',
            'tester',
            3600,
            ids,
          );
        const nonce = (auth.verifyJWTToken(token) as any).nonce;
        return {
          nonce,
          token,
          userId,
          roles: async () =>
            ((await auth.validateToken(nonce)) as any)?.effective.roles,
        };
      };
      const a = await login([externalId]);
      const member = { _id: new Types.ObjectId(a.userId) };
      await members().updateOne(member, { $set: { groups: ['manual'] } });
      const [empty, b] = await Promise.all([login([]), login([externalId])]);
      const manual = policy === 'combined' ? ['manualRole'] : [];
      expect(await empty.roles()).toEqual(manual);
      const allowed = async (
        token: string,
        roles: string[],
        logout = false,
      ) => {
        const request = {
          rawHeaders: ['Authorization', 'Bearer ' + token],
          headers: {},
          method: logout ? 'POST' : 'GET',
          path: logout ? '/members/logout' : '/members/getUserData',
        };
        const guard = new TowerAuthGuard(null, auth, null, null, {
          get: () => roles,
        } as any);
        return guard.canActivate({
          getHandler: () => null,
          switchToHttp: () => ({ getRequest: () => request }),
        } as any);
      };
      expect(await allowed(empty.token, [])).toBe(policy === 'combined');
      expect(await allowed(empty.token, [], true)).toBe(true);
      expect(await allowed(a.token, ['configuration.view'])).toBe(true);
      expect(await allowed(a.token, ['admin'])).toBe(false);
      expect(await allowed(a.token, ['manualRole'])).toBe(
        policy === 'combined',
      );
      expect(
        await allowed(a.token, ['configurationModel.Environment.PROD.view']),
      ).toBe(false);
      await expect(
        first.change(req, 'mapping', id, {
          revision: 2,
          externalId,
          groupId: read,
          displayName: 'alternate',
        }),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        first.change(req, 'mapping', (await other.lookup('google'))._id, {
          revision: 1,
          externalId,
          groupId: read,
        }),
      ).rejects.toThrow();
      expect((await a.roles()).sort()).toEqual(
        ['configuration.view', ...manual].sort(),
      );
      const info = await other.inventory(req, id);
      expect(info.latest.length).toBe(1);
      expect(JSON.stringify(info)).not.toContain('grant');
      const record = await tokens().findOne({ _id: a.nonce });
      const service: any = new ExecutionsService(
        null,
        modules[0].get(getConnectionToken()),
        null,
        null,
      );
      const queued = () => service.rolesOf(a.userId, record.membership);
      await auth.logout(a.nonce);
      expect(await a.roles()).toBeUndefined();
      expect(await queued()).toContain('configuration.view');
      await groups.updateOne(
        { _id: new Types.ObjectId(read) },
        { $set: { roles: ['configuration.modify'] } },
      );
      expect(await b.roles()).toContain('configuration.modify');
      await map(2, write, edge.mappingId);
      expect(await queued()).toEqual(manual);
      expect(await b.roles()).toEqual(manual);
      const second: any = await map(3, read);
      expect(await b.roles()).toEqual(manual);
      const fresh = await login([externalId]);
      expect(await fresh.roles()).toContain('configuration.modify');
      await first.change(req, 'removeMapping', id, {
        revision: 4,
        mappingId: second.mappingId,
      });
      await groups.deleteOne({ _id: new Types.ObjectId(write) });
      await group('write', 'admin');
      expect(await fresh.roles()).toEqual(manual);
      await members().updateOne(member, { $set: { blocked: true } });
      expect(await queued()).toBeNull();
      await expect(fresh.roles()).rejects.toThrow();
      await members().updateOne(member, { $set: { blocked: false } });
      const edit = {
        revision: 5,
        enabled: true,
        configuration: {
          name: 'Work',
          usernameClaim: 'name',
          membership: null,
        },
      };
      await expect(first.change(req, 'save', id, edit)).rejects.toMatchObject({
        status: 422,
      });
      await first.change(req, 'save', id, { ...edit, enabled: false });
      expect(await fresh.roles()).toBeUndefined();
      expect(await queued()).toBeNull();
      await first.change(req, 'delete', id, { revision: 6 });
      expect(await other.targets(p)).toEqual([]);
    },
  );

  it.each(['combined', 'externalOnly'])(
    'explains %s access and lists mappings to administrators only, without capabilities',
    async (policy) => {
      await first.onModuleInit();
      const p = newProvider({
        type: 'entra',
        clientId: 'app',
        tenantId: randomUUID(),
      });
      p.configuration = configuration(p, {
        name: 'Work',
        usernameClaim: 'name',
        credentials: { clientSecret },
        membership: { policy, source: 'graph' },
      });
      p.enabled = true;
      p.revision = 1;
      await store().insertOne(p);
      const groups = db.collection('group');
      const group = async (name: string, role: string) =>
        String((await groups.insertOne({ name, roles: [role] })).insertedId);
      const read = await group('read', 'configuration.view');
      const write = await group('write', 'configuration.modify');
      await group('manual', 'manualRole');
      const [one, two] = [randomUUID(), randomUUID()];
      const change = async (
        action: string,
        body: { mappingId?: string; externalId?: string; groupId?: string },
      ) =>
        (
          (await first.change(req, action, p._id, {
            revision: (await first.lookup(p._id)).revision,
            ...body,
          })) as any
        ).mappingId as string;
      const readEdge = await change('mapping', {
        externalId: one,
        groupId: read,
      });
      await change('mapping', { externalId: two, groupId: write });
      const login = async (ids: string[]) =>
        modules[0]
          .get(SsoService)
          .createSession(
            await first.lookup(p._id),
            p.issuer + '|tester',
            'tester',
            3600,
            ids,
          );
      const app = modules[0].createNestApplication({ logger: false });
      await app.listen(0, '127.0.0.1');
      const origin = await app.getUrl();
      const admin = await modules[0]
        .get(AccessTokenService)
        .createAccessToken(3600, String(userId));
      const get = (path: string, token?: string) =>
        fetch(origin + path, {
          headers: token ? { Authorization: 'Bearer ' + token } : {},
        });
      try {
        const { userId: id, token } = await login([one, two]);
        await members().updateOne(
          { _id: new Types.ObjectId(id) },
          { $set: { groups: ['manual'] } },
        );
        const path = '/members/' + id + '/access';
        const list = '/authenticationProviders/mappings';
        const outbound = jest.spyOn(axios, 'post');
        for (const route of [path, list]) {
          expect((await get(route, token)).status).toBe(403);
          expect((await get(route)).status).toBe(401);
          const answer = await get(route, admin);
          expect(answer.status).toBe(200);
          expect(answer.headers.get('cache-control')).toBe('no-store');
        }
        const access = async () => (await get(path, admin)).json() as any;
        const combined = policy === 'combined';
        const names = (session: any) => session.groups.sort();
        const before = await access();
        expect(before.provider).toEqual({
          id: p._id,
          name: 'Work',
          type: 'entra',
          enabled: true,
          source: 'graph',
          policy,
        });
        expect(before.latest.memberships.map((m: any) => m.status)).toEqual([
          'current',
          'current',
        ]);
        expect(names(before.sessions[0])).toEqual(
          combined ? ['manual', 'read', 'write'] : ['read', 'write'],
        );
        expect(before.sessions[0].external.sort()).toEqual(['read', 'write']);
        const raw = JSON.stringify([
          before,
          await (await get(list, admin)).json(),
        ]);
        const stored = await tokens().findOne({
          userId: new Types.ObjectId(id),
        });
        for (const secret of [
          stored._id,
          ...stored.membership.grants,
          'tester',
          p.configuration.credentials.clientSecret,
        ])
          expect(raw).not.toContain(secret);

        // A later sign-in without matches does not describe the first session
        await login([]);
        // Ended, and refused after a security change: neither is listed
        await tokens().insertMany([
          { ...stored, _id: 'ended', created: new Date(0) },
          {
            ...stored,
            _id: 'refused',
            membership: { ...stored.membership, securityRevision: 9 },
          },
        ]);
        const later = await access();
        expect(later.latest.memberships).toEqual([]);
        expect(later.sessions).toHaveLength(2);
        expect(names(later.sessions[0])).toEqual(combined ? ['manual'] : []);
        expect(names(later.sessions[1])).toEqual(names(before.sessions[0]));

        await login([one, two]);
        await change('mapping', {
          mappingId: readEdge,
          externalId: randomUUID(),
          groupId: read,
        });
        await groups.deleteOne({ _id: new Types.ObjectId(write) });
        // The same name again is another group
        await group('write', 'admin');
        const after = await access();
        expect(
          after.latest.memberships.map((m: any) => m.status).sort(),
        ).toEqual(['groupDeleted', 'mappingChanged']);
        for (const session of after.sessions) {
          expect(session.external).toEqual([]);
          expect(session.permissions).toEqual(combined ? ['manualRole'] : []);
        }
        const inventory: any = await (await get(list, admin)).json();
        expect(inventory.providers).toEqual([
          {
            id: p._id,
            name: 'Work',
            type: 'entra',
            enabled: true,
            revision: 4,
            policy,
          },
        ]);
        expect(
          inventory.mappings.map((m: any) => [m.groupId, m.groupName]),
        ).toEqual(
          expect.arrayContaining([
            [read, 'read'],
            [write, null],
          ]),
        );
        await change('removeMapping', { mappingId: readEdge });
        expect(
          (await access()).latest.memberships.map((m: any) => m.status).sort(),
        ).toEqual(['groupDeleted', 'mappingRemoved']);
        expect(outbound).not.toHaveBeenCalled();
        // Never resolved is not the same as resolved without matches
        await db
          .collection('externalIdentity')
          .updateOne(
            { _id: new Types.ObjectId(id) },
            { $unset: { latest: 1 } },
          );
        expect((await access()).latest).toBeNull();
        await members().updateOne(
          { _id: new Types.ObjectId(id) },
          { $set: { blocked: true } },
        );
        expect((await access()).sessions).toEqual([]);
        expect((await get(`/members/${userId}/access`, admin)).status).toBe(
          400,
        );
        expect((await get('/members/unknown/access', admin)).status).toBe(404);
      } finally {
        jest.restoreAllMocks();
        // Only the server: the module is shared with the other tests
        app.getHttpServer().closeAllConnections();
        app.getHttpServer().close();
      }
    },
  );

  it('limits directory results to the initiating admin session and keeps search proofs separate from sign-in tests', async () => {
    await first.onModuleInit();
    const p = newProvider({
      type: 'entra',
      clientId: 'directory',
      tenantId: randomUUID(),
    });
    p.configuration = configuration(p, {
      name: 'Work Directory',
      usernameClaim: 'preferred_username',
      credentials: { clientSecret },
    });
    p.revision = 1;
    await store().insertOne(p);
    const discover = jest.spyOn(oidc, 'discover').mockResolvedValue({
      issuer: p.issuer,
      authorization_endpoint: 'https://login.microsoftonline.com/authorize',
      token_endpoint: '',
      jwks_uri: '',
      userinfo_endpoint: undefined,
    });
    const exchange = jest
      .spyOn(oidc, 'directoryAccessToken')
      .mockResolvedValue('fictional-token');
    const group = { id: randomUUID(), displayName: 'Engineering' };
    const lookup = jest
      .spyOn(graphDirectory, 'searchGraphGroups')
      .mockResolvedValue({
        groups: [group],
        hasMore: false,
      });
    try {
      const bad = { prefix: 'x' };
      await expect(
        first.forDirectorySearch(req, p._id, bad),
      ).rejects.toMatchObject({ status: 400 });
      const cookie = jest.fn();
      const begin = async () => {
        const input = { prefix: 'Eng' };
        const proposed = await first.forDirectorySearch(req, p._id, input);
        const result = await start(
          first,
          proposed.p,
          { cookie } as unknown as Response,
          proposed,
        );
        expect(new URL(result.url).searchParams.get('scope')).toContain(
          'Group.ReadBasic.All',
        );
        expect(new URL(result.url).searchParams.get('scope')).not.toContain(
          'User.Read',
        );
        expect(new URL(result.url).searchParams.has('prefix')).toBe(false);
        expect(result.testId).toBeUndefined();
        const [name, value] = cookie.mock.lastCall;
        expect(name).toBe('tower_sso_directory');
        const [, verifier] = value.split('.');
        const challenge = createHash('sha256')
          .update(verifier)
          .digest('base64url');
        return { searchId: result.searchId, verifier, challenge };
      };
      const { searchId, verifier, challenge } = await begin();
      const otherRequest = { ...req, __accessToken: randomUUID() };
      await tokens().insertOne({
        _id: otherRequest.__accessToken,
        userId,
        ttl: 3600,
        created: new Date(),
      });
      expect(
        await other.directoryResult(otherRequest, p._id, { searchId }),
      ).toEqual({ status: 'invalidated' });
      expect(await first.testResult(req, p._id, { testId: searchId })).toEqual({
        status: 'invalidated',
      });
      expect(await first.testProvider(searchId)).toBeNull();
      expect(await first.consume(p, searchId, challenge, 'login')).toBeNull();
      expect(await first.consume(p, searchId, challenge, 'test')).toBeNull();
      const tx = await first.consume(p, searchId, challenge, 'directory');
      expect(tx).not.toBeNull();
      expect(
        await other.consume(p, searchId, challenge, 'directory'),
      ).toBeNull();
      expect(JSON.stringify(tx)).not.toContain(req.__accessToken);

      await members().updateOne({ _id: userId }, { $set: { isAdmin: false } });
      await expect(
        first.forDirectorySearch(req, p._id, { prefix: 'Eng' }),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        first.confirmDirectory(tx, p, verifier, 'code', req.ip),
      ).rejects.toMatchObject({ status: 403 });
      expect(exchange).not.toHaveBeenCalled();
      expect(lookup).not.toHaveBeenCalled();

      await members().updateOne({ _id: userId }, { $set: { isAdmin: true } });
      await first.confirmDirectory(tx, p, verifier, 'code', req.ip);
      expect(lookup).toHaveBeenCalledWith('fictional-token', 'Eng');
      expect(await other.directoryResult(req, p._id, { searchId })).toEqual({
        status: 'verified',
        groups: [group],
        hasMore: false,
      });
      expect(
        await other.directoryResult(otherRequest, p._id, { searchId }),
      ).toEqual({ status: 'invalidated' });
      const persisted = JSON.stringify(
        await db
          .collection<{ _id: string }>('ssoTransaction')
          .findOne({ _id: searchId }),
      );
      expect(persisted).not.toContain('fictional-token');
      expect(persisted).not.toContain(group.displayName);
      const audit = await db
        .collection('audit')
        .findOne({ url: '/authenticationProviders/group-directory' });
      expect(audit).toMatchObject({
        userId,
        status: 'SUCCESS',
        statusCode: 200,
      });
      expect(JSON.parse(audit.body)).toMatchObject({ count: 1 });
      expect(audit.body).not.toContain(group.displayName);
      expect(audit.body).not.toContain('fictional-token');
      expect(await db.collection('externalGroupMapping').countDocuments()).toBe(
        0,
      );
      expect(await tokens().countDocuments()).toBe(2);

      const expired = await begin();
      await db
        .collection<{ _id: string; expires: Date }>('ssoTransaction')
        .updateOne(
          { _id: expired.searchId },
          { $set: { expires: new Date(0) } },
        );
      expect(
        await other.directoryResult(req, p._id, { searchId: expired.searchId }),
      ).toEqual({ status: 'invalidated' });
      expect(
        await other.consume(
          p,
          expired.searchId,
          expired.challenge,
          'directory',
        ),
      ).toBeNull();

      await store().updateOne({ _id: p._id }, { $inc: { revision: 1 } });
      expect(await other.directoryResult(req, p._id, { searchId })).toEqual({
        status: 'invalidated',
      });
    } finally {
      discover.mockRestore();
      exchange.mockRestore();
      lookup.mockRestore();
    }
  });

  it('isolates unsaved HTTP tests, binds the proposal to one session and revision, and saves across instances', async () => {
    await first.onModuleInit();
    const app: INestApplication = modules[1].createNestApplication({
      logger: false,
    });
    receiver = modules[0].createNestApplication({ logger: false });
    await Promise.all([
      app.listen(0, '127.0.0.1'),
      receiver.listen(0, '127.0.0.1'),
    ]);
    const callbackOrigin = await receiver.getUrl();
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
      const { id } = await first.prepare(req);
      const base = '/' + id;
      const auth = {
        ...req,
        __accessToken: (
          modules[0].get(AccessTokenService).verifyJWTToken(token) as {
            nonce: string;
          }
        ).nonce,
      };
      const attempts = db.collection<any>('ssoTransaction');
      expect(await attempts.indexes()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ expireAfterSeconds: 0 }),
        ]),
      );
      const begin = async (data: unknown) => {
        const test = await post(base + '/test', data);
        expect(test.status).toBe(200);
        const cookie = test.headers.get('set-cookie').split(';')[0];
        expect(cookie).toMatch(/^tower_sso_test=/);
        const { url: location, testId } = (await test.json()) as any;
        expect(new URL(location).searchParams.get('state')).toBe(testId);
        expect(
          JSON.stringify(await attempts.findOne({ _id: testId })),
        ).not.toContain(clientSecret);
        expect(await first.testResult(auth, id, { testId })).toEqual({
          status: 'pending',
        });
        return {
          testId,
          callback: () =>
            fetch(
              callbackOrigin +
                '/sso/' +
                id +
                '/callback?code=fictional&state=' +
                testId,
              { headers: { cookie }, redirect: 'manual' },
            ),
        };
      };
      const expired = await begin(create);
      await attempts.updateOne(
        { _id: expired.testId },
        { $set: { expires: new Date(0) } },
      );
      expect((await expired.callback()).status).toBe(404);
      const { callback, testId } = await begin(create);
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
      expect((await first.testProvider(testId))?._id).toBe(id);
      const success = await callback();
      expect(success.status).toBe(200);
      expect(success.headers.get('set-cookie')).not.toContain('tower_session');
      expect((await callback()).status).toBe(404);
      expect(fake).toHaveBeenCalledTimes(1);
      expect(await members().countDocuments({ type: 'openId' })).toBe(0);
      expect(await store().countDocuments()).toBe(1);
      expect(await tokens().countDocuments()).toBe(2);
      expect(await first.testResult(auth, id, { testId })).toEqual({
        status: 'verified',
      });
      expect(await first.testResult(req, id, { testId })).toEqual({
        status: 'invalidated',
      });
      await expect(
        first.change(req, 'save', id, { ...create, testId }),
      ).rejects.toMatchObject({ status: 422 });
      expect(
        (
          await post(base + '/save', {
            ...create,
            testId,
            identity: { type: 'google', clientId: 'other-id' },
          })
        ).status,
      ).toBe(422);
      expect(await members().findOne({ _id: userId })).toMatchObject({
        type: 'local',
        isAdmin: true,
        groups: [],
      });
      expect(await db.collection('externalIdentity').countDocuments()).toBe(0);
      for (const changes of [
        { allowed: ['another.com'] },
        { credentials: { clientSecret: 'other' } },
      ]) {
        expect(
          (
            await post(base + '/save', {
              ...create,
              testId,
              configuration: { ...create.configuration, ...changes },
            })
          ).status,
        ).toBe(422);
      }
      await first.change(auth, 'save', id, {
        ...create,
        testId,
        configuration: { ...create.configuration, name: 'New name' },
      });
      expect(await attempts.findOne({ _id: testId })).toBeNull();
      const p = await first.lookup(id);
      const edit = {
        revision: 1,
        enabled: true,
        configuration: {
          ...create.configuration,
          credentials: { clientSecret: 'replacement' },
        },
      };
      const fail = await begin(edit);
      fake.mockRejectedValueOnce(new Error('secret response'));
      const rejected = await fail.callback();
      expect(rejected.status).toBe(400);
      expect(await rejected.text()).not.toContain('secret response');
      expect(await first.testResult(auth, id, { testId: fail.testId })).toEqual(
        { status: 'failed' },
      );
      const replacement = await begin(edit);
      expect((await replacement.callback()).status).toBe(200);
      expect(await first.lookup(id)).toEqual(p);
      expect(
        JSON.stringify(await db.collection('audit').find().toArray()),
      ).not.toContain('replacement');
      await first.change(req, 'save', id, {
        ...edit,
        configuration: { name: 'Concurrent', allowed: ['example.com'] },
      });
      expect(
        await first.testResult(auth, id, { testId: replacement.testId }),
      ).toEqual({ status: 'invalidated' });
      expect(
        (await post(base + '/save', { ...edit, testId: replacement.testId }))
          .status,
      ).toBe(409);
      const retry = await begin({ ...edit, revision: 2 });
      expect((await retry.callback()).status).toBe(200);
      const submitted = fake.mock.calls[
        fake.mock.calls.length - 1
      ][1] as URLSearchParams;
      expect(submitted.get('client_secret') === 'replacement').toBe(true);
      expect(
        (
          await post(base + '/save', {
            ...edit,
            revision: 2,
            testId: retry.testId,
          })
        ).status,
      ).toBe(200);
      const updated = await other.lookup(id);
      expect(
        readCredential(
          updated,
          updated.configuration.credentials,
          'clientSecret',
        ) === 'replacement',
      ).toBe(true);
      const login = modules[1].get(SsoService);
      const one = await login.createSession(
        await first.lookup('google'),
        issuer + '|1',
        'one',
        3600,
      );
      const two = await login.createSession(
        await first.lookup(id),
        issuer + '|1',
        'two',
        3600,
      );
      expect(one.userId).not.toBe(two.userId);
      expect(await members().findOne({ username: 'two' })).toMatchObject({
        type: 'openId',
        groups: [],
        technicalUser: false,
      });
      await first.change(req, 'delete', id, { revision: 3 });
      expect(await tokens().countDocuments({ providerId: id })).toBe(0);
      expect(await store().countDocuments()).toBe(1);
    } finally {
      jest.restoreAllMocks();
      await app.close();
    }
  });
});
