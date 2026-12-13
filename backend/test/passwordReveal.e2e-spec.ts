import axios from 'axios';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import { beforeAllHelper } from './helpers/beforeAllHelper';
import { BaseConfigurationsModule } from '../src/modules/base-configurations/base-configurations.module';
import { BaseConfigurationsService } from '../src/modules/base-configurations/base-configurations.service';
import { RolesModule } from '../src/modules/roles/roles.module';
import { RolesService } from '../src/modules/roles/roles.service';
import { useServerKeys } from './testKeys';
import { encryptVariables } from '../src/crypto/secrets';

// Reads never return values of passwords: a save keeps, copies or replaces
// them, and they are revealed one at a time (docs/cryptography-4.0.md)
describe('Passwords of configurations and constants (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const url = `http://${HOST}:${PORT}`;

  let membersService: MembersService;
  let groupsService: GroupsService;
  let bases: BaseConfigurationsService;
  let roles: RolesService;
  let db: Connection;
  let userId: string;
  let groupId: string;
  let roleId: string;
  let token: string;
  let hiddenId: string;

  const DEV = { Project: 'revshop', Environment: 'revdev' };
  const PROD = { Project: 'revshop', Environment: 'revprod' };
  const HIDDEN = { Project: 'revhidden', Environment: 'revdev' };

  const call = (method: string, path: string, data?: unknown) =>
    axios.request({
      method,
      url: `${url}${path}`,
      data,
      headers: { Authorization: `Bearer ${token}` },
      validateStatus: () => true,
    });

  const save = (models: object, variables: unknown[], basedOnVersion = 0) =>
    call('post', '/configurations', { ...models, variables, basedOnVersion });

  const reveal = (id: string, name: string, kind = 'configurations') =>
    call('post', `/${kind}/${id}/reveal`, { name });

  const model = (base: string, name: string) => ({
    base,
    name,
    rules: [],
    restrictions: [],
    options: { hasRestrictions: false },
  });

  const removeSaved = async () => {
    for (const name of [
      'configuration',
      'maxConfiguration',
      'constantVariable',
      'maxConstantVariable',
    ]) {
      await db.collection(name).deleteMany({ Project: /^rev/ });
    }
    await db.collection('configurationModel').deleteMany({ name: /^rev/ });
  };

  beforeAll(async () => {
    const all = await beforeAllHelper(
      [BaseConfigurationsModule, RolesModule],
      [
        'configurationModel.view',
        'configuration.view',
        'configuration.modify',
        'constantVariable.modify',
      ],
    );
    membersService = all.membersService;
    groupsService = all.groupsService;
    userId = all.userId;
    groupId = all.groupId;
    bases = all.module.get(BaseConfigurationsService);
    roles = all.module.get(RolesService);
    db = all.module.get(getConnectionToken());
    await useServerKeys();
    await removeSaved();

    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
    await bases.create({ name: 'Project', sequenceNumber: 0, icon: 'T' });
    await bases.create({ name: 'Environment', sequenceNumber: 1, icon: 'T' });
    await db
      .collection('configurationModel')
      .insertMany([
        model('Project', 'revshop'),
        model('Project', 'revhidden'),
        model('Environment', 'revdev'),
        model('Environment', 'revprod'),
        model('Environment', 'revexport'),
      ]);

    // The user may not see the hidden project
    roleId = (
      (await roles.create({
        name: 'configurationModel.Project.revhidden.view',
      })) as any
    )._id.toString();

    const hidden = { ...HIDDEN, __metadata: { ...HIDDEN } };
    const variables = [{ name: 'P', type: 'password', value: 'hidden-pw' }];
    encryptVariables('configuration', hidden.__metadata, variables);
    hiddenId = (
      await db
        .collection('configuration')
        .insertOne({ ...hidden, version: 1, variables })
    ).insertedId.toString();

    token = (
      await axios.post(`${url}/members/login`, {
        username: 'localTest',
        password: 'localTest',
      })
    ).data.id;
  });

  afterAll(async () => {
    await removeSaved();
    await membersService.deleteUser(userId);
    await groupsService.remove(groupId);
    await roles.remove(roleId);
    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
  });

  let v1: string;
  let v2: string;

  it('saves a password and never sends it back', async () => {
    const response = await save(DEV, [
      { name: 'A', type: 'string', value: 'plain' },
      { name: 'DB', type: 'password', value: 'rev-pw-1' },
    ]);
    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.data.variables).toEqual([
      { name: 'A', type: 'string', value: 'plain' },
      { name: 'DB', type: 'password', valueConfigured: true },
    ]);
    v1 = response.data._id;

    for (const path of [
      `/configurations/${v1}`,
      `/configurations?filter=${JSON.stringify({ where: DEV })}`,
      `/configurations/findByDate?filter=${JSON.stringify(DEV)}`,
      `/configurations/findVariable?searchText=DB&valueOrName=false&isRegex=false`,
    ]) {
      const read = await call('get', path);
      expect(read.status).toBe(200);
      expect(read.headers['cache-control']).toBe('no-store');
      const text = JSON.stringify(read.data);
      expect(text).toContain('"valueConfigured":true');
      expect(text).not.toMatch(/rev-pw-1|tv3\./);
    }

    // A value search does not look at passwords: neither at what they
    // encrypt nor at their ciphertext
    for (const [searchText, isRegex] of [
      ['rev-pw-1', false],
      ['rev-pw', true],
      ['tv3', true],
    ]) {
      const found = await call(
        'get',
        `/configurations/findVariable?searchText=${searchText}&valueOrName=true&isRegex=${isRegex}`,
      );
      expect(found.status).toBe(200);
      expect(found.data.variables).toEqual([]);
    }
  });

  it('reveals one password of a version', async () => {
    const response = await reveal(v1, 'DB');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.data).toEqual({ value: 'rev-pw-1' });

    expect((await reveal(v1, 'A')).status).toBe(400);
    expect((await reveal(v1, 'NONE')).status).toBe(400);
    expect((await reveal('not-an-id', 'DB')).status).toBe(404);
    expect((await reveal(`${new Types.ObjectId()}`, 'DB')).status).toBe(404);
    expect(
      (await call('post', `/configurations/${v1}/reveal`, {})).status,
    ).toBe(400);
  });

  it('keeps a saved password, also under another name', async () => {
    const response = await save(
      DEV,
      [
        { name: 'A', type: 'string', value: 'changed' },
        { name: 'DB', type: 'password', source: { id: v1, name: 'DB' } },
        { name: 'DB2', type: 'password', source: { id: v1, name: 'DB' } },
      ],
      1,
    );
    expect(response.status).toBe(201);
    v2 = response.data._id;
    expect((await reveal(v2, 'DB')).data).toEqual({ value: 'rev-pw-1' });
    expect((await reveal(v2, 'DB2')).data).toEqual({ value: 'rev-pw-1' });
  });

  it('restores an older value and copies one to another configuration', async () => {
    const replaced = await save(
      DEV,
      [{ name: 'DB', type: 'password', value: 'rev-pw-2' }],
      2,
    );
    expect((await reveal(replaced.data._id, 'DB')).data).toEqual({
      value: 'rev-pw-2',
    });

    const restored = await save(
      DEV,
      [{ name: 'DB', type: 'password', source: { id: v1, name: 'DB' } }],
      3,
    );
    expect((await reveal(restored.data._id, 'DB')).data).toEqual({
      value: 'rev-pw-1',
    });

    const promoted = await save(PROD, [
      { name: 'DB', type: 'password', source: { id: v1, name: 'DB' } },
    ]);
    expect(promoted.status).toBe(201);
    expect((await reveal(promoted.data._id, 'DB')).data).toEqual({
      value: 'rev-pw-1',
    });

    // Encrypted again for where it is now
    const stored = await db
      .collection('configuration')
      .find({
        _id: {
          $in: [v1, promoted.data._id].map((id) => new Types.ObjectId(id)),
        },
      })
      .toArray();
    expect(stored[0].variables.at(-1).value).not.toBe(
      stored[1].variables.at(-1).value,
    );
  });

  it('refuses a password with both or neither, or from a hidden configuration', async () => {
    const refused = async (variable: object, message: string) => {
      const response = await save(PROD, [variable], 1);
      expect(response.status).toBe(400);
      expect(response.data.message).toContain(message);
    };

    await refused({ name: 'DB', type: 'password' }, 'needs a value');
    await refused(
      { name: 'DB', type: 'password', valueConfigured: true },
      'needs a value',
    );
    await refused(
      {
        name: 'DB',
        type: 'password',
        value: 'x',
        source: { id: v1, name: 'DB' },
      },
      'both a value and a source',
    );
    await refused(
      { name: 'DB', type: 'password', source: { id: hiddenId, name: 'P' } },
      'cannot be found',
    );
    await refused(
      { name: 'DB', type: 'password', source: { id: 'bad', name: 'DB' } },
      'cannot be found',
    );
    expect((await reveal(hiddenId, 'P')).status).toBe(404);
  });

  it('says when a value cannot be decrypted, and does not copy it', async () => {
    const broken = await save(
      PROD,
      [{ name: 'DB', type: 'password', value: 'rev-pw-3' }],
      1,
    );
    const id = new Types.ObjectId(broken.data._id);
    const [doc] = await db
      .collection('configuration')
      .find({ _id: id })
      .toArray();
    const value = doc.variables[0].value as string;
    await db.collection('configuration').updateOne(
      { _id: id },
      {
        $set: {
          'variables.0.value': `${value.slice(0, -4)}${value.endsWith('AAAA') ? 'BBBB' : 'AAAA'}`,
        },
      },
    );

    const read = await call('get', `/configurations/${broken.data._id}`);
    expect(read.data.variables).toEqual([
      {
        name: 'DB',
        type: 'password',
        valueConfigured: true,
        valueState: 'unreadable',
      },
    ]);
    expect((await reveal(broken.data._id, 'DB')).status).toBe(409);

    const copied = await save(
      PROD,
      [
        {
          name: 'DB',
          type: 'password',
          source: { id: broken.data._id, name: 'DB' },
        },
      ],
      2,
    );
    expect(copied.status).toBe(400);
    expect(copied.data.message).toContain('cannot be decrypted');
  });

  it('exports a version with its passwords, and records how many', async () => {
    const EXPORT = { Project: 'revshop', Environment: 'revexport' };
    const saved = await save(EXPORT, [
      { name: 'A', type: 'string', value: 'plain' },
      { name: 'P', type: 'password', value: 'rev-export-pw' },
      { name: 'Q', type: 'password', value: 'rev-export-lost' },
    ]);
    expect(saved.status).toBe(201);
    const id = new Types.ObjectId(saved.data._id);
    const [doc] = await db
      .collection('configuration')
      .find({ _id: id })
      .toArray();
    const value = doc.variables[2].value as string;
    await db.collection('configuration').updateOne(
      { _id: id },
      {
        $set: {
          'variables.2.value': `${value.slice(0, -4)}${value.endsWith('AAAA') ? 'BBBB' : 'AAAA'}`,
        },
      },
    );

    const path = `/configurations/${saved.data._id}/export`;
    expect((await call('post', path, {})).status).toBe(400);
    expect(
      (
        await call('post', `/configurations/${hiddenId}/export`, {
          passwords: 'included',
        })
      ).status,
    ).toBe(404);

    const exported = await call('post', path, { passwords: 'included' });
    expect(exported.status).toBe(200);
    expect(exported.headers['cache-control']).toBe('no-store');
    expect(exported.headers['content-disposition']).toBe('attachment');
    expect(exported.data).toMatchObject({
      format: 'tower/variables/2',
      kind: 'configuration',
      source: { models: EXPORT, version: 1 },
      passwords: 'included',
      variables: [
        { name: 'A', type: 'string', value: 'plain' },
        { name: 'P', type: 'password', value: 'rev-export-pw' },
        {
          name: 'Q',
          type: 'password',
          valueOmitted: true,
          valueState: 'unreadable',
        },
      ],
    });
    expect(exported.data.variables[2].value).toBeUndefined();

    // The audit record says how many, never which values
    let audit: any = null;
    for (let i = 0; i < 20 && !audit; i++) {
      audit = await db
        .collection('audit')
        .findOne({ url: path, statusCode: 200 });
      if (!audit) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(JSON.parse(audit.body)).toEqual({ included: 1, omitted: 1 });
    expect(JSON.stringify(audit)).not.toContain('rev-export');

    const constants = await call('post', '/constantVariables', {
      Project: 'revshop',
      Environment: 'revexport',
      basedOnVersion: 0,
      variables: [
        {
          name: 'K',
          type: 'password',
          value: 'rev-export-const',
          forced: true,
          addIfAbsent: false,
        },
      ],
    });
    const constFile = await call(
      'post',
      `/constantVariables/${constants.data._id}/export`,
      { passwords: 'included' },
    );
    expect(constFile.status).toBe(200);
    expect(constFile.data).toMatchObject({
      kind: 'constantVariables',
      source: { models: EXPORT },
      variables: [
        {
          name: 'K',
          type: 'password',
          value: 'rev-export-const',
          forced: true,
          addIfAbsent: false,
        },
      ],
    });
  });

  it('applies to constant variables, inherited ones included', async () => {
    const first = await call('post', '/constantVariables', {
      Project: 'revshop',
      basedOnVersion: 0,
      variables: [
        {
          name: 'K',
          type: 'password',
          value: 'rev-const-1',
          forced: false,
          addIfAbsent: false,
        },
      ],
    });
    expect(first.status).toBe(201);
    expect(JSON.stringify(first.data)).not.toContain('rev-const-1');
    expect(first.data.variables[0]).toEqual({
      name: 'K',
      type: 'password',
      forced: false,
      addIfAbsent: false,
      valueConfigured: true,
    });

    const kept = await call('post', '/constantVariables', {
      Project: 'revshop',
      basedOnVersion: 1,
      variables: [
        {
          name: 'K',
          type: 'password',
          source: { id: first.data._id, name: 'K' },
          forced: true,
          addIfAbsent: false,
        },
      ],
    });
    expect(kept.status).toBe(201);
    expect(
      (await reveal(kept.data._id, 'K', 'constantVariables')).data,
    ).toEqual({ value: 'rev-const-1' });

    // The configuration page reads the constants that apply, with their source
    const inherited = await call(
      'get',
      `/constantVariables/findByDate?filter=${JSON.stringify(DEV)}`,
    );
    expect(inherited.status).toBe(200);
    expect(inherited.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(inherited.data)).not.toContain('rev-const-1');
    const [k] = inherited.data.filter((el) => el.name === 'K');
    expect(k).toMatchObject({ valueConfigured: true, sourceId: kept.data._id });
    expect((await reveal(k.sourceId, 'K', 'constantVariables')).data).toEqual({
      value: 'rev-const-1',
    });

    // Served as before
    const effective = await call(
      'get',
      `/configurations/findByDate?filter=${JSON.stringify(DEV)}`,
    );
    expect(JSON.stringify(effective.data)).not.toContain('rev-const-1');
  });
});
