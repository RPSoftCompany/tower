import axios from 'axios';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { MembersService } from '../src/modules/members/members.service';
import { GroupsService } from '../src/modules/groups/groups.service';
import { beforeAllHelper } from './helpers/beforeAllHelper';
import { BaseConfigurationsModule } from '../src/modules/base-configurations/base-configurations.module';
import { ConfigurationModelsModule } from '../src/modules/configuration-models/configuration-models.module';
import { ConfigurationsModule } from '../src/modules/configurations/configurations.module';

describe('Connections (e2e)', () => {
  const HOST = process.env.HOST ? process.env.HOST : 'localhost';
  const PORT = process.env.PORT ? process.env.PORT : '3000';

  const axiosHost = `http://${HOST}:${PORT}`;

  let token = null;
  let ldapId = null;
  let scpId = null;

  let membersService: MembersService = null;
  let groupsService: GroupsService = null;
  let userId = null;
  let groupId = null;

  beforeAll(async () => {
    const all = await beforeAllHelper(
      [
        BaseConfigurationsModule,
        ConfigurationModelsModule,
        ConfigurationsModule,
      ],
      ['admin'],
    );

    membersService = all.membersService;
    groupsService = all.groupsService;
    userId = all.userId;
    groupId = all.groupId;

    const tokenResponse = await axios.post(`${axiosHost}/members/login`, {
      username: 'localTest',
      password: 'localTest',
    });

    if (tokenResponse.status === 200) {
      token = tokenResponse.data.id;
    }
  });

  afterAll(async () => {
    await membersService.deleteUser(userId);
    await groupsService.remove(groupId);
  });

  it('/connections (PATCH no auth)', async () => {
    try {
      const response = await axios.patch(`${axiosHost}/connections`);
      expect(response.status).toBe(401);
    } catch (e) {
      expect(e.toJSON().status).toBe(401);
    }
  });

  it('/connections (GET no auth)', async () => {
    try {
      const response = await axios.get(`${axiosHost}/connections`);
      expect(response.status).toBe(401);
    } catch (e) {
      expect(e.toJSON().status).toBe(401);
    }
  });

  it('/connections/:id (GET no auth)', async () => {
    try {
      const response = await axios.get(`${axiosHost}/connections/testId`);
      expect(response.status).toBe(401);
    } catch (e) {
      expect(e.toJSON().status).toBe(401);
    }
  });

  it('/connections/:id (DELETE no auth)', async () => {
    try {
      const response = await axios.delete(`${axiosHost}/connections/testId`);
      expect(response.status).toBe(401);
    } catch (e) {
      expect(e.toJSON().status).toBe(401);
    }
  });

  it('/connections/testConnection (DELETE no auth)', async () => {
    try {
      const response = await axios.delete(
        `${axiosHost}/connections/testConnections`,
      );
      expect(response.status).toBe(401);
    } catch (e) {
      expect(e.toJSON().status).toBe(401);
    }
  });

  it('/connections (GET)', async () => {
    const response = await axios.get(
      `${axiosHost}/connections?filter={"where":{"system":"LDAP"}}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );

    expect(response.status).toBe(200);
    expect(response.data.length).toBe(1);

    ldapId = response.data[0]._id;
  });

  it('/connections (GET)', async () => {
    const response = await axios.get(`${axiosHost}/connections/${ldapId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    expect(response.status).toBe(200);
    expect(response.data._id).toBe(ldapId);
  });

  it('/connections (PATCH)', async () => {
    const response = await axios.patch(
      `${axiosHost}/connections`,
      {
        _id: ldapId,
        system: 'LDAP',
        enabled: false,
      },
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    expect(response.status).toBe(200);
  });

  it('/connections (PATCH create SCP connection)', async () => {
    const response = await axios.patch(
      `${axiosHost}/connections`,
      {
        system: 'SCP',
        enabled: false,
        host: 'test',
        username: 'test',
        password: 'test',
        authType: 'userpass',
      },
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    expect(response.status).toBe(200);
    expect(response.data._id).toBeTruthy();

    scpId = response.data._id;
  });

  it('/connections (DELETE create SCP connection)', async () => {
    const response = await axios.delete(`${axiosHost}/connections/${scpId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(response.status).toBe(204);
  });

  describe('credentials', () => {
    // Unique, so that any disclosure is found
    const TOKEN = 'e2e-k8s-token-5b0c7f31';
    const REPLACED = 'e2e-k8s-token-replaced-91d2';
    const DRAFT = 'e2e-k8s-token-draft-6e4a';
    const VAULT = 'e2e-vault-token-a83f';
    const SCP_PASSWORD = 'e2e-scp-password-24c9';
    const ALL = [TOKEN, REPLACED, DRAFT, VAULT, SCP_PASSWORD];

    let cluster: Server;
    let clusterUrl: string;
    const received: string[] = [];
    let k8sId: string;

    const auth = () => ({ headers: { Authorization: `Bearer ${token}` } });
    const status = async (request: Promise<any>) => {
      try {
        return (await request).status;
      } catch (e) {
        return e.response?.status;
      }
    };
    const expectNoSecret = (data: any) => {
      for (const secret of ALL) {
        expect(JSON.stringify(data)).not.toContain(secret);
      }
    };
    const test = (body: any, type = 'KubernetesConnection') =>
      axios.post(
        `${axiosHost}/connections/testConnection?type=${type}`,
        body,
        auth(),
      );

    beforeAll(async () => {
      cluster = createServer((req, res) => {
        received.push(`${req.headers.authorization}`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"items":[]}');
      });
      await new Promise<void>((resolve) =>
        cluster.listen(0, '127.0.0.1', () => resolve()),
      );
      clusterUrl = `http://127.0.0.1:${(cluster.address() as AddressInfo).port}`;
    });

    afterAll(async () => {
      if (k8sId) {
        await axios
          .delete(`${axiosHost}/connections/${k8sId}`, auth())
          .catch(() => undefined);
      }
      cluster.close();
    });

    it('a new connection answers without its token', async () => {
      const response = await axios.patch(
        `${axiosHost}/connections`,
        {
          system: 'KubernetesConnection',
          enabled: true,
          url: clusterUrl,
          namespace: 'billing',
          token: TOKEN,
          items: [{ __mode__: 'Full', __secretName__: null }],
        },
        auth(),
      );

      k8sId = response.data._id;
      expect(response.data.tokenConfigured).toBe(true);
      expect('token' in response.data).toBe(false);
      expectNoSecret(response.data);
    });

    it('lists and reads connections without credentials', async () => {
      const list = await axios.get(`${axiosHost}/connections`, auth());
      const one = await axios.get(`${axiosHost}/connections/${k8sId}`, auth());

      expectNoSecret(list.data);
      expectNoSecret(one.data);
      expect(one.data.tokenConfigured).toBe(true);
      for (const connection of list.data) {
        for (const field of [
          'bindCredentials',
          'globalToken',
          'password',
          'key',
          'secretAccessKey',
          'clientSecret',
          'token',
        ]) {
          expect(field in connection).toBe(false);
        }
      }
    });

    it('changing other fields keeps the token, and a test uses the saved one', async () => {
      const response = await axios.patch(
        `${axiosHost}/connections`,
        { _id: k8sId, system: 'KubernetesConnection', namespace: 'billing-2' },
        auth(),
      );
      expect(response.data.namespace).toBe('billing-2');
      expect(response.data.tokenConfigured).toBe(true);

      received.length = 0;
      await test({ _id: k8sId, url: clusterUrl, namespace: 'billing-2' });
      expect(received).toEqual([`Bearer ${TOKEN}`]);
    });

    it('an empty token is refused, a required one cannot be removed', async () => {
      for (const value of ['', null, 5]) {
        expect(
          await status(
            axios.patch(
              `${axiosHost}/connections`,
              { _id: k8sId, system: 'KubernetesConnection', token: value },
              auth(),
            ),
          ),
        ).toBe(400);
      }

      received.length = 0;
      await test({ _id: k8sId, url: clusterUrl, namespace: 'billing-2' });
      expect(received).toEqual([`Bearer ${TOKEN}`]);
    });

    it('a token given replaces the saved one', async () => {
      const response = await axios.patch(
        `${axiosHost}/connections`,
        { _id: k8sId, system: 'KubernetesConnection', token: REPLACED },
        auth(),
      );
      expectNoSecret(response.data);

      received.length = 0;
      await test({ _id: k8sId, url: clusterUrl, namespace: 'billing-2' });
      expect(received).toEqual([`Bearer ${REPLACED}`]);
    });

    it('a saved token is kept only while the server stays the same', async () => {
      const patch = (body: any) =>
        status(
          axios.patch(
            `${axiosHost}/connections`,
            { _id: k8sId, system: 'KubernetesConnection', ...body },
            auth(),
          ),
        );

      // Bound to the server: it would be sent elsewhere
      expect(await patch({ url: 'http://127.0.0.1:2' })).toBe(400);
      received.length = 0;
      await test({ _id: k8sId, url: clusterUrl, namespace: 'billing-2' });
      expect(received).toEqual([`Bearer ${REPLACED}`]);

      // With the token entered again
      expect(await patch({ url: 'http://127.0.0.1:2', token: DRAFT })).toBe(
        200,
      );
      expect(await patch({ url: clusterUrl, token: REPLACED })).toBe(200);
      received.length = 0;
      await test({ _id: k8sId, url: clusterUrl, namespace: 'billing-2' });
      expect(received).toEqual([`Bearer ${REPLACED}`]);
    });

    it('a test with a token not saved does not save it', async () => {
      received.length = 0;
      const response = await test({
        _id: k8sId,
        url: clusterUrl,
        namespace: 'billing-2',
        token: DRAFT,
      });
      expectNoSecret(response.data);
      await test({ _id: k8sId, url: clusterUrl, namespace: 'billing-2' });

      expect(received).toEqual([`Bearer ${DRAFT}`, `Bearer ${REPLACED}`]);
    });

    it('the saved token is used only for a connection of the type tested', async () => {
      received.length = 0;
      expect(
        await status(
          test(
            { _id: k8sId, url: clusterUrl, vaultName: 'x' },
            'AzureConnection',
          ),
        ),
      ).toBe(400);
      expect(
        await status(
          test({
            _id: '0123456789abcdef01234567',
            url: clusterUrl,
            namespace: 'a',
          }),
        ),
      ).toBe(400);
      expect(await status(test({ _id: k8sId }, 'Unknown'))).toBe(400);
      expect(received).toEqual([]);
    });

    it('the saved token is sent only to the server it was saved for', async () => {
      received.length = 0;
      const response = await test({
        _id: k8sId,
        url: `http://127.0.0.1:1`,
        namespace: 'billing-2',
      }).catch((e) => e.response);

      expect(response.status).toBe(400);
      expect(response.data.message).toContain('enter it again');
      expectNoSecret(response.data);
      expect(received).toEqual([]);
    });

    it('errors of a test do not contain the token', async () => {
      const response = await test({
        _id: k8sId,
        url: `http://127.0.0.1:1`,
        namespace: 'billing-2',
        token: TOKEN,
      }).catch((e) => e.response);

      expect(response.status).toBe(503);
      expectNoSecret(response.data);
    });

    it('a namespace that is not valid is refused', async () => {
      expect(
        await status(
          axios.patch(
            `${axiosHost}/connections`,
            { _id: k8sId, system: 'KubernetesConnection', namespace: 'a/b' },
            auth(),
          ),
        ),
      ).toBe(400);
      expect(
        await status(test({ _id: k8sId, url: clusterUrl, namespace: '../x' })),
      ).toBe(400);
    });

    it('changes go to a connection of the type sent, or are refused', async () => {
      for (const system of ['AzureConnection', 'SCP', 'Unknown', undefined]) {
        expect(
          await status(
            axios.patch(
              `${axiosHost}/connections`,
              { _id: k8sId, system, namespace: 'other' },
              auth(),
            ),
          ),
        ).toBe(400);
      }

      const one = await axios.get(`${axiosHost}/connections/${k8sId}`, auth());
      expect(one.data.namespace).toBe('billing-2');
    });

    it('Vault tokens of base values are write-only and kept when left out', async () => {
      const [vault] = (
        await axios.get(
          `${axiosHost}/connections?filter={"where":{"system":"Vault"}}`,
          auth(),
        )
      ).data;
      const patch = (tokens: any) =>
        axios.patch(
          `${axiosHost}/connections`,
          { _id: vault._id, system: 'Vault', tokens },
          auth(),
        );

      const saved = await patch([{ base: 'B', name: 'N', token: VAULT }]);
      expect(saved.data.tokens).toEqual([
        expect.objectContaining({
          base: 'B',
          name: 'N',
          tokenConfigured: true,
        }),
      ]);
      expectNoSecret(saved.data);

      const kept = await patch([{ base: 'B', name: 'N' }]);
      expect(kept.data.tokens[0].tokenConfigured).toBe(true);
      expect(await status(patch([{ base: 'B', name: 'Other' }]))).toBe(400);

      await patch([]);
    });

    it('SCP says which of its credentials is saved', async () => {
      const response = await axios.patch(
        `${axiosHost}/connections`,
        {
          system: 'SCP',
          enabled: true,
          host: 'scp.local',
          username: 'u',
          password: SCP_PASSWORD,
          authType: 'userpass',
          items: [],
        },
        auth(),
      );

      expect(response.data.passwordConfigured).toBe(true);
      expect(response.data.keyConfigured).toBe(false);
      expectNoSecret(response.data);
      await axios.delete(
        `${axiosHost}/connections/${response.data._id}`,
        auth(),
      );
    });

    it('the audit log has no credentials', async () => {
      const response = await axios.get(
        `${axiosHost}/audits?filter=${encodeURIComponent(
          JSON.stringify({ where: { entity: 'connections' } }),
        )}`,
        auth(),
      );

      expect(response.data.length).toBeGreaterThan(0);
      expectNoSecret(response.data);
    });
  });

  it('/connections (GET without permissions)', async () => {
    await groupsService.removeRoleFromGroup(groupId, 'admin');

    try {
      const response = await axios.get(`${axiosHost}/connections`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(response.status).toBe(403);
    } catch (e) {
      expect(e.toJSON().status).toBe(403);
    }
  });

  it('/connections/testConnection (POST without permissions)', async () => {
    try {
      const response = await axios.post(
        `${axiosHost}/connections/testConnection?type=LDAP`,
        { url: 'ldap://localhost' },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      expect(response.status).toBe(403);
    } catch (e) {
      expect(e.toJSON().status).toBe(403);
    }
  });
});
