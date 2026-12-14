import axios from 'axios';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import { Audit } from '../src/modules/audits/audits.schema';
import { beforeAllHelper } from './helpers/beforeAllHelper';

const HOST = process.env.HOST ? process.env.HOST : 'localhost';
const PORT = process.env.PORT ? process.env.PORT : '3000';
const axiosHost = `http://${HOST}:${PORT}`;

// Fictional and unique, so any appearance is a leak
const S = {
  password: 'fict-pw-9Wd3Rk7Q',
  ldap: 'fict-ldap-4Tn8Jb2X',
  variable: 'fict-var-6Hm1Zc5P',
  header: 'fict-hdr-2Yq7Lf0S',
  queryToken: 'fict-qtok-8Gv4Ne3A',
  malformed: 'fict-mal-1Kx6Ud9H',
  error: 'fict-err-5Bs2Wo8M',
  path: 'fict-path-3Ra9Ty4E',
  newQuery: 'fict-new-7Pe5Ig1V',
  // Forms no credential name or pattern recognizes
  phrase: 'violet-anchor-fict-tundra-Ze48',
  symbols: 'fict~P3!q%Wd',
  spaced: 'f i c t 5 2 8 0 q x',
};
const SECRETS = Object.values(S);

const expectNoSecret = (value: unknown) => {
  const text = JSON.stringify(value);

  for (const secret of SECRETS) {
    expect(text).not.toContain(secret);
  }
};

describe('Audit events (e2e)', () => {
  const RUN = `qaaudit${Date.now()}`;
  // Records with free-text errors, apart from those counted by RUN
  const HISTORY = `qahistory${Date.now()}`;
  const deletedWithName = new Types.ObjectId();
  const deletedWithoutName = new Types.ObjectId();
  const pathOwner = new Types.ObjectId();
  const ids: Record<string, string> = {};

  let auditModel: Model<Audit>;
  let membersService: MembersService;
  let groupsService: GroupsService;
  let userId: string;
  let groupId: string;
  let token: string;

  const admin = () => ({ headers: { Authorization: `Bearer ${token}` } });
  const get = async (path: string, config: any = admin()) =>
    axios.get(`${axiosHost}${path}`, { ...config, validateStatus: () => true });
  const legacy = (path: string, filter: any) =>
    get(`${path}?filter=${encodeURIComponent(JSON.stringify(filter))}`);
  const events = (params: Record<string, string>) =>
    get(`/audits/events?${new URLSearchParams(params)}`);

  beforeAll(async () => {
    const all = await beforeAllHelper();

    membersService = all.membersService;
    groupsService = all.groupsService;
    userId = all.userId;
    groupId = all.groupId;
    auditModel = all.module.get(getModelToken(Audit.name));

    token = (
      await axios.post(`${axiosHost}/members/login`, {
        username: 'admin',
        password: 'admin',
      })
    ).data.id;

    // Records as Tower 3.6 and 3.7 saved them: no username, no redaction
    // (the oldest is hours old: the test backend expires records after a day)
    const now = Date.now();
    const fixtures = {
      raw: {
        entity: 'connections',
        url: `/connections/${RUN}`,
        method: 'POST',
        userId: deletedWithName,
        query: JSON.stringify({ access_token: S.queryToken }),
        body: JSON.stringify({
          items: [
            { url: 'ldap://x', bindCredentials: S.ldap, password: S.password },
          ],
          headers: [{ name: 'X-Key', value: S.header }],
          variables: [{ name: 'db', type: 'password', value: S.variable }],
        }),
        status: 'SUCCESS',
        statusCode: 201,
        date: new Date(now - 1000),
      },
      malformed: {
        entity: 'configurations',
        url: `/configurations/${RUN}`,
        method: 'PUT',
        userId: deletedWithoutName,
        query: `{"filter":"${S.malformed}`,
        body: `{"password":"${S.malformed}"`,
        status: 'ERROR',
        statusCode: -1,
        errorDescription: `Vault refused token=${S.error}`,
        date: new Date(now - 2000),
      },
      masked: {
        entity: 'members',
        url: `/members/${RUN}`,
        method: 'PATCH',
        userId: new Types.ObjectId(userId),
        username: 'renamedLater',
        query: '{}',
        body: JSON.stringify({ password: '***', display: '***' }),
        status: 'ERROR',
        statusCode: 200,
        errorDescription: `{"message":"x","secret":"${S.error}"}`,
        date: new Date(now - 3000),
      },
      path: {
        entity: 'v1',
        url: `/v1/${RUN}/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.${S.path}`,
        method: 'GET',
        userId: pathOwner,
        query: '{}',
        status: 'SUCCESS',
        statusCode: 200,
        date: new Date(now - 4000),
      },
      old: {
        entity: 'connections',
        url: `/connections/${RUN}/old`,
        method: 'GET',
        query: '{}',
        status: 'ERROR',
        statusCode: 401,
        errorDescription: 'Unauthorized',
        date: new Date(now - 3 * 3600 * 1000),
      },
    };

    // Free-text errors: before 4.0, and of a 4.0 build before errors were
    // saved as summaries
    Object.assign(fixtures, {
      historicalError: {
        entity: 'connections',
        url: `/connections/${HISTORY}/text`,
        method: 'POST',
        query: '{}',
        status: 'ERROR',
        statusCode: 500,
        errorDescription: `vault unreachable, used ${S.phrase} and ${S.symbols}`,
        date: new Date(now - 5000),
      },
      unstructuredError: {
        entity: 'connections',
        url: `/connections/${HISTORY}/v1`,
        method: 'PATCH',
        query: '{}',
        status: 'ERROR',
        statusCode: 502,
        errorDescription: `{"message":"bind refused: ${S.spaced}"}`,
        redaction: {
          version: 1,
          url: false,
          query: false,
          body: false,
          errorDescription: false,
        },
        date: new Date(now - 6000),
      },
    });

    for (const [name, fixture] of Object.entries(fixtures)) {
      const { insertedId } = await auditModel.collection.insertOne(fixture);
      ids[name] = `${insertedId}`;
    }

    // A request recorded now, with a credential in its query
    await get(
      `/configurationModels?filter=${encodeURIComponent(
        JSON.stringify({ where: { name: RUN, secretAccessKey: S.newQuery } }),
      )}`,
    );
    // The audit is written after the response
    await new Promise((resolve) => setTimeout(resolve, 500));
  });

  afterAll(async () => {
    await auditModel.collection.deleteMany({
      $or: [{ url: { $regex: RUN } }, { query: { $regex: RUN } }],
    });
    await membersService.deleteUser(userId);
    await groupsService.remove(groupId);
  });

  describe('authorization', () => {
    it.each([
      '/audits/events',
      '/audits/facets',
      '/audits/events/000000000000000000000000',
    ])('%s needs a user', async (path) => {
      expect((await get(path, {})).status).toBe(401);
    });

    it('needs the admin role', async () => {
      await groupsService.removeRoleFromGroup(groupId, 'admin');
      const user = { auth: { username: 'localTest', password: 'localTest' } };

      for (const path of [
        '/audits/events',
        '/audits/facets',
        `/audits/events/${ids.raw}`,
        '/audits',
        '/audits/count',
      ]) {
        const response = await get(path, user);
        expect(response.status).toBe(403);
        expectNoSecret(response.data);
      }
    });
  });

  describe('new records', () => {
    it('are saved without credentials, with the user name and redaction', async () => {
      const record: any = await auditModel.collection.findOne({
        entity: 'configurationModels',
        query: { $regex: RUN },
      });

      expect(record).toBeTruthy();
      expectNoSecret(record);
      expect(record.query).toContain('[REDACTED]');
      expect(record.username).toBe('admin');
      expect(record.redaction).toMatchObject({
        version: 2,
        errorFormat: 'structured',
        query: true,
        body: false,
      });
    });

    it('say values were removed before saving', async () => {
      const record: any = await auditModel.collection.findOne({
        query: { $regex: RUN },
      });
      const response = await get(`/audits/events/${record._id}`);

      expect(response.data.redactionRecorded).toBe(true);
      expect(response.data.query).toMatchObject({
        state: 'recorded',
        redactedBeforeSaving: true,
      });
      expect(response.data.body).toEqual({ state: 'notRecorded' });
      expect(response.data.user).toMatchObject({
        kind: 'user',
        username: 'admin',
        usernameSource: 'recorded',
      });
    });
  });

  describe('GET /audits/events', () => {
    it('finds the events of the search, newest first, without payloads', async () => {
      const response = await events({ q: RUN, from: '2000-01-01T00:00:00Z' });

      expect(response.status).toBe(200);
      expectNoSecret(response.data);
      // The path that may hold a credential is not searched
      expect(response.data.items.map((el) => el.id)).toEqual([
        ids.raw,
        ids.malformed,
        ids.masked,
        ids.old,
      ]);
      expect(response.data.total).toBe(4);
      expect(Object.keys(response.data.items[0]).sort()).toEqual(
        [
          'date',
          'entity',
          'id',
          'method',
          'status',
          'statusCode',
          'url',
          'user',
        ].sort(),
      );
    });

    it('applies every filter to the items and the total', async () => {
      const cases: Array<[Record<string, string>, string[]]> = [
        [{ outcome: 'failure' }, [ids.malformed, ids.masked, ids.old]],
        [{ notMethod: 'GET' }, [ids.raw, ids.malformed, ids.masked]],
        [{ method: 'PATCH' }, [ids.masked]],
        [{ statusCode: '2xx' }, [ids.raw, ids.masked]],
        [{ statusCode: '401' }, [ids.old]],
        [{ statusCode: 'unknown' }, [ids.malformed]],
        [{ entity: 'connections' }, [ids.raw, ids.old]],
        [{ user: `${deletedWithName}` }, [ids.raw]],
        [{ user: 'none' }, [ids.old]],
        [
          { from: new Date(Date.now() - 2 * 3600 * 1000).toISOString() },
          [ids.raw, ids.malformed, ids.masked],
        ],
        [{ to: new Date(Date.now() - 3600 * 1000).toISOString() }, [ids.old]],
      ];

      for (const [params, expected] of cases) {
        const response = await events({ q: RUN, ...params });

        expect([params, response.data.items.map((el) => el.id)]).toEqual([
          params,
          expected,
        ]);
        expect(response.data.total).toBe(expected.length);
      }
    });

    it('orders by each field, stably, and pages', async () => {
      for (const sort of ['date', 'user', 'method', 'entity', 'outcome']) {
        for (const order of ['asc', 'desc']) {
          const first = await events({ q: RUN, sort, order });
          const again = await events({ q: RUN, sort, order });

          expect(first.status).toBe(200);
          expect(first.data.items.map((el) => el.id)).toEqual(
            again.data.items.map((el) => el.id),
          );
        }
      }

      const page = await events({ q: RUN, limit: '2', skip: '2' });
      expect(page.data.items.map((el) => el.id)).toEqual([ids.masked, ids.old]);
      expect(page.data.total).toBe(4);
      expect((await events({ limit: '101' })).status).toBe(400);
    });

    it('cannot be used to find credentials', async () => {
      for (const secret of SECRETS) {
        const response = await events({ q: secret });

        expect(response.data.total).toBe(0);
      }

      // Not even a part of the path that is withheld
      expect((await events({ q: S.path.slice(0, 12) })).data.total).toBe(0);
      expect((await events({ q: 'eyJhbGciOiJIUzI1NiJ9' })).data.total).toBe(0);
    });

    it('shows every kind of user', async () => {
      const users = Object.fromEntries(
        (await events({ q: RUN })).data.items.map((el) => [el.id, el.user]),
      );

      expect(users[ids.raw]).toEqual({
        kind: 'deletedUser',
        id: `${deletedWithName}`,
      });
      expect(users[ids.masked]).toEqual({
        kind: 'user',
        id: userId,
        username: 'renamedLater',
        usernameSource: 'recorded',
      });
      expect(users[ids.old]).toEqual({ kind: 'anonymous' });

      const path = await events({ user: `${pathOwner}` });
      expectNoSecret(path.data);
      expect(path.data.items[0].url).toContain('[REDACTED]');
    });
  });

  describe('GET /audits/events/:id', () => {
    it('returns a pre-3.7 body without credentials', async () => {
      const response = await get(`/audits/events/${ids.raw}`);

      expect(response.status).toBe(200);
      expectNoSecret(response.data);
      expect(response.data.redactionRecorded).toBe(false);
      expect(response.data.body).toMatchObject({
        state: 'recorded',
        format: 'json',
        redactedBeforeSaving: null,
        redactedOnReading: true,
      });
      expect(response.data.query).toMatchObject({ redactedOnReading: true });
      expect(response.data.error).toEqual({ state: 'notRecorded' });
    });

    it('withholds what cannot be checked, and historical errors', async () => {
      const response = await get(`/audits/events/${ids.malformed}`);

      expectNoSecret(response.data);
      expect(response.data.body).toEqual({
        state: 'withheld',
        reason: 'unparseable',
      });
      expect(response.data.query).toEqual({
        state: 'withheld',
        reason: 'unparseable',
      });
      expect(response.data.error).toEqual({
        state: 'withheld',
        reason: 'historical',
      });
      expect(response.data.statusCode).toBeNull();
    });

    it('keeps the recorded outcome and recognizes 3.7 masks', async () => {
      const response = await get(`/audits/events/${ids.masked}`);

      expectNoSecret(response.data);
      expect(response.data).toMatchObject({ status: 'ERROR', statusCode: 200 });
      expect(response.data.body).toMatchObject({ redactedBeforeSaving: true });
      expect(JSON.parse(response.data.body.text)).toEqual({
        password: '[REDACTED]',
        display: '***',
      });
      expect(response.data.query).toEqual({ state: 'empty' });
    });

    it('withholds credentials of paths', async () => {
      const response = await get(`/audits/events/${ids.path}`);

      expectNoSecret(response.data);
      expect(response.data.urlRedacted).toBe(true);
    });

    it('answers 404 for unknown events', async () => {
      expect(
        (await get('/audits/events/000000000000000000000000')).status,
      ).toBe(404);
      expect((await get('/audits/events/x')).status).toBe(404);
    });
  });

  describe('error descriptions', () => {
    it.each(['historicalError', 'unstructuredError'])(
      'are withheld when saved as free text: %s',
      async (name) => {
        const response = await get(`/audits/events/${ids[name]}`);

        expect(response.status).toBe(200);
        expectNoSecret(response.data);
        expect(response.data.error).toEqual({
          state: 'withheld',
          reason: 'historical',
        });
        // The rest of the event stays
        expect(response.data).toMatchObject({
          status: 'ERROR',
          statusCode: name === 'historicalError' ? 500 : 502,
          entity: 'connections',
        });
        expect(response.data.query).toEqual({ state: 'empty' });
      },
    );

    it('are withheld by the legacy API too', async () => {
      const response = await legacy('/audits', {
        where: { url: { like: HISTORY } },
      });

      expect(response.status).toBe(200);
      expect(response.data.length).toBe(2);
      expectNoSecret(response.data);
      for (const record of response.data) {
        expect(record.errorDescription).toBe('[REDACTED]');
        expect(record.status).toBe('ERROR');
      }
    });

    it('are saved as a summary, without arbitrary messages', async () => {
      const search = (searchText: string) =>
        get(
          `/configurations/findVariable?${new URLSearchParams({
            searchText,
            valueOrName: 'true',
            isRegex: 'true',
          })}`,
        );
      // The message of this error repeats the expression given
      const unusual = `fict-rx-Wb71Ka9C ${S.spaced}((`;
      expect((await search(unusual)).status).toBe(400);
      // And this one is a literal of Tower
      expect((await search('x'.repeat(1001))).status).toBe(400);
      await new Promise((resolve) => setTimeout(resolve, 300));

      const [kept, omitted]: any[] = await auditModel.collection
        .find({ url: '/configurations/findVariable', status: 'ERROR' })
        .sort({ date: -1 })
        .limit(2)
        .toArray();

      expect(JSON.stringify(omitted)).not.toContain('fict-rx-Wb71Ka9C');
      expectNoSecret(omitted);
      expect(JSON.parse(omitted.errorDescription)).toEqual({
        type: 'BadRequestException',
      });
      expect(omitted.redaction).toMatchObject({
        errorFormat: 'structured',
        errorDescription: true,
      });
      expect(JSON.parse(kept.errorDescription)).toEqual({
        type: 'BadRequestException',
        message: 'The search text is too long',
      });

      const detail = await get(`/audits/events/${omitted._id}`);
      expect(JSON.stringify(detail.data)).not.toContain('fict-rx-Wb71Ka9C');
      expect(detail.data.error).toMatchObject({
        state: 'recorded',
        format: 'json',
        redactedBeforeSaving: true,
      });
      expect(
        (await get(`/audits/events/${kept._id}`)).data.error.text,
      ).toContain('The search text is too long');
    });
  });

  describe('GET /audits/facets', () => {
    it('lists values, deleted users included, without credentials', async () => {
      const response = await get('/audits/facets');

      expect(response.status).toBe(200);
      expectNoSecret(response.data);
      expect(response.data.statusCodes).toContain('unknown');
      expect(response.data.statusCodes).not.toContain(-1);
      expect(response.data.entities).toContain('connections');
      expect(response.data.users).toContainEqual({
        kind: 'deletedUser',
        id: `${deletedWithName}`,
      });
      expect(response.data.users).toContainEqual({ kind: 'anonymous' });
      expect(JSON.stringify(response.data)).not.toMatch(/"count"/);
    });
  });

  describe('legacy GET /audits and /audits/count', () => {
    it('return records without credentials', async () => {
      const response = await legacy('/audits', {
        where: { url: { like: RUN } },
        fields: { url: true, body: true, query: true, errorDescription: true },
      });

      expect(response.status).toBe(200);
      expect(response.data.length).toBe(4);
      expectNoSecret(response.data);
      expect(
        response.data.find(
          (el) => el.url.endsWith(RUN) && el.url.startsWith('/configurations'),
        ).body,
      ).toBe('[REDACTED]');
    });

    it('return the legacy shape', async () => {
      const [record] = (
        await legacy('/audits', { where: { url: `/connections/${RUN}` } })
      ).data;

      expect(record).toMatchObject({
        entity: 'connections',
        method: 'POST',
        status: 'SUCCESS',
        statusCode: '201',
      });
      expect(typeof record.date).toBe('string');
      expect(typeof record.body).toBe('string');
    });

    it.each([
      { body: { like: S.password } },
      { query: { ilike: 'token' } },
      { errorDescription: { $exists: true } },
      { or: [{ body: { $regex: S.ldap } }] },
      { and: [{ url: { like: RUN } }, { or: [{ body: { like: 'x' } }] }] },
    ])('refuse to match payloads: %j', async (where) => {
      for (const path of ['/audits', '/audits/count']) {
        const response = await legacy(path, { where });

        expect(response.status).toBe(400);
        expectNoSecret(response.data);
      }
    });

    it('refuse to order or select by payloads', async () => {
      expect((await legacy('/audits', { order: 'body ASC' })).status).toBe(400);
      expect(
        (await legacy('/audits', { fields: { redaction: true } })).status,
      ).toBe(400);
    });

    it('cannot count or match a withheld path', async () => {
      const count = await legacy('/audits/count', {
        where: { url: { like: S.path } },
      });

      expect(count.data.count).toBe(0);
    });

    it('count what find returns, also by user', async () => {
      for (const where of [
        { user: 'renamedLater' },
        { user: { ilike: 'RENAMED' } },
        { and: [{ url: { like: RUN } }, { statusCode: { $gte: 400 } }] },
        {
          url: { like: RUN },
          date: { $gte: new Date(Date.now() - 86400000).toISOString() },
        },
      ]) {
        const found = await legacy('/audits', { where });
        const counted = await legacy('/audits/count', { where });

        expect(found.status).toBe(200);
        expect(counted.data.count).toBe(found.data.length);
        expect(found.data.length).toBeGreaterThan(0);
      }
    });

    it('return at most 1000 records', async () => {
      const response = await legacy('/audits', { limit: 5000 });

      expect(response.data.length).toBeLessThanOrEqual(1000);
    });
  });
});
