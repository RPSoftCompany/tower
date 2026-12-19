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
import {
  decryptPasswordVariable,
  encryptVariables,
  getPasswordDecryptionCount,
  resetPasswordDecryptionCount,
} from '../src/crypto/secrets';
import { ConfigurationsService } from '../src/modules/configurations/configurations.service';
import { ConstantVariablesService } from '../src/modules/constant-variables/constant-variables.service';
import { passwordSearchKey } from '../src/crypto/keys';
import {
  buildPasswordIndex,
  PASSWORD_INDEX,
  passwordIndexNeeded,
  updatePasswordIndex,
} from '../src/crypto/passwordIndex';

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
  let configurations: ConfigurationsService;
  let constantVariables: ConstantVariablesService;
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
      const ids = await db
        .collection(name)
        .distinct('_id', { Project: /^rev/ });
      await db.collection(PASSWORD_INDEX).deleteMany({ record: { $in: ids } });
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
    configurations = all.module.get(ConfigurationsService);
    constantVariables = all.module.get(ConstantVariablesService);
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
        model('Environment', 'revsearch'),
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
      {
        name: 'DB',
        type: 'password',
        valueConfigured: true,
      },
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

    // A regular expression does not look at passwords: neither at what they
    // encrypt nor at their ciphertext
    for (const searchText of ['rev-pw', 'tv3']) {
      const found = await call(
        'get',
        `/configurations/findVariable?searchText=${searchText}&valueOrName=true&isRegex=true`,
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

  it('does not decrypt passwords for metadata, ordinary search, or HMAC search', async () => {
    resetPasswordDecryptionCount();
    const record = await configurations.findById(['admin'], v1);
    expect(record.variables.find((el: any) => el.name === 'DB').value).toMatch(
      /^tv3\./,
    );
    await configurations.findVariable(['admin'], {
      target: 'name',
      match: 'exact',
      text: 'DB',
      scope: DEV,
    });
    await configurations.findVariable(['admin'], {
      target: 'value',
      match: 'contains',
      text: 'rev-pw',
      scope: DEV,
    });
    await configurations.findByDate(['admin'], DEV, new Date());
    await constantVariables.findByDate(['admin'], DEV, new Date());
    await configurations.findPassword(['admin'], 'rev-pw-1', DEV);
    expect(getPasswordDecryptionCount()).toBe(0);

    resetPasswordDecryptionCount();
    const revealRecord = await configurations.findById(['admin'], v1);
    decryptPasswordVariable('configuration', revealRecord, 'DB');
    expect(revealRecord.variables.find((el: any) => el.name === 'DB').value).toBe(
      'rev-pw-1',
    );
    expect(getPasswordDecryptionCount()).toBe(1);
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

    // Password equality is not inferred from masked values.
    const history = await call(
      'get',
      `/configurations?filter=${JSON.stringify({ where: DEV, order: 'version ASC' })}`,
    );
    expect(history.data).toHaveLength(4);
    for (const version of history.data) {
      expect(version.variables.find((el) => el.name === 'DB')).not.toHaveProperty(
        'valueTag',
      );
    }
    const [promotedRead] = (
      await call(
        'get',
        `/configurations?filter=${JSON.stringify({ where: PROD })}`,
      )
    ).data;
    expect(promotedRead.variables.at(-1)).not.toHaveProperty('valueTag');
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
    resetPasswordDecryptionCount();
    expect((await reveal(hiddenId, 'P')).status).toBe(404);
    expect(getPasswordDecryptionCount()).toBe(0);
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
    resetPasswordDecryptionCount();
    const stored = await constantVariables.findById(['admin'], first.data._id);
    expect(stored.variables[0].value).toMatch(/^tv3\./);
    expect(getPasswordDecryptionCount()).toBe(0);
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

  it('finds passwords by their exact value, in latest versions it may see', async () => {
    const SEARCH = { Project: 'revshop', Environment: 'revsearch' };
    // Passwords: in the body, never in the URL. Values: never passwords
    const search = async (text: string, match = 'password', scope?: object) => {
      const found =
        match === 'password'
          ? await call('post', '/configurations/findPassword', {
              password: text,
              scope,
            })
          : await call(
              'get',
              `/configurations/findVariable?${new URLSearchParams({
                target: 'value',
                match,
                text,
              })}`,
            );
      expect(found.status).toBe(200);
      expect(found.headers['cache-control']).toBe('no-store');
      expect(JSON.stringify(found.data)).not.toContain('tv3.');
      for (const el of [
        ...found.data.variables,
        ...found.data.constantVariables,
      ]) {
        for (const variable of el.variables) {
          expect(variable).not.toHaveProperty('stringVariable');
      if (variable.type === 'password') {
            // Password search results are metadata only.
            expect(variable).toMatchObject({ valueConfigured: true });
            expect(variable).not.toHaveProperty('value');
            expect(variable).not.toHaveProperty('valueTag');
          }
        }
      }
      const names = (list: any[]) =>
        list.flatMap((el) =>
          el.variables.map(
            (v: any) => `${el.__metadata?.Environment ?? '-'}/${v.name}`,
          ),
        );
      return {
        variables: names(found.data.variables).sort(),
        constants: names(found.data.constantVariables).sort(),
        raw: found.data,
      };
    };

    await save(SEARCH, [
      { name: 'DB', type: 'password', value: 'rev-find-1' },
      { name: 'S', type: 'string', value: 'rev-find-1' },
    ]);
    expect((await search('rev-find-1')).variables).toEqual(['revsearch/DB']);
    // A search in values never finds a password, also an exact one
    expect((await search('rev-find-1', 'exact')).variables).toEqual([
      'revsearch/S',
    ]);
    // Exact and case-sensitive, every character literal
    expect((await search('REV-FIND-1')).variables).toEqual([]);
    expect((await search('rev-find-.')).variables).toEqual([]);
    expect((await search(' rev-find-1')).variables).toEqual([]);

    // Only the latest version is indexed
    await save(
      SEARCH,
      [
        { name: 'DB', type: 'password', value: 'rev-find-2' },
        { name: 'S', type: 'string', value: 'rev-find-1' },
      ],
      1,
    );
    expect((await search('rev-find-1')).variables).toEqual([]);
    expect((await search('rev-find-1', 'exact')).variables).toEqual([
      'revsearch/S',
    ]);
    expect((await search('rev-find-2')).variables).toEqual(['revsearch/DB']);
    expect((await search('rev-find')).variables).toEqual([]);
    expect((await search('rev-find', 'contains')).variables).toEqual([
      'revsearch/S',
    ]);
    expect((await search('rev-find', 'regex')).variables).toEqual([
      'revsearch/S',
    ]);
    // In a scope: at the path or below it
    expect(
      (await search('rev-find-2', 'password', { Project: 'revshop' }))
        .variables,
    ).toEqual(['revsearch/DB']);
    expect(
      (
        await search('rev-find-2', 'password', {
          Project: 'revshop',
          Environment: 'revdev',
        })
      ).variables,
    ).toEqual([]);

    // Not in a configuration the user may not see
    const hidden = { ...HIDDEN, __metadata: { ...HIDDEN } };
    const variables = [{ name: 'P', type: 'password', value: 'rev-find-2' }];
    encryptVariables('configuration', hidden.__metadata, variables);
    const latest = { ...hidden, version: 1, variables };
    const { insertedId } = await db
      .collection('maxConfiguration')
      .insertOne(latest);
    await updatePasswordIndex(db.db, 'maxConfiguration', {
      ...latest,
      _id: insertedId,
    });
    expect(
      await db
        .collection(PASSWORD_INDEX)
        .countDocuments({ record: insertedId }),
    ).toBe(1);
    expect((await search('rev-find-2')).variables).toEqual(['revsearch/DB']);

    // Constant variables
    const constant = await call('post', '/constantVariables', {
      ...SEARCH,
      basedOnVersion: 0,
      variables: [
        {
          name: 'C',
          type: 'password',
          value: 'rev-find-c',
          forced: false,
          addIfAbsent: true,
        },
      ],
    });
    expect(constant.status).toBe(201);
    expect((await search('rev-find-c')).constants).toEqual(['revsearch/C']);

    // A constant of a level above the scope is not in it, although its
    // value is inherited there
    const [top] = (
      await call(
        'get',
        `/constantVariables?filter=${JSON.stringify({
          where: { Project: 'revshop', Environment: null },
          order: 'version DESC',
          limit: 1,
        })}`,
      )
    ).data;
    const above = await call('post', '/constantVariables', {
      Project: 'revshop',
      basedOnVersion: top?.version ?? 0,
      variables: [
        {
          name: 'TOP',
          type: 'password',
          value: 'rev-find-c',
          forced: false,
          addIfAbsent: true,
        },
      ],
    });
    expect(above.status).toBe(201);
    expect((await search('rev-find-c')).constants).toEqual([
      '-/TOP',
      'revsearch/C',
    ]);
    expect(
      (
        await search('rev-find-c', 'password', {
          Project: 'revshop',
          Environment: 'revsearch',
        })
      ).constants,
    ).toEqual(['revsearch/C']);
    expect(
      (await search('rev-find-c', 'password', { Project: 'revshop' }))
        .constants,
    ).toEqual(['-/TOP', 'revsearch/C']);

    // An entry of another search key: password search is unavailable
    const other = await db.collection(PASSWORD_INDEX).insertOne({
      source: 'maxConfiguration',
      record: new Types.ObjectId(),
      name: 'X',
      keyId: 'k_AAAAAAAAAAAAAAAAAAAAAA',
      fingerprint: 'x',
    });
    const unavailable = await call('post', '/configurations/findPassword', {
      password: 'rev-find-2',
    });
    expect(unavailable.status).toBe(503);
    expect(JSON.stringify(unavailable.data)).not.toContain('rev-find');
    await db.collection(PASSWORD_INDEX).deleteOne({ _id: other.insertedId });

    // Built again from the latest versions, as at startup
    await db.collection(PASSWORD_INDEX).deleteMany({});
    expect((await search('rev-find-2')).variables).toEqual([]);
    expect(await passwordIndexNeeded(db.db)).toBe(true);
    const built = await buildPasswordIndex(db.db, passwordSearchKey());
    expect(built.indexed).toBeGreaterThanOrEqual(4);
    expect(await passwordIndexNeeded(db.db)).toBe(false);
    expect((await search('rev-find-2')).variables).toEqual(['revsearch/DB']);
    expect((await search('rev-find-c')).constants).toEqual([
      '-/TOP',
      'revsearch/C',
    ]);

    // Names, values and types: the other targets
    await save(
      SEARCH,
      [
        { name: 'DB', type: 'password', value: 'rev-find-2' },
        { name: 'Rev.List', type: 'list', value: ['a', 'b', 'c'] },
        { name: 'N', type: 'number', value: 42 },
      ],
      2,
    );
    const find = async (params: Record<string, string>) => {
      const found = await call(
        'get',
        `/configurations/findVariable?${new URLSearchParams(params)}`,
      );
      return {
        status: found.status,
        names: (found.data.variables ?? [])
          .filter((el: any) => el.__metadata?.Environment === 'revsearch')
          .flatMap((el: any) => el.variables.map((v: any) => v.name))
          .sort(),
      };
    };
    expect(await find({ target: 'type', text: 'list' })).toEqual({
      status: 200,
      names: ['Rev.List'],
    });
    // Items separated by commas, without one before the first
    expect(
      await find({ target: 'value', match: 'exact', text: 'a,b,c' }),
    ).toMatchObject({ names: ['Rev.List'] });
    expect(
      await find({ target: 'value', match: 'exact', text: '42' }),
    ).toMatchObject({ names: ['N'] });
    // Contains ignores case and takes every character literally
    expect(
      await find({ target: 'name', match: 'contains', text: 'rev.list' }),
    ).toMatchObject({ names: ['Rev.List'] });
    expect(
      await find({ target: 'name', match: 'contains', text: 'rev.' }),
    ).toMatchObject({ names: ['Rev.List'] });
    expect(
      await find({ target: 'name', match: 'contains', text: 'r.v' }),
    ).toMatchObject({ names: [] });
    // Exact is case-sensitive
    expect(
      await find({ target: 'name', match: 'exact', text: 'rev.list' }),
    ).toMatchObject({ names: [] });
    // A password found by its name, without its value
    expect(
      await find({ target: 'name', match: 'exact', text: 'DB' }),
    ).toMatchObject({ names: ['DB'] });
    for (const params of [
      { target: 'type', text: 'secret' },
      { target: 'name', match: 'regex', text: '(' },
      { target: 'name', match: 'fuzzy', text: 'x' },
      { target: 'name', text: '' },
      {
        target: 'name',
        text: 'x',
        scope: JSON.stringify({ Planet: 'revsearch' }),
      },
    ]) {
      expect((await find(params)).status).toBe(400);
    }

    // Refused without repeating what was sent
    for (const password of ['', 42, '\ud800rev-find-x']) {
      const refused = await call('post', '/configurations/findPassword', {
        password,
      });
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.data)).not.toContain('rev-find');
    }
    expect(
      (
        await call('post', '/configurations/findPassword', {
          password: 'x',
          scope: { Environment: 42 },
        })
      ).status,
    ).toBe(400);

    // The audit records that a password was searched, never which
    await new Promise((resolve) => setTimeout(resolve, 300));
    const audits = await db
      .collection('audit')
      .find({ url: '/configurations/findPassword' })
      .toArray();
    expect(audits.length).toBeGreaterThan(5);
    expect(JSON.stringify(audits)).not.toMatch(/rev-find|ct1\./);
  });
});
