import axios from 'axios';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import { beforeAllHelper } from './helpers/beforeAllHelper';
import { BaseConfigurationsModule } from '../src/modules/base-configurations/base-configurations.module';
import { BaseConfigurationsService } from '../src/modules/base-configurations/base-configurations.service';
import { ConfigurationModelsModule } from '../src/modules/configuration-models/configuration-models.module';
import { RolesModule } from '../src/modules/roles/roles.module';
import { RolesService } from '../src/modules/roles/roles.service';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

// GET /configurations/paths: saved configurations and levels of constant
// variables, found by their base values
describe('Configuration paths (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const axiosHost = `http://${HOST}:${PORT}`;

  let token = null;
  let membersService: MembersService;
  let groupsService: GroupsService;
  let userId: string;
  let groupId: string;
  let bases: BaseConfigurationsService;
  let roles: RolesService;
  let db: Connection;
  const roleIds: string[] = [];
  const PROJECTS = ['pathshop', 'pathvault', 'pathmany'];

  const find = (query: Record<string, string>) =>
    axios.get(`${axiosHost}/configurations/paths`, {
      params: query,
      headers: { Authorization: `Bearer ${token}` },
      validateStatus: () => true,
    });

  const removeSaved = async () => {
    for (const name of [
      'maxConfiguration',
      'maxConstantVariable',
      'configurationModel',
    ]) {
      await db.collection(name).deleteMany({
        $or: [
          { Project: { $in: PROJECTS } },
          { name: { $in: PROJECTS } },
          { name: /^pathenv/ },
        ],
      });
    }
  };

  const model = (base: string, name: string) => ({
    base,
    name,
    rules: [],
    restrictions: [],
    options: { hasRestrictions: false },
  });

  beforeAll(async () => {
    const all = await beforeAllHelper(
      [BaseConfigurationsModule, ConfigurationModelsModule, RolesModule],
      ['configurationModel.view', 'configuration.view'],
    );
    membersService = all.membersService;
    groupsService = all.groupsService;
    userId = all.userId;
    groupId = all.groupId;
    bases = all.module.get(BaseConfigurationsService);
    roles = all.module.get(RolesService);
    db = all.module.get(getConnectionToken());
    await removeSaved();

    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
    await bases.create({ name: 'Project', sequenceNumber: 0, icon: 'T' });
    await bases.create({ name: 'Environment', sequenceNumber: 1, icon: 'T' });

    const envs = Array.from({ length: 55 }, (_, i) => `pathenv${i}`);
    await db
      .collection('configurationModel')
      .insertMany([
        ...PROJECTS.map((el) => model('Project', el)),
        ...envs.map((el) => model('Environment', el)),
      ]);

    // The user may not see the vault project
    roleIds.push(
      (
        (await roles.create({
          name: 'configurationModel.Project.pathvault.view',
        })) as any
      )._id.toString(),
    );

    const secret = [{ name: 'db', type: 'password', value: 'path-secret' }];
    await db.collection('maxConfiguration').insertMany([
      {
        Project: 'pathshop',
        Environment: 'pathenv1',
        version: 2,
        variables: secret,
      },
      { Project: 'pathshop', version: 1, variables: [] },
      {
        Project: 'pathvault',
        Environment: 'pathenv1',
        version: 1,
        variables: [],
      },
      ...envs.map((el) => ({
        Project: 'pathmany',
        Environment: el,
        version: 1,
        variables: [],
      })),
    ]);
    await db.collection('maxConstantVariable').insertMany([
      { Project: 'pathshop', version: 1, variables: secret },
      { Project: 'pathvault', version: 1, variables: [] },
    ]);

    const login = await axios.post(`${axiosHost}/members/login`, {
      username: 'localTest',
      password: 'localTest',
    });
    token = login.data.id;
  });

  afterAll(async () => {
    await removeSaved();
    await membersService.deleteUser(userId);
    await groupsService.remove(groupId);
    for (const id of roleIds) {
      await roles.remove(id);
    }
    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
  });

  it('finds configurations and levels of constants, best first', async () => {
    const response = await find({ q: 'pathshop' });

    expect(response.status).toBe(200);
    expect(response.data.more).toBe(false);
    expect(response.data.items).toEqual([
      {
        kind: 'constants',
        path: [{ base: 'Project', value: 'pathshop' }],
        variables: 1,
        version: 1,
      },
      {
        kind: 'configuration',
        path: [
          { base: 'Project', value: 'pathshop' },
          { base: 'Environment', value: '__NONE__' },
        ],
        variables: 0,
        version: 1,
      },
      {
        kind: 'configuration',
        path: [
          { base: 'Project', value: 'pathshop' },
          { base: 'Environment', value: 'pathenv1' },
        ],
        variables: 1,
        version: 2,
      },
    ]);
    // Never a value of a variable
    expect(JSON.stringify(response.data)).not.toContain('path-secret');
  });

  it('finds by several words, by one base, and by kind', async () => {
    let response = await find({ q: 'pathshop pathenv1' });
    expect(response.data.items).toHaveLength(1);

    response = await find({ q: 'environment:pathenv1 project:pathshop' });
    expect(response.data.items.map((el) => el.version)).toEqual([2]);

    response = await find({ q: 'pathshop', kind: 'constants' });
    expect(response.data.items.map((el) => el.kind)).toEqual(['constants']);

    response = await find({ q: 'pathshop', kind: 'everything' });
    expect(response.status).toBe(400);
  });

  it('never shows what the user cannot see, nor that it exists', async () => {
    const response = await find({ q: 'pathvault' });
    expect(response.data).toEqual({ items: [], more: false });
  });

  it('returns at most 50, and says when there are more', async () => {
    let response = await find({ q: 'pathmany', limit: '500' });
    expect(response.data.items).toHaveLength(50);
    expect(response.data.more).toBe(true);

    response = await find({ q: 'pathmany pathenv54' });
    expect(response.data.items).toHaveLength(1);
    expect(response.data.more).toBe(false);
  });
});
