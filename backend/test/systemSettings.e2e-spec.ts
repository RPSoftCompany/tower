import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import { AccessTokenModule } from '../src/modules/access-token/access-token.module';
import { GroupsModule } from '../src/modules/groups/groups.module';
import { MembersModule } from '../src/modules/members/members.module';
import { hashPassword } from '../src/crypto/passwords';
import {
  AdminReauthentication,
  REAUTH_WINDOW_MS,
} from '../src/modules/system-settings/adminReauthentication';
import { SystemSettingsModule } from '../src/modules/system-settings/system-settings.module';
import { SystemSettingsService } from '../src/modules/system-settings/system-settings.service';

describe('system settings foundation', () => {
  const name = 'tower_settings_' + randomUUID();
  const password = 'fictional-settings-passphrase';
  const userId = new Types.ObjectId();
  const request = {
    __userData: { _id: userId },
    __accessToken: randomUUID(),
    ip: '127.0.0.1',
  };
  const instances: TestingModule[] = [];
  let db: Connection['db'];
  let first: SystemSettingsService;
  let second: SystemSettingsService;
  let auth: AdminReauthentication;
  let hash: string;
  const section = 'sessionPolicy';
  const change = (
    service: SystemSettingsService,
    revision: number,
    ttlSeconds = 600,
  ) => service.replace(request, section, revision, { ttlSeconds });
  const sessions = () => db.collection<any>('AccessToken');
  const records = () => db.collection<any>('systemSetting');

  beforeAll(async () => {
    hash = await hashPassword(password);
    for (let i = 0; i < 2; i++) {
      const instance = await Test.createTestingModule({
        imports: [
          MongooseModule.forRoot(process.env.DATABASE_URL, { dbName: name }),
          GroupsModule,
          AccessTokenModule,
          MembersModule,
          SystemSettingsModule,
        ],
      }).compile();
      instances.push(instance);
    }
    const connection = instances[0].get<Connection>(getConnectionToken());
    expect(connection.name).toBe(name);
    db = connection.db;
    await db
      .collection('group')
      .insertOne({ name: 'operators', roles: ['admin'] });
    first = instances[0].get(SystemSettingsService);
    second = instances[1].get(SystemSettingsService);
    auth = instances[0].get(AdminReauthentication);
  });
  afterAll(async () => {
    try {
      if (db?.databaseName === name) await db.dropDatabase();
    } finally {
      await Promise.all(instances.map((instance) => instance.close()));
    }
  });
  beforeEach(async () => {
    await records().deleteMany({});
    await db.collection('audit').deleteMany({});
    await db.collection('member').replaceOne(
      { _id: userId },
      {
        username: 'fictional-admin',
        type: 'local',
        password: hash,
        newUser: false,
        groups: ['operators'],
      },
      { upsert: true },
    );
    await sessions().replaceOne(
      { _id: request.__accessToken },
      {
        userId,
        created: new Date(),
        ttl: 3600,
      },
      { upsert: true },
    );
  });

  it('shares verified local proof across instances only on the originating session', async () => {
    expect(await first.read(request, section)).toBeNull();
    await expect(change(first, 0)).rejects.toMatchObject({ status: 403 });
    await expect(auth.verifyLocal(request, 'incorrect')).rejects.toMatchObject({
      status: 401,
    });
    await expect(change(first, 0)).rejects.toMatchObject({ status: 403 });
    await auth.verifyLocal(request, password);
    expect(await sessions().countDocuments()).toBe(1);
    const result = await change(second, 0);
    expect(result).toEqual({
      section,
      revision: 1,
      schemaVersion: 1,
      value: { ttlSeconds: 600 },
    });
    await records().updateOne(
      { _id: section },
      { $set: { privateData: 'secret' } },
    );
    expect(await first.read(request, section)).toEqual(result);
    const audit = await db.collection('audit').findOne({});
    expect(audit.userId).toEqual(userId);
    expect(JSON.parse(audit.body)).toEqual({
      revision: 1,
      fields: ['ttlSeconds'],
    });
    for (const secret of [
      password,
      hash,
      request.__accessToken,
      'privateData',
    ]) {
      expect(JSON.stringify([result, audit])).not.toContain(secret);
    }
    const other = randomUUID();
    await sessions().insertOne({
      _id: other,
      userId,
      ttl: 3600,
      created: new Date(),
    });
    await expect(
      second.replace({ ...request, __accessToken: other }, section, 1, {
        ttlSeconds: 900,
      }),
    ).rejects.toMatchObject({ status: 403 });
    await sessions().deleteOne({ _id: other });
    await sessions().deleteOne({ _id: request.__accessToken });
    await expect(change(second, 1)).rejects.toMatchObject({ status: 403 });
  });

  it.each([
    { type: 'openId' },
    { type: 'ldap' },
    { technicalUser: true },
    { blocked: true },
    { temporaryBlocked: true },
    { newUser: true },
    { groups: [] },
  ])('denies fresh proof and writes after %p', async (update) => {
    await sessions().updateOne(
      {},
      { $currentDate: { localReauthenticatedAt: true } },
    );
    await db.collection('member').updateOne({ _id: userId }, { $set: update });
    await expect(auth.verifyLocal(request, password)).rejects.toMatchObject({
      status: 403,
    });
    await expect(change(first, 0)).rejects.toMatchObject({ status: 403 });
    expect(await records().countDocuments()).toBe(0);
  });

  it('rejects expired, future, permanent and mismatched proofs', async () => {
    expect(REAUTH_WINDOW_MS).toBe(300000);
    for (const update of [
      { localReauthenticatedAt: new Date(Date.now() - 300000) },
      { localReauthenticatedAt: new Date(Date.now() + 60000) },
      { localReauthenticatedAt: new Date(), ttl: -1 },
      { ttl: 1, created: new Date(0) },
      { ttl: 3600, created: new Date(), userId: new Types.ObjectId() },
    ]) {
      await sessions().updateOne({}, { $set: update });
      await expect(change(second, 0)).rejects.toMatchObject({ status: 403 });
    }
  });

  it('serializes competing creates and updates across independent Nest connections', async () => {
    // Include the first write on an installation without a settings collection.
    if (await db.listCollections({ name: 'systemSetting' }).hasNext()) {
      await records().drop();
    }
    await auth.verifyLocal(request, password);
    for (const revision of [0, 1, 2]) {
      const outcomes = await Promise.allSettled([
        change(first, revision, 600),
        change(second, revision, 700),
      ]);
      expect(outcomes.filter((el) => el.status === 'fulfilled')).toHaveLength(
        1,
      );
      expect(outcomes.find((el) => el.status === 'rejected')).toMatchObject({
        reason: { status: 409 },
      });
      expect(await first.read(request, section)).toEqual(
        await second.read(request, section),
      );
      expect((await second.read(request, section)).revision).toBe(revision + 1);
      expect(await db.collection('audit').countDocuments()).toBe(revision + 1);
    }
  });

  it('aborts on real audit rejection and allows retry at the same revision', async () => {
    await auth.verifyLocal(request, password);
    await change(first, 0);
    await db.command({
      collMod: 'audit',
      validator: { entity: { $ne: 'systemSettings' } },
    });
    try {
      await expect(change(second, 1, 900)).rejects.toMatchObject({
        status: 503,
      });
      expect(await first.read(request, section)).toMatchObject({
        revision: 1,
        value: { ttlSeconds: 600 },
      });
      expect(await db.collection('audit').countDocuments()).toBe(1);
    } finally {
      await db.command({ collMod: 'audit', validator: {} });
    }
    expect((await change(second, 1, 900)).revision).toBe(2);
  });

  it('validates typed sections and fails closed on unsupported stored data', async () => {
    await auth.verifyLocal(request, password);
    const policy = {
      temporaryBlockingEnabled: false,
      invalidAttempts: 3,
      blockDurationSeconds: 900,
      ipFailureLimit: 0,
    };
    expect(
      (await first.replace(request, 'accountSecurity', 0, policy)).value,
    ).toEqual(policy);
    for (const input of [
      { ttlSeconds: 0 },
      { ttlSeconds: '1' },
      { ttlSeconds: 1.5 },
      { ttlSeconds: 10, extra: 'unsafe' },
      null,
    ]) {
      await expect(
        first.replace(request, section, 0, input as any),
      ).rejects.toMatchObject({ status: 400 });
    }
    for (const revision of [-1, 0.5, Number.MAX_SAFE_INTEGER]) {
      await expect(change(first, revision)).rejects.toMatchObject({
        status: 400,
      });
    }
    await expect(first.read(request, '__proto__' as any)).rejects.toMatchObject(
      { status: 400 },
    );
    await change(first, 0);
    for (const fields of [
      { schemaVersion: 2 },
      { schemaVersion: 1, value: { ttlSeconds: 'invalid' } },
    ]) {
      await records().updateOne({ _id: section }, { $set: fields });
      await expect(first.read(request, section)).rejects.toMatchObject({
        status: 503,
      });
      await expect(change(second, 1)).rejects.toMatchObject({ status: 503 });
    }
  });
});
