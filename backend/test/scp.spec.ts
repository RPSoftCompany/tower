import { generateKeyPairSync } from 'crypto';
import { AddressInfo } from 'net';
import { ConnectionsService } from '../src/modules/connections/connections.service';
import { encryptCredential } from '../src/crypto/secrets';
import { useTestKeys } from './testKeys';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Server } = require('ssh2');

// Unit test: no database or running backend needed.
const startServer = async () => {
  const logins: string[] = [];
  const files: Record<string, string> = {};
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });
  const server = new Server({ hostKeys: [privateKey] }, (client: any) => {
    client.on('error', () => undefined);
    client.on('authentication', (ctx: any) => {
      if (ctx.method !== 'password') {
        return ctx.reject(['password']);
      }
      logins.push(ctx.password);
      ctx.accept();
    });
    client.on('session', (accept: any) => {
      accept().on('sftp', (acceptSftp: any) => {
        const sftp = acceptSftp();
        let name = '';
        sftp.on('OPEN', (id: number, file: string) => {
          name = file;
          files[name] = '';
          sftp.handle(id, Buffer.from('h'));
        });
        sftp.on('WRITE', (id: number, _: any, __: any, data: Buffer) => {
          files[name] += data.toString();
          sftp.status(id, 0);
        });
        sftp.on('CLOSE', (id: number) => sftp.status(id, 0));
        for (const event of ['STAT', 'LSTAT']) {
          sftp.on(event, (id: number) => sftp.status(id, 2));
        }
        sftp.on('REALPATH', (id: number, path: string) =>
          sftp.name(id, [{ filename: path, longname: path, attrs: {} }]),
        );
      });
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  return {
    server,
    logins,
    files,
    port: (server.address() as AddressInfo).port,
  };
};

describe('SCP', () => {
  let first: any;
  let second: any;
  let service: any;
  const updateOne = jest.fn(async (..._: any[]) => undefined);

  beforeAll(async () => {
    useTestKeys();
    first = await startServer();
    second = await startServer();
    service = Object.create(ConnectionsService.prototype);
    service.logger = { error: jest.fn() };
    service.restModel = { findById: async () => ({}) };
    service.v1Service = {
      incorporateAll: async (_: any, __: any, configuration: any) =>
        configuration,
      renderConfiguration: async () => ({ template: 'content' }),
    };
    service.connectionModel = { collection: { updateOne } };
  });

  afterAll(() => {
    first.server.close();
    second.server.close();
  });

  const connection = (port: number, hostKey?: string) => {
    const scp = {
      _id: 'id',
      system: 'SCP',
      authType: 'userpass',
      host: '127.0.0.1',
      username: 'u',
      password: undefined,
      port,
      hostKey,
      items: [{ path: '/file', template: { id: 't' } }],
    };
    scp.password = encryptCredential(scp, 'password', 'p');
    return scp;
  };

  const push = async (port: number, hostKey?: string) => {
    updateOne.mockClear();
    const scp = connection(port, hostKey);
    const [result] = await service.executeDelivery(
      {
        allBases: [],
        operations: [
          {
            result: { integration: 'SCP', outcome: 'pending' },
            connection: scp,
            item: scp.items[0],
          },
        ],
      },
      [],
      { variables: [] },
    );
    return result;
  };

  let hostKey: string;

  it('remembers the server and uses the port of the connection', async () => {
    const result = await push(first.port);

    expect(result.error).toBeUndefined();
    expect(result.outcome).toBe('succeeded');
    expect(first.files['/file']).toBe('content');
    hostKey = updateOne.mock.calls[0][1].$set.hostKey;
    expect(hostKey).toMatch(/^SHA256:[\w+/]{43}$/);
  });

  it('accepts the same server', async () => {
    first.files['/file'] = '';
    await push(first.port, hostKey);

    expect(first.files['/file']).toBe('content');
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('sends nothing to a different server, even the password', async () => {
    const result = await push(second.port, hostKey);

    expect(second.logins).toEqual([]);
    expect(second.files).toEqual({});
    expect(result.outcome).toBe('failed');
    expect(result.error).toContain('is different');
  });

  it('test of a connection checks the server', async () => {
    // A draft, not saved: tested with the credentials it carries
    const test = (port: number) => {
      const draft: any = connection(port, hostKey);
      delete draft._id;
      return service.testConnection('SCP', { ...draft, password: 'p' });
    };
    await test(first.port);
    await expect(test(second.port)).rejects.toThrow('is different');
  });
});

it('only provided fields of a connection are changed', async () => {
  const set = jest.fn();
  const service: any = Object.create(ConnectionsService.prototype);
  service.connectionModel = {
    findOne: async () => ({
      system: 'LDAP',
      set,
      save: async () => ({ toObject: () => ({ system: 'LDAP' }) }),
    }),
  };
  await service.upsert({ _id: 'id', system: 'LDAP', enabled: false });
  expect(set.mock.calls).toEqual([['enabled', false]]);
});
