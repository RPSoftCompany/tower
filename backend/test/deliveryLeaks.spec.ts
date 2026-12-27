import { Logger } from '@nestjs/common';
import { SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { generateKeyPairSync } from 'crypto';
import { createServer, Server as HttpServer } from 'http';
import { AddressInfo } from 'net';
import { Types } from 'mongoose';
import { encryptCredential, encryptVariables } from '../src/crypto/secrets';
import { ConnectionsService } from '../src/modules/connections/connections.service';
import { deliveryErrorOf } from '../src/modules/connections/delivery';
import { ExecutionsService } from '../src/modules/executions/executions.service';
import { HooksService } from '../src/modules/hooks/hooks.service';
import { V1Service } from '../src/modules/v1/v1.service';
import { useTestKeys } from './testKeys';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Server: SshServer } = require('ssh2');

// Unit test: no database or running backend needed. Destinations that repeat
// what they were sent, in every part of their answers they can write: no value
// may reach the log, the record of the delivery or the answer of the API.
// Every value here is invented.

const VALUES: Record<string, { value: any; resolved?: string }> = {
  string: { value: 'leak-string-3f9a' },
  text: { value: 'leak-text-71bc\nsecond "leak-line-05de"' },
  number: { value: 918273645 },
  boolean: { value: true },
  list: { value: ['leak-item-a81f', 'leak-item-b92e'] },
  password: { value: 'leak-password-c7d4' },
  // As short as a PIN: masking would not have removed it
  short: { value: 'q7Z' },
  Vault: {
    value: 'leak-path/app/vault-key-1a2b',
    resolved: 'leak-vault-e611',
  },
  'AWS SM': { value: 'leak-aws-name', resolved: 'leak-aws-f722' },
  'AZURE keyVault': { value: 'leak-azure-name', resolved: 'leak-azure-0833' },
};

const variables = () =>
  Object.entries(VALUES).map(([type, { value }]) => ({
    name: `v_${type.replace(/\W/g, '_')}`,
    type: type === 'short' ? 'password' : type,
    value,
    ...(type === 'AWS SM' ? { valueKey: 'k' } : {}),
  }));

const NEEDLES = Object.values(VALUES)
  .flatMap(({ value, resolved }) => [value, resolved])
  .flat()
  .filter((el) => el !== undefined)
  .flatMap((el) => `${el}`.split('\n'))
  .flatMap((el) => [
    el,
    Buffer.from(el).toString('base64').replace(/=+$/, ''),
    encodeURIComponent(el),
    JSON.stringify(el).slice(1, -1),
  ]);

const listen = async (server: any) => {
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  return (server.address() as AddressInfo).port;
};

describe('Values of variables in errors of deliveries', () => {
  let http: HttpServer;
  let httpUrl: string;
  let ssh: any;
  let sshPort: number;
  let answer: (body: string, res: any) => void;
  let sftpFailure: { on: 'OPEN' | 'CLOSE' | 'disconnect'; status: number };
  let template: string;
  let connection: any;
  let hook: any;
  let logged: string[];
  let v1: any;
  let connections: any;
  let hooks: any;
  let received: string[];

  beforeAll(async () => {
    useTestKeys();
    http = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        if (req.method === 'GET') {
          res.writeHead(200);
          return res.end('{}');
        }
        received.push(body);
        answer(body, res);
      });
    });
    httpUrl = `http://127.0.0.1:${await listen(http)}`;

    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
      publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
    });
    const everything = () => `refused: ${NEEDLES.join(' ')}`;
    ssh = new SshServer({ hostKeys: [privateKey] }, (client: any) => {
      client.on('error', () => undefined);
      client.on('authentication', (ctx: any) => ctx.accept());
      client.on('session', (accept: any) => {
        accept().on('sftp', (acceptSftp: any) => {
          const sftp = acceptSftp();
          const { on, status } = sftpFailure;
          sftp.on('OPEN', (id: number) =>
            on === 'OPEN'
              ? sftp.status(id, status, everything())
              : sftp.handle(id, Buffer.from('h')),
          );
          sftp.on('WRITE', (id: number, _: any, __: any, data: Buffer) => {
            received.push(data.toString());
            if (on === 'disconnect') {
              client._protocol.disconnect(status);
              return client.end();
            }
            sftp.status(id, 0);
          });
          sftp.on('CLOSE', (id: number) =>
            sftp.status(id, on === 'CLOSE' ? status : 0, everything()),
          );
        });
      });
    });
    sshPort = await listen(ssh);
  });

  afterAll(() => {
    http.close();
    ssh.close();
  });

  beforeEach(() => {
    received = [];
    logged = [];
    template = '{{ variables | json }}';
    for (const level of ['log', 'warn', 'error', 'debug'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((...args: any[]) => {
          logged.push(args.map((el) => `${el?.stack ?? el}`).join(' '));
        });
    }

    v1 = Object.create(V1Service.prototype);
    v1.constantVariablesService = { findByDate: async () => [] };
    v1.connectionsService = {
      checkReferences: async () => undefined,
      withSecretsLimit: (read: (signal: AbortSignal) => Promise<unknown>) =>
        read(new AbortController().signal),
      getVaultConnection: async () => ({}),
      getVaultVariable: async () => VALUES.Vault.resolved,
      getAWSConnections: async () => [{}],
      getAWSSMVariable: async () => ({
        SecretString: JSON.stringify({ k: VALUES['AWS SM'].resolved }),
      }),
      getAzureConnections: async () => [{}],
      getAzureKeyVaultVariable: async () => ({
        value: VALUES['AZURE keyVault'].resolved,
      }),
    };

    connections = Object.create(ConnectionsService.prototype);
    connections.logger = new Logger('ConnectionsService');
    connections.v1Service = v1;
    connections.checkSecretReferences = async () => undefined;
    connections.connectionModel = {
      find: async () => (connection ? [connection] : []),
      collection: { updateOne: jest.fn() },
    };
    const saved = () => ({ template, returnType: 'plain text' });
    connections.restModel = {
      findOne: async () => saved(),
      findById: async () => saved(),
    };

    hooks = Object.create(HooksService.prototype);
    hooks.logger = new Logger('HooksService');
    hooks.hookModel = {
      findOne: async () => (hook ? { _id: 'h1', hooks: [hook] } : null),
    };
    connection = undefined;
    hook = undefined;
  });

  afterEach(() => jest.restoreAllMocks());

  const configuration = () => {
    const doc = {
      _id: new Types.ObjectId(),
      version: 1,
      __metadata: {},
      variables: variables(),
    };
    encryptVariables('configuration', doc.__metadata, doc.variables);
    return doc;
  };

  // As the queue runs it: what is returned is saved in the record, which
  // GET /executions answers
  const run = async () => {
    const executions: any = Object.create(ExecutionsService.prototype);
    executions.logger = new Logger('ExecutionsService');
    executions.connectionsService = connections;
    executions.hooksService = hooks;
    executions.rolesOf = async () => ['admin'];
    executions.allBases = async () => [];
    const doc = configuration();
    executions.db = { collection: () => ({ findOne: async () => doc }) };
    const { result } = (await executions.planOf(doc, [])).operations[0];
    return executions.run({ ...result, configurationId: `${doc._id}` });
  };

  const expectNoValues = (...texts: any[]) => {
    const all = [...logged, ...texts.map((el) => JSON.stringify(el))].join(
      '\n',
    );
    expect(NEEDLES.filter((el) => all.includes(el))).toEqual([]);
  };

  // Otherwise the test would prove nothing
  const expectAllSent = () => {
    const body = JSON.parse(received.join(''));
    const sent = body.stringData ? JSON.parse(body.stringData.k) : body;
    expect(sent.map((el: any) => el.value)).toEqual(
      Object.values(VALUES).map(({ value, resolved }) => resolved ?? value),
    );
  };

  const kubernetes = (mode: string) => {
    connection = {
      _id: 'k8s-1',
      system: 'KubernetesConnection',
      enabled: true,
      url: httpUrl,
      namespace: 'n',
      items: [{ __mode__: mode, __secretName__: 's', __variableName__: 'k' }],
    };
    connection.token = encryptCredential(connection, 'token', 'k8s-token');
  };

  const scp = () => {
    connection = {
      _id: 'scp-1',
      system: 'SCP',
      enabled: true,
      authType: 'userpass',
      host: '127.0.0.1',
      port: sshPort,
      username: 'u',
      items: [{ path: '/file', template: { id: 't' } }],
    };
    connection.password = encryptCredential(connection, 'password', 'p');
  };

  const useHook = (body = '{{ variables | json }}') => {
    hook = {
      _id: 'o1',
      method: 'POST',
      url: `${httpUrl}/hook`,
      template: body,
      payload: 'all',
      headers: [],
    };
  };

  const echo =
    (status: number) =>
    (body: string, res: any): void => {
      // The status line, headers and body are all written by the destination
      res.writeHead(status, `No ${NEEDLES[0]}`, { 'X-Error': NEEDLES[0] });
      res.end(
        JSON.stringify({
          kind: 'Status',
          message: `invalid data: ${body} ${NEEDLES.join(' ')}`,
          reason: NEEDLES[0],
          code: NEEDLES[0],
        }),
      );
    };

  describe.each([
    [401, 'The access token was not accepted (401 Unauthorized)'],
    [403, 'The access token is not allowed to do this (403 Forbidden)'],
    [409, 'Rejected with 409 (Conflict)'],
    [422, 'Rejected with 422 (Unprocessable Entity)'],
    [500, 'Rejected with 500 (Internal Server Error)'],
    [599, 'Rejected with 599'],
  ])('answered with %i', (status, error) => {
    it.each(['Full', 'Variable'])('Kubernetes, %s', async (mode) => {
      kubernetes(mode);
      answer = echo(status);
      const outcome = await run();

      expect(outcome).toEqual({ outcome: 'failed', error });
      expect(logged.join('\n')).toContain(error);
      if (mode === 'Variable') {
        expectAllSent();
      }
      expectNoValues(outcome);
    });

    it('Hook after saving, in the queue', async () => {
      useHook();
      answer = echo(status);
      const outcome = await run();

      expect(outcome).toEqual({ outcome: 'failed', error });
      expectNoValues(outcome);
      expect(received[0]).toContain(VALUES.password.value);
    });

    it('Hook before saving, and after others', async () => {
      useHook();
      answer = echo(status);
      const data = { variables: variables() };

      const refused = await hooks
        .executeHook('beforeCreate', 'Configuration', data)
        .catch((e: any) => e);
      expect(refused.getStatus()).toBe(400);
      expect(refused.message).toBe(
        `Error executing Configuration beforeCreate hook: ${error}`,
      );

      await hooks.executeHook('afterCreate', 'ConstantVariable', data);
      expect(logged).toEqual([
        `Error executing ConstantVariable afterCreate hook: ${error}`,
      ]);
      expectNoValues(refused.getResponse());
    });
  });

  it.each([
    ['OPEN', 2, 'No such file or directory on the server'],
    ['OPEN', 3, 'Permission denied by the server'],
    ['CLOSE', 4, 'The server could not write the file'],
    ['CLOSE', 5, 'The server refused the upload'],
    ['disconnect', 2, undefined],
  ] as const)('SCP: %s answered with %i', async (on, status, error) => {
    scp();
    sftpFailure = { on, status };
    const outcome = await run();

    expect(outcome.outcome).not.toBe('succeeded');
    expect(outcome.error).toBeTruthy();
    if (error) {
      expect(outcome).toEqual({ outcome: 'failed', error });
    }
    if (on === 'CLOSE') {
      expectAllSent();
    }
    expectNoValues(outcome);
  });

  it('a Hook that redirects to a host made of a value', async () => {
    useHook();
    process.env.HOOKS_ALLOWED_HOSTS = '127.0.0.1';
    try {
      answer = (_, res) => {
        res.writeHead(307, {
          Location: `http://${VALUES.password.value}.example/`,
        });
        res.end();
      };
      const outcome = await run();
      expect(outcome).toEqual({
        outcome: 'failed',
        error:
          'The answer redirects to a host that Hooks are not allowed to call',
      });
      expectNoValues(outcome);
    } finally {
      delete process.env.HOOKS_ALLOWED_HOSTS;
    }
  });

  // Liquid's own reason is: Failed to lookup "<value>"
  it('a template that fails on a value', async () => {
    template =
      'x\n{% for v in variables %}{% if v.type == "password" %}{% include v.value %}{% endif %}{% endfor %}';
    const reason = /a tag or filter failed, line:2, col:\d+$/;

    kubernetes('Variable');
    let outcome = await run();
    expect(outcome.error).toMatch(reason);
    expectNoValues(outcome);

    scp();
    outcome = await run();
    expect(outcome.error).toMatch(reason);
    expectNoValues(outcome);

    connection = undefined;
    useHook(template);
    outcome = await run();
    expect(outcome.error).toMatch(reason);
    expectNoValues(outcome);

    // GET /v1
    const error = await v1
      .renderConfiguration(
        { variables: variables() },
        { template, returnType: 'json' },
      )
      .catch((e: any) => e);
    expect(error.message).toMatch(reason);
    expectNoValues(error.getResponse());

    await hooks.executeHook('afterCreate', 'ConstantVariable', {
      variables: variables(),
    });
    expect(received.join('')).not.toContain(VALUES.password.value);
    expectNoValues();
  });

  it('an AWS secret that cannot be read is not named by its reference', async () => {
    const name = VALUES['AWS SM'].value;
    const refused = Object.assign(new Error(`no access to ${name}`), {
      name: 'AccessDeniedException',
    });
    jest
      .spyOn(SecretsManagerClient.prototype, 'send')
      .mockRejectedValue(refused as never);
    const aws: any = {
      _id: 'aws-1',
      system: 'AWSConnection',
      region: 'eu-west-1',
      accessKeyId: 'a',
      items: [{}],
    };
    aws.secretAccessKey = encryptCredential(aws, 'secretAccessKey', 'x');

    const error = await connections
      .getAWSSMVariable([aws], {}, name, 'v', new AbortController().signal)
      .catch((e: any) => e);
    expect(error.message).toBe(
      'The AWS Secrets Manager secret of the variable v could not be read: access was denied',
    );
    expectNoValues(error.getResponse());
  });

  it('an error Tower did not write is never repeated', () => {
    const value = VALUES.password.value;
    class DriverError extends Error {}
    expect(deliveryErrorOf(new DriverError(value))).toBe(
      'The delivery failed for an unexpected reason (DriverError)',
    );
    expect(deliveryErrorOf(value)).toBe(
      'The delivery failed for an unexpected reason',
    );
    expect(
      deliveryErrorOf(Object.assign(new Error(value), { code: 11000 })),
    ).not.toContain(value);
    expect(
      deliveryErrorOf(
        Object.assign(new Error(value), { code: 'CERT_HAS_EXPIRED' }),
      ),
    ).toBe('The delivery failed (CERT_HAS_EXPIRED)');
  });
});
