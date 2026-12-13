import * as hookRequestModule from '../src/modules/hooks/hookRequest';
import {
  decryptPassword,
  encryptPassword,
} from '../src/helpers/encryptionHelper';
import {
  mergeHeaders,
  migratedHookObject,
  payloadOf,
  publicHookObject,
  requestHeaders,
} from '../src/modules/hooks/hookSecrets';
import { HooksService } from '../src/modules/hooks/hooks.service';

describe('Sensitive headers of Hooks', () => {
  beforeAll(() => {
    process.env.SECRET = 'x'.repeat(32);
  });

  const URL = 'https://hooks.example.com/a';

  it('are encrypted when saved, and never shown', () => {
    const saved = mergeHeaders(
      [
        { name: 'X-Team', value: 'billing' },
        { name: 'X-Signature', value: 'sig-1', sensitive: true },
      ],
      URL,
    );

    expect(saved[0]).toEqual({
      name: 'X-Team',
      sensitive: false,
      value: 'billing',
    });
    expect(saved[1].sensitive).toBe(true);
    expect(saved[1].value).not.toContain('sig-1');
    expect(decryptPassword(saved[1].value)).toBe('sig-1');

    const shown = publicHookObject({ url: URL, headers: saved });
    expect(shown.headers).toEqual([
      { name: 'X-Team', value: 'billing', sensitive: false },
      { name: 'X-Signature', sensitive: true, valueConfigured: true },
    ]);
    expect(shown.payload).toBe('nonSensitive');
    expect(JSON.stringify(shown)).not.toContain(saved[1].value);
  });

  it('authentication headers are always sensitive', () => {
    const [header] = mergeHeaders(
      [{ name: 'authorization', value: 'Bearer t', sensitive: false }],
      URL,
    );
    expect(header.sensitive).toBe(true);
    expect(decryptPassword(header.value)).toBe('Bearer t');
  });

  it('keep the saved value when none is sent, on the same server', () => {
    const previous = {
      url: URL,
      headers: [
        { name: 'Authorization', sensitive: true, value: encryptPassword('t') },
      ],
    };

    const [kept] = mergeHeaders(
      [{ name: 'authorization' }],
      'https://hooks.example.com/b',
      previous,
    );
    expect(kept.value).toBe(previous.headers[0].value);

    expect(() =>
      mergeHeaders(
        [{ name: 'Authorization' }],
        'https://elsewhere.example.com/a',
        previous,
      ),
    ).toThrow('The URL is on another server now');
    expect(() =>
      mergeHeaders([{ name: 'X-New', sensitive: true }], URL, previous),
    ).toThrow('Enter a value for header X-New');
  });

  it('become ordinary only with a new value; ordinary ones become sensitive with theirs', () => {
    const previous = {
      url: URL,
      headers: [
        { name: 'X-Secret', sensitive: true, value: encryptPassword('s') },
        { name: 'X-Plain', sensitive: false, value: 'p' },
      ],
    };

    expect(() =>
      mergeHeaders([{ name: 'X-Secret', sensitive: false }], URL, previous),
    ).toThrow('Header X-Secret was sensitive: enter its value');

    const [ordinary, protectedNow] = mergeHeaders(
      [
        { name: 'X-Secret', sensitive: false, value: 'new' },
        { name: 'X-Plain', sensitive: true },
      ],
      URL,
      previous,
    );
    expect(ordinary).toEqual({
      name: 'X-Secret',
      sensitive: false,
      value: 'new',
    });
    expect(protectedNow.sensitive).toBe(true);
    expect(decryptPassword(protectedNow.value)).toBe('p');
  });

  it('are sent with their values', () => {
    expect(
      requestHeaders([
        { name: 'A', sensitive: true, value: encryptPassword('one') },
        { name: 'B', sensitive: false, value: 'two' },
      ]),
    ).toEqual({ A: 'one', B: 'two' });
  });

  it('saved before 4.0.0 become sensitive and encrypted, once', () => {
    const migrated = migratedHookObject({
      url: URL,
      headers: [{ name: 'X-Token', value: 'old' }],
    });
    expect(migrated.payload).toBe('nonSensitive');
    expect(migrated.headers[0].sensitive).toBe(true);
    expect(decryptPassword(migrated.headers[0].value)).toBe('old');
    expect(migratedHookObject(migrated)).toBeNull();
  });
});

describe('Payloads of Hooks', () => {
  beforeAll(() => {
    process.env.SECRET = 'x'.repeat(32);
  });

  const variables = (password: string) => [
    { name: 'color', type: 'string', value: 'blue' },
    { name: 'db', type: 'password', value: password },
    { name: 'vault', type: 'Vault', value: 'secret/data/db' },
    { name: 'aws', type: 'AWS SM', value: 'prod-key' },
    { name: 'azure', type: 'AZURE keyVault', value: 'prod-name' },
  ];

  it('leave out sensitive variables by default', () => {
    const payload = payloadOf(
      { _id: 'x', Project: 'p', variables: variables('pw') },
      undefined,
    );
    expect(payload).toEqual({
      id: 'x',
      Project: 'p',
      variables: [{ name: 'color', type: 'string', value: 'blue' }],
    });
  });

  it('are the same after a configuration save and a constant-variables save', () => {
    // A configuration as saved has its passwords encrypted; as read, not
    const saved = payloadOf(
      { variables: variables(encryptPassword('pw')) },
      'all',
    );
    const read = payloadOf({ variables: variables('pw') }, 'all');
    expect(saved).toEqual(read);
    expect(read.variables).toHaveLength(5);
    expect(read.variables[1].value).toBe('pw');
  });

  it('are what the template gets, and headers are sent', async () => {
    const service: any = Object.create(HooksService.prototype);
    service.logger = { error: jest.fn() };
    const requests: any[] = [];
    service.hookModel = {
      findOne: async () => ({
        hooks: [
          {
            method: 'POST',
            url: 'https://hooks.example.com',
            template: '{{ variables | json }}',
            payload: 'nonSensitive',
            headers: [
              {
                name: 'Authorization',
                sensitive: true,
                value: encryptPassword('Bearer secret-token'),
              },
            ],
          },
        ],
      }),
    };
    jest
      .spyOn(hookRequestModule, 'hookRequest')
      .mockImplementation(async (config: any) => {
        requests.push(config);
        throw new Error('refused for Bearer secret-token');
      });

    await service.executeHook('afterCreate', 'Configuration', {
      variables: variables(encryptPassword('pw')),
    });

    expect(requests[0].headers).toEqual({
      Authorization: 'Bearer secret-token',
    });
    expect(JSON.parse(requests[0].data)).toEqual([
      { name: 'color', type: 'string', value: 'blue' },
    ]);
    // Errors never show the values of sensitive headers
    expect(service.logger.error).toHaveBeenCalledWith(
      'Error executing Configuration afterCreate hook: refused for ***',
    );
  });
});
