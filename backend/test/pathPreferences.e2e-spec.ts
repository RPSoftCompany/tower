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
import { memberType } from '../src/modules/members/dto/create-member.dto';

// Pinned and recent paths: each user's own, checked again when read
describe('Path preferences (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const axiosHost = `http://${HOST}:${PORT}`;

  let membersService: MembersService;
  let groupsService: GroupsService;
  let userId: string;
  let otherId: string;
  let groupId: string;
  let bases: BaseConfigurationsService;
  let roles: RolesService;
  let db: Connection;
  const roleIds: string[] = [];
  const tokens: Record<string, string> = {};

  const call = (
    user: string,
    method: 'get' | 'post' | 'delete',
    url: string,
    data?: unknown,
    params?: Record<string, string>,
  ) =>
    axios.request({
      method,
      url: `${axiosHost}/pathPreferences${url}`,
      data,
      params,
      headers: { Authorization: `Bearer ${tokens[user]}` },
      validateStatus: () => true,
    });

  const path = (...values: string[]) =>
    values.map((value, i) => ({
      base: ['Project', 'Environment'][i],
      value,
    }));

  const model = (base: string, name: string) => ({
    base,
    name,
    rules: [],
    restrictions: [],
    options: { hasRestrictions: false },
  });

  const removeModels = () =>
    db.collection('configurationModel').deleteMany({ name: /^pref/ });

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

    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
    await removeModels();
    await bases.create({ name: 'Project', sequenceNumber: 0, icon: 'T' });
    await bases.create({ name: 'Environment', sequenceNumber: 1, icon: 'T' });
    await db
      .collection('configurationModel')
      .insertMany([
        model('Project', 'prefshop'),
        model('Project', 'prefvault'),
        model('Project', 'prefgone'),
        ...Array.from({ length: 52 }, (_, i) =>
          model('Environment', `prefenv${i}`),
        ),
      ]);

    const other = await membersService.create({
      type: memberType.LOCAL,
      blocked: false,
      display: 'prefOther',
      newUser: false,
      password: 'prefOther',
      username: 'prefOther',
      groups: ['localTestingGroup'],
      technicalUser: false,
    });
    otherId = other._id.toString();

    for (const [user, password] of [
      ['localTest', 'localTest'],
      ['prefOther', 'prefOther'],
    ]) {
      const login = await axios.post(`${axiosHost}/members/login`, {
        username: user,
        password,
      });
      tokens[user] = login.data.id;
    }
  });

  afterAll(async () => {
    await removeModels();
    await membersService.deleteUser(userId);
    await membersService.deleteUser(otherId);
    await groupsService.remove(groupId);
    for (const id of roleIds) {
      await roles.remove(id);
    }
    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
  });

  it('pins paths, once each, for the user only', async () => {
    let response = await call('localTest', 'post', '/pinned', {
      path: path('prefshop', 'prefenv1'),
    });
    expect(response.status).toBe(204);
    await call('localTest', 'post', '/pinned', {
      path: path('prefshop', 'prefenv1'),
    });
    await call('localTest', 'post', '/pinned', { path: path('prefshop') });

    response = await call('localTest', 'get', '');
    expect(response.data.pinned).toEqual([
      { kind: 'configuration', path: path('prefshop', 'prefenv1') },
      { kind: 'constants', path: path('prefshop') },
    ]);
    response = await call('localTest', 'get', '', undefined, {
      kind: 'configuration',
    });
    expect(response.data.pinned).toHaveLength(1);

    // Another user sees, and changes, only their own
    response = await call('prefOther', 'get', '');
    expect(response.data).toEqual({ pinned: [], recent: [] });
    await call('prefOther', 'delete', '/pinned', undefined, {
      path: JSON.stringify(path('prefshop')),
    });
    response = await call('localTest', 'get', '');
    expect(response.data.pinned).toHaveLength(2);

    await call('localTest', 'delete', '/pinned', undefined, {
      path: JSON.stringify(path('prefshop')),
    });
    response = await call('localTest', 'get', '');
    expect(response.data.pinned).toHaveLength(1);
  });

  it('refuses what cannot be opened, and more than 50', async () => {
    for (const wrong of [
      path('nothing'),
      path('__NONE__'),
      [{ base: 'Project', value: 'prefshop', variables: [{ value: 's' }] }],
    ]) {
      const response = await call('localTest', 'post', '/pinned', {
        path: wrong,
      });
      if (wrong.length === 1 && 'variables' in wrong[0]) {
        // Only the base and value are kept
        expect(response.status).toBe(204);
      } else {
        expect(response.status).toBe(400);
      }
    }
    const saved = await db
      .collection('pathPreference')
      .findOne({ member: { $exists: true }, 'pinned.path.value': 'prefshop' });
    expect(JSON.stringify(saved)).not.toContain('variables');

    for (let i = 0; i < 60; i++) {
      await call('localTest', 'post', '/pinned', {
        path: path('prefshop', `prefenv${i % 52}`),
      });
    }
    const response = await call('localTest', 'get', '');
    expect(response.data.pinned).toHaveLength(50);
    const full = await call('localTest', 'post', '/pinned', {
      path: path('prefvault'),
    });
    expect(full.status).toBe(400);
    expect(full.data.message).toContain('At most 50');
  });

  it('keeps the 20 most recent, newest first, once each', async () => {
    for (let i = 0; i < 25; i++) {
      await call('localTest', 'post', '/recent', {
        path: path('prefshop', `prefenv${i}`),
      });
    }
    await call('localTest', 'post', '/recent', {
      path: path('prefshop', 'prefenv10'),
    });
    const response = await call('localTest', 'get', '');
    expect(response.data.recent).toHaveLength(20);
    expect(response.data.recent[0].path[1].value).toBe('prefenv10');
    expect(response.data.recent[1].path[1].value).toBe('prefenv24');
    expect(
      response.data.recent.filter((el) => el.path[1].value === 'prefenv10'),
    ).toHaveLength(1);
  });

  it('hides what the user cannot see, without forgetting it', async () => {
    await call('prefOther', 'post', '/recent', { path: path('prefvault') });
    await call('prefOther', 'post', '/recent', { path: path('prefgone') });
    roleIds.push(
      (
        (await roles.create({
          name: 'configurationModel.Project.prefvault.view',
        })) as any
      )._id.toString(),
    );
    await db
      .collection('configurationModel')
      .deleteOne({ base: 'Project', name: 'prefgone' });

    let response = await call('prefOther', 'get', '');
    expect(response.data.recent).toEqual([]);

    // Cleanup removes only the deleted model's path
    response = await call('prefOther', 'post', '/cleanup');
    expect(response.data).toEqual({ pinned: 0, recent: 1 });
    const saved = await db
      .collection('pathPreference')
      .findOne({ member: { $exists: true }, 'recent.path.value': 'prefvault' });
    expect(saved).not.toBeNull();

    // Permission given back: shown again
    await roles.remove(roleIds.pop());
    response = await call('prefOther', 'get', '');
    expect(response.data.recent).toEqual([
      { kind: 'constants', path: path('prefvault') },
    ]);
  });
});
