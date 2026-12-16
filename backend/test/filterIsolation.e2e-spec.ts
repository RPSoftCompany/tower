import axios from 'axios';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import { prepareAggregateArray } from '../src/helpers/filterTranslator';
import { beforeAllHelper } from './helpers/beforeAllHelper';

// A user who may not see a configuration learns nothing about it: neither its
// values in an answer, nor anything that depends on them, such as an error
describe('Filters and hidden configurations (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const axiosHost = `http://${HOST}:${PORT}`;
  const ROLE = 'configurationModel.FltEnvironment.prod.view';
  const VALUE = 'Zebra';

  let token: string;
  let membersService: MembersService;
  let groupsService: GroupsService;
  let userId: string;
  let groupId: string;
  let db: Connection;

  const request = (method: string, path: string, data?: any) =>
    axios({
      method,
      url: `${axiosHost}${path}`,
      data,
      headers: { Authorization: `Bearer ${token}` },
      validateStatus: () => true,
      transformResponse: (el) => el,
    });

  const filtered = (path: string, where: any) =>
    request(
      'get',
      `${path}?filter=${encodeURIComponent(JSON.stringify({ where }))}`,
    );

  const remove = async () => {
    for (const name of [
      'configuration',
      'maxConfiguration',
      'constantVariable',
      'maxConstantVariable',
    ]) {
      await db
        .collection(name)
        .deleteMany({ FltEnvironment: { $in: ['dev', 'prod', 'test'] } });
    }
    await db.collection('baseConfiguration').deleteMany({
      name: 'FltEnvironment',
    });
    await db.collection('promotion').deleteMany({ base: 'FltEnvironment' });
    await db.collection('configurationModel').deleteMany({
      base: 'FltEnvironment',
    });
    await db.collection('execution').deleteMany({ correlationId: 'flt' });
    await db.collection('Role').deleteMany({ name: ROLE });
  };

  beforeAll(async () => {
    const all = await beforeAllHelper(
      [],
      ['configuration.view', 'configurationModel.view'],
    );
    membersService = all.membersService;
    groupsService = all.groupsService;
    userId = all.userId;
    groupId = all.groupId;
    db = all.module.get(getConnectionToken());
    await remove();

    await db.collection('baseConfiguration').insertOne({
      name: 'FltEnvironment',
      sequenceNumber: 91,
      icon: 'TEST',
    });
    await db.collection('Role').insertOne({ name: ROLE });
    await db.collection('promotion').insertOne({
      base: 'FltEnvironment',
      fromModel: 'prod',
      toModels: ['test'],
    });
    for (const [FltEnvironment, value] of [
      ['prod', VALUE],
      ['dev', 'open'],
    ]) {
      const record = {
        FltEnvironment,
        __metadata: { FltEnvironment },
        version: 1,
        promoted: true,
        effectiveDate: new Date(),
        variables: [{ name: 'a', type: 'string', value }],
      };
      for (const name of [
        'configuration',
        'maxConfiguration',
        'constantVariable',
        'maxConstantVariable',
      ]) {
        await db
          .collection(name)
          .insertOne({ ...record, _id: new Types.ObjectId() });
      }
      await db.collection('configurationModel').insertOne({
        base: 'FltEnvironment',
        name: FltEnvironment,
        rules: [],
        restrictions: [],
        options: {},
      });
      await db.collection('execution').insertOne({
        correlationId: 'flt',
        trigger: 'configuration',
        integration: 'Hook',
        connectionId: 'c',
        definition: 1,
        destination: `to ${value}`,
        configurationId: 'c',
        version: 1,
        outcome: 'succeeded',
        createdAt: new Date(),
        instance: 'secret-instance',
        bases: { FltEnvironment },
      });
    }

    token = (
      await axios.post(`${axiosHost}/members/login`, {
        username: 'localTest',
        password: 'localTest',
      })
    ).data.id;
  });

  afterAll(async () => {
    await remove();
    await membersService.deleteUser(userId);
    await groupsService.remove(groupId);
  });

  // An expression that fails only on the hidden record, and only when its
  // value starts with the guess
  const failsWhen = (guess: string) => ({
    $expr: {
      $cond: [
        {
          $and: [
            { $eq: ['$FltEnvironment', 'prod'] },
            {
              $regexMatch: {
                input: { $arrayElemAt: ['$variables.value', 0] },
                regex: `^${guess}`,
              },
            },
          ],
        },
        { $eq: [{ $toInt: '$FltEnvironment' }, 1] },
        true,
      ],
    },
  });
  const script = {
    $expr: {
      $function: { body: 'function () { return true; }', args: [], lang: 'js' },
    },
  };

  it('does not return the hidden records', async () => {
    for (const path of ['/configurations', '/constantVariables']) {
      const response = await filtered(path, {
        FltEnvironment: { $in: ['dev', 'prod'] },
      });
      expect(response.status).toBe(200);
      expect(response.data).toContain('open');
      expect(response.data).not.toContain(VALUE);
    }
  });

  describe.each([
    '/configurations',
    '/configurations/count',
    '/constantVariables',
    '/constantVariables/count',
  ])('GET %s', (path) => {
    it.each([
      ['directly', (el: any) => el],
      ['in or', (el: any) => ({ and: [{ $or: [el, { version: 9 }] }] })],
      ['in $nor', (el: any) => ({ $nor: [{ $nor: [{ $or: [el] }] }] })],
    ])('answers the same whatever the value is, %s', async (_, wrap) => {
      const answers = [];
      for (const guess of ['Z', 'Y']) {
        const response = await filtered(path, wrap(failsWhen(guess)));
        answers.push([response.status, response.data]);
      }
      expect(answers[0]).toEqual(answers[1]);
      expect(answers[0][0]).toBe(400);
    });

    it('runs no script in the database', async () => {
      expect((await filtered(path, script)).status).toBe(400);
    });
  });

  it.each([
    '/configurations/findByDate',
    '/constantVariables/findByDate',
    '/constantVariables/findLatest',
  ])('GET %s refuses expressions and scripts', async (path) => {
    for (const filter of [failsWhen('Z'), script]) {
      const response = await request(
        'get',
        `${path}?filter=${encodeURIComponent(JSON.stringify(filter))}`,
      );
      expect(response.status).toBe(400);
    }
  });

  // Whatever condition gets through the contract, now or later
  it('evaluates no condition of a user on a hidden record', async () => {
    const hidden = { $nor: [{ FltEnvironment: 'prod' }] };
    const run = (stages: any[]) =>
      db
        .collection('configuration')
        .aggregate(stages)
        .toArray()
        .then(
          (el) => el.length,
          (e) => e.codeName,
        );
    const where = {
      $or: [{ $and: [{ version: 1 }, failsWhen('Z')] }, { version: 9 }],
    };

    // It would be, with conditions that only follow each other
    expect(await run([{ $match: hidden }, { $match: where }])).toBe(
      'ConversionFailure',
    );
    for (const filter of [
      { where },
      { where, order: { version: -1 }, limit: 1 },
      { where: { version: 1, ...where }, skip: 0 },
    ]) {
      expect(await run(prepareAggregateArray(hidden, filter))).toBe(1);
    }
  });

  it('counts and pages only records the user may see', async () => {
    const all = { FltEnvironment: { $in: ['dev', 'prod'] } };
    for (const path of ['/configurations', '/constantVariables']) {
      expect(+(await filtered(`${path}/count`, all)).data).toBe(1);
      const page = async (skip: number) =>
        JSON.parse(
          (
            await request(
              'get',
              `${path}?filter=${encodeURIComponent(
                JSON.stringify({
                  where: all,
                  order: 'FltEnvironment DESC',
                  skip,
                  limit: 1,
                }),
              )}`,
            )
          ).data,
        ).map((el: any) => el.FltEnvironment);
      // prod would be the first
      expect(await page(0)).toEqual(['dev']);
      expect(await page(1)).toEqual([]);
    }
  });

  it('hides deliveries of hidden configurations', async () => {
    const list = await filtered('/executions', { correlationId: 'flt' });
    expect(list.status).toBe(200);
    expect(JSON.parse(list.data).map((el: any) => el.destination)).toEqual([
      'to open',
    ]);
    expect(list.data).not.toContain('secret-instance');
    const count = await filtered('/executions/count', {
      correlationId: 'flt',
      destination: { ilike: 'z|open' },
    });
    expect(JSON.parse(count.data)).toEqual({ count: 1 });
    // Times and ids are given as texts
    for (const [from, found] of [
      ['2000-01-01T00:00:00Z', 1],
      ['2999-01-01T00:00:00Z', 0],
    ]) {
      const since = await filtered('/executions/count', {
        correlationId: 'flt',
        createdAt: { $gte: from },
      });
      expect(JSON.parse(since.data)).toEqual({ count: found });
    }
    for (const where of [{ instance: 'secret-instance' }, script]) {
      expect((await filtered('/executions', where)).status).toBe(400);
    }
  });

  it('does not take roles from a filter', async () => {
    const base = { base: 'FltEnvironment' };
    const count = (filter: any) =>
      request(
        'get',
        `/configurationModels/count?filter=${encodeURIComponent(JSON.stringify(filter))}`,
      );
    expect((await count(['admin'])).status).toBe(400);
    expect(+(await count({ where: base })).data).toBe(1);
  });

  it.each([
    ['/configurations', { 'variables.value': 'x' }],
    ['/configurations', { variables: { $elemMatch: { value: 'x' } } }],
    ['/constantVariables', { 'variables.value': { $regex: '^tv3' } }],
    ['/configurationModels', { 'restrictions.FltEnvironment': 'prod' }],
  ])('GET %s refuses the condition %j', async (path, where) => {
    const response = await filtered(path, where);
    expect(response.status).toBe(400);
    expect(response.data).toContain('not allowed in filters');
  });

  it('refuses filters of bases too', async () => {
    const response = await filtered('/baseConfigurations', script);
    expect(response.status).toBe(400);
  });

  it('says nothing of the database when a query fails', async () => {
    // Valid here, not in MongoDB
    const response = await filtered('/configurations', {
      FltEnvironment: { $regex: '[^]' },
    });
    expect(response.status).toBe(500);
    expect(JSON.parse(response.data)).toEqual({
      statusCode: 500,
      message: 'Internal Server Error',
    });
  });

  it('marks a version for promotion only with modify permissions', async () => {
    const MODIFY = 'configurationModel.FltEnvironment.dev.modify';
    const version: any = await db
      .collection('configuration')
      .findOne({ FltEnvironment: 'dev' });
    const mark = () =>
      request('post', `/configurations/${version._id}/promote`, {});
    const setRoles = (roles: string[]) =>
      db
        .collection('group')
        .updateOne({ name: 'localTestingGroup' }, { $set: { roles } });
    const general = ['configuration.view', 'configuration.modify'];

    await db
      .collection('configuration')
      .updateOne({ _id: version._id }, { $set: { promoted: false } });
    const promoted = async () =>
      (
        (await db
          .collection('configuration')
          .findOne({ _id: version._id })) as any
      ).promoted;

    try {
      await db.collection('Role').insertOne({ name: MODIFY });
      await setRoles(general);
      expect((await mark()).status).toBe(403);
      expect(await promoted()).toBe(false);

      await setRoles([...general, MODIFY]);
      expect((await mark()).status).toBe(200);
      expect(await promoted()).toBe(true);
    } finally {
      await setRoles(['configuration.view', 'configurationModel.view']);
      await db.collection('Role').deleteMany({ name: MODIFY });
    }
  });

  it('promotion candidates refuse expressions and scripts', async () => {
    const candidates = (more: any) =>
      request('post', '/configurations/promotionCandidates', {
        FltEnvironment: 'test',
        ...more,
      });

    // The source of the promotion is hidden
    const plain = await candidates({});
    expect(plain.status).toBe(200);
    expect(JSON.parse(plain.data)).toEqual([]);

    for (const more of [
      failsWhen('Z'),
      failsWhen('Y'),
      { $or: [failsWhen('Z'), { version: 9 }] },
      script,
      { $where: 'true' },
      { unknown: 'a' },
      { FltEnvironment: { $ne: null } },
    ]) {
      expect((await candidates(more)).status).toBe(400);
    }
  });
});
