import axios from 'axios';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import { beforeAllHelper } from './helpers/beforeAllHelper';
import { BaseConfigurationsModule } from '../src/modules/base-configurations/base-configurations.module';
import { BaseConfigurationsService } from '../src/modules/base-configurations/base-configurations.service';
import { ConfigurationModelsModule } from '../src/modules/configuration-models/configuration-models.module';
import { ConfigurationModelsService } from '../src/modules/configuration-models/configuration-models.service';
import { ConfigurationsModule } from '../src/modules/configurations/configurations.module';
import { ConfigurationsService } from '../src/modules/configurations/configurations.service';
import { RolesModule } from '../src/modules/roles/roles.module';
import { RolesService } from '../src/modules/roles/roles.service';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

// Saves are based on a version, and the whole effective configuration must be
// accessible to the user who changes it
describe('Revisions and access of saves (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';
  const axiosHost = `http://${HOST}:${PORT}`;

  let token = null;
  let membersService: MembersService;
  let groupsService: GroupsService;
  let userId: string;
  let groupId: string;
  let bases: BaseConfigurationsService;
  let models: ConfigurationModelsService;
  let configurations: ConfigurationsService;
  let roles: RolesService;
  const roleIds: string[] = [];
  let db: Connection;

  // What this suite saves, so that other suites do not see it
  const removeSaved = async () => {
    for (const name of [
      'configuration',
      'maxConfiguration',
      'constantVariable',
      'maxConstantVariable',
    ]) {
      await db.collection(name).deleteMany({
        $or: [
          { Project: { $in: ['billing', 'secret'] } },
          { Environment: { $in: ['dev', 'prod'] } },
        ],
      });
    }
  };

  const post = (path: string, body: any) =>
    axios.post(`${axiosHost}${path}`, body, {
      headers: { Authorization: `Bearer ${token}` },
      validateStatus: () => true,
    });

  const variables = (value: string) => [
    { name: 'color', value, type: 'string' },
  ];

  const constants = (value: string) => [
    { name: 'region', value, type: 'string', forced: false, addIfAbsent: true },
  ];

  beforeAll(async () => {
    const all = await beforeAllHelper(
      [
        BaseConfigurationsModule,
        ConfigurationModelsModule,
        ConfigurationsModule,
        RolesModule,
      ],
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
    models = all.module.get(ConfigurationModelsService);
    configurations = all.module.get(ConfigurationsService);
    roles = all.module.get(RolesService);
    db = all.module.get(getConnectionToken());
    await removeSaved();

    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
    await bases.create({ name: 'Project', sequenceNumber: 0, icon: 'TEST' });
    await bases.create({
      name: 'Environment',
      sequenceNumber: 1,
      icon: 'TEST',
    });
    for (const [base, name] of [
      ['Project', 'billing'],
      ['Project', 'secret'],
      ['Environment', 'dev'],
      ['Environment', 'prod'],
    ]) {
      await models.create({
        name,
        base,
        rules: [],
        restrictions: [],
        options: { hasRestrictions: false },
      });
    }

    // Roles restrict a model only when they exist; the user has neither
    for (const name of [
      'configurationModel.Project.secret.view',
      'configurationModel.Environment.prod.modify',
    ]) {
      roleIds.push(((await roles.create({ name })) as any)._id.toString());
    }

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
    for (const model of await models.find(['admin'])) {
      await models.remove(['admin'], (model as any)._id.toString());
    }
    for (const base of await bases.findAll()) {
      await bases.remove(base._id.toString());
    }
  });

  describe('configurations', () => {
    const scope = { Project: 'billing', Environment: 'dev' };

    it('need the version they are based on', async () => {
      const response = await post('/configurations', {
        ...scope,
        variables: variables('blue'),
      });

      expect(response.status).toBe(400);
      expect(response.data.message).toContain('basedOnVersion');
    });

    it('save the next version when based on the latest', async () => {
      let response = await post('/configurations', {
        ...scope,
        basedOnVersion: 0,
        variables: variables('blue'),
      });
      expect(response.status).toBe(201);
      expect(response.data.version).toBe(1);
      expect(response.data.basedOnVersion).toBeUndefined();

      response = await post('/configurations', {
        ...scope,
        basedOnVersion: 1,
        variables: variables('green'),
      });
      expect(response.status).toBe(201);
      expect(response.data.version).toBe(2);
    });

    it('are refused when based on an older version', async () => {
      const response = await post('/configurations', {
        ...scope,
        basedOnVersion: 1,
        variables: variables('red'),
      });

      expect(response.status).toBe(409);
      expect(response.data.currentVersion).toBe(2);
      expect(JSON.stringify(response.data)).not.toContain('green');
      const saved = await configurations.find(['admin'], {
        where: scope,
      } as any);
      expect(saved.map((el) => el.version).sort()).toEqual([1, 2]);
    });

    it('saved at the same time: one is saved, the other refused', async () => {
      const responses = await Promise.all(
        ['one', 'two', 'three'].map((value) =>
          post('/configurations', {
            ...scope,
            basedOnVersion: 2,
            variables: variables(value),
          }),
        ),
      );

      expect(responses.map((el) => el.status).sort()).toEqual([201, 409, 409]);
      const saved = await configurations.find(['admin'], {
        where: scope,
      } as any);
      expect(saved.map((el) => el.version).sort()).toEqual([1, 2, 3]);
    });

    it('need modify, where the role exists', async () => {
      const response = await post('/configurations', {
        Project: 'billing',
        Environment: 'prod',
        basedOnVersion: 0,
        variables: variables('blue'),
      });

      expect(response.status).toBe(403);
      const saved = await configurations.find(['admin'], {
        where: { Project: 'billing', Environment: 'prod' },
      } as any);
      expect(saved).toEqual([]);
    });
  });

  describe('constant variables', () => {
    it('need the version they are based on', async () => {
      const response = await post('/constantVariables', {
        Project: 'billing',
        variables: constants('eu'),
      });

      expect(response.status).toBe(400);
      expect(response.data.message).toContain('basedOnVersion');
    });

    it('save the next version, and refuse an older one', async () => {
      let response = await post('/constantVariables', {
        Project: 'billing',
        basedOnVersion: 0,
        variables: constants('eu'),
      });
      expect(response.status).toBe(201);
      expect(response.data.version).toBe(1);
      expect(response.data.basedOnVersion).toBeUndefined();

      response = await post('/constantVariables', {
        Project: 'billing',
        basedOnVersion: 0,
        variables: constants('us'),
      });
      expect(response.status).toBe(409);
      expect(response.data.currentVersion).toBe(1);
    });

    it('are refused when they apply to configurations the user cannot see', async () => {
      // Saved by an admin: the user cannot see the secret project
      await configurations.create(
        {
          Project: 'secret',
          Environment: 'dev',
          basedOnVersion: 0,
          variables: variables('hidden-value'),
        },
        ['admin'],
        userId,
      );

      const response = await post('/constantVariables', {
        Environment: 'dev',
        basedOnVersion: 0,
        variables: constants('eu'),
      });

      expect(response.status).toBe(403);
      expect(JSON.stringify(response.data)).not.toContain('secret');
      expect(JSON.stringify(response.data)).not.toContain('hidden-value');

      // Constants that reach only visible configurations are saved
      const visible = await post('/constantVariables', {
        Environment: 'prod',
        basedOnVersion: 0,
        variables: constants('eu'),
      });
      expect(visible.status).toBe(201);
    });
  });

  describe('secret references', () => {
    let vault: any;
    const latest = async (collection: string, filter: any) =>
      ((await db.collection(collection).findOne(filter)) as any)?.version ?? 0;
    const secret = (value: string) => [
      { name: 'db', value, type: 'Vault', forced: true, addIfAbsent: true },
    ];

    beforeAll(async () => {
      vault = await db.collection('connection').findOne({ system: 'Vault' });
      // A token of dev that may read only secrets under dev/
      await db.collection('connection').updateOne(
        { system: 'Vault' },
        {
          $set: {
            enabled: true,
            useGlobalToken: false,
            url: 'http://127.0.0.1:1',
            tokens: [
              {
                base: 'Environment',
                name: 'dev',
                token: 'not-used',
                prefixes: ['dev/'],
              },
            ],
          },
        },
        { upsert: true },
      );
    });

    afterAll(async () => {
      if (vault) {
        await db
          .collection('connection')
          .replaceOne({ system: 'Vault' }, vault);
      } else {
        await db.collection('connection').deleteOne({ system: 'Vault' });
      }
    });

    it('of a configuration must be within the prefixes of its token', async () => {
      const scope = { Project: 'billing', Environment: 'dev' };
      const basedOnVersion = await latest('maxConfiguration', scope);

      let response = await post('/configurations', {
        ...scope,
        basedOnVersion,
        variables: secret('prod/db'),
      });
      expect(response.status).toBe(400);
      expect(response.data.message).toBe(
        'Variable db refers to a secret that is not among the secrets allowed for this configuration',
      );
      expect(await latest('maxConfiguration', scope)).toBe(basedOnVersion);

      response = await post('/configurations', {
        ...scope,
        basedOnVersion,
        variables: secret('dev/db'),
      });
      expect(response.status).toBe(201);
    });

    it('of constants must be within the prefixes where they apply', async () => {
      const basedOnVersion = await latest('maxConstantVariable', {
        Project: 'billing',
        Environment: null,
      });

      // They apply to billing in dev, whose token may read only dev/
      const response = await post('/constantVariables', {
        Project: 'billing',
        basedOnVersion,
        variables: secret('prod/db'),
      });
      expect(response.status).toBe(400);
      expect(response.data.message).toContain('Variable db refers to a secret');
      expect(response.data.message).not.toContain('prod/db');
    });
  });
});
