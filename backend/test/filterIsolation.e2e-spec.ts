import axios from 'axios';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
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
    await db.collection('Role').deleteMany({ name: ROLE });
  };

  beforeAll(async () => {
    const all = await beforeAllHelper([], ['configuration.view']);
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
      await setRoles(['configuration.view']);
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
    ]) {
      expect((await candidates(more)).status).toBe(400);
    }
  });
});
