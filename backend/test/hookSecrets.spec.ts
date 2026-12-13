import { useTestKeys } from './testKeys';
import * as hookRequestModule from '../src/modules/hooks/hookRequest';
import { decryptHeader, encryptHeader } from '../src/crypto/secrets';
import {
  hookContextOf,
  mergeHeaders,
  migratedHookObject,
  payloadOf,
  publicHookObject,
  requestHeaders,
} from '../src/modules/hooks/hookSecrets';
import { HooksService } from '../src/modules/hooks/hooks.service';

const URL = 'https://hooks.example.com/a';
// The Hook h1 of an event, with the Hook o1
const context = (url = URL) => hookContextOf('h1', { _id: 'o1', url });
const encrypted = (name: string, value: string) =>
  encryptHeader(context(), name, value);
const decrypted = (header: any, url = URL) =>
  decryptHeader(context(url), header);

describe('Sensitive headers of Hooks', () => {
  beforeAll(() => {
    useTestKeys();
  });

  it('are encrypted when saved, and never shown', () => {
    const saved = mergeHeaders(
      [
        { name: 'X-Team', value: 'billing' },
        { name: 'X-Signature', value: 'sig-1', sensitive: true },
      ],
      context(),
    );

    expect(saved[0]).toEqual({
      name: 'X-Team',
      sensitive: false,
      value: 'billing',
    });
    expect(saved[1].sensitive).toBe(true);
    expect(saved[1].value).not.toContain('sig-1');
    expect(decrypted(saved[1])).toBe('sig-1');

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
      context(),
    );
    expect(header.sensitive).toBe(true);
    expect(decrypted(header)).toBe('Bearer t');
  });

  it('keep the saved value when none is sent, on the same server', () => {
    const previous = {
      url: URL,
      headers: [
        {
          name: 'Authorization',
          sensitive: true,
          value: encrypted('Authorization', 't'),
        },
      ],
    };

    const [kept] = mergeHeaders(
      [{ name: 'authorization' }],
      context('https://hooks.example.com/b'),
      previous,
    );
    expect(kept.value).toBe(previous.headers[0].value);
    expect(decrypted(kept, 'https://hooks.example.com/b')).toBe('t');

    expect(() =>
      mergeHeaders(
        [{ name: 'Authorization' }],
        context('https://elsewhere.example.com/a'),
        previous,
      ),
    ).toThrow('The URL is on another server now');
    expect(() =>
      mergeHeaders([{ name: 'X-New', sensitive: true }], context(), previous),
    ).toThrow('Enter a value for header X-New');
  });

  it('become ordinary only with a new value; ordinary ones become sensitive with theirs', () => {
    const previous = {
      url: URL,
      headers: [
        {
          name: 'X-Secret',
          sensitive: true,
          value: encrypted('X-Secret', 's'),
        },
        { name: 'X-Plain', sensitive: false, value: 'p' },
      ],
    };

    expect(() =>
      mergeHeaders(
        [{ name: 'X-Secret', sensitive: false }],
        context(),
        previous,
      ),
    ).toThrow('Header X-Secret was sensitive: enter its value');

    const [ordinary, protectedNow] = mergeHeaders(
      [
        { name: 'X-Secret', sensitive: false, value: 'new' },
        { name: 'X-Plain', sensitive: true },
      ],
      context(),
      previous,
    );
    expect(ordinary).toEqual({
      name: 'X-Secret',
      sensitive: false,
      value: 'new',
    });
    expect(protectedNow.sensitive).toBe(true);
    expect(decrypted(protectedNow)).toBe('p');
  });

  it('are sent with their values', () => {
    const headers = [
      { name: 'A', sensitive: true, value: encrypted('A', 'one') },
      { name: 'B', sensitive: false, value: 'two' },
    ];
    expect(requestHeaders(headers, context())).toEqual({ A: 'one', B: 'two' });
    // Never sent to another server, or by another Hook
    expect(() =>
      requestHeaders(headers, context('https://evil.example.com')),
    ).toThrow('cannot be decrypted');
    expect(() =>
      requestHeaders(headers, hookContextOf('h1', { _id: 'o2', url: URL })),
    ).toThrow('cannot be decrypted');
  });

  it('saved before 4.0.0 become sensitive and encrypted, once', () => {
    const migrated = migratedHookObject(
      {
        _id: 'o1',
        url: URL,
        headers: [{ name: 'X-Token', value: 'old' }],
      },
      'h1',
    );
    expect(migrated.payload).toBe('nonSensitive');
    expect(migrated.headers[0].sensitive).toBe(true);
    expect(decrypted(migrated.headers[0])).toBe('old');
    expect(migratedHookObject(migrated, 'h1')).toBeNull();
  });
});

describe('Payloads of Hooks', () => {
  beforeAll(() => {
    useTestKeys();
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

  it('have all variables for Hooks allowed them, passwords as given', () => {
    // Callers decrypt passwords first: nothing guesses if a value is encrypted
    const read = payloadOf({ variables: variables('pw') }, 'all');
    expect(read.variables).toHaveLength(5);
    expect(read.variables[1].value).toBe('pw');
  });

  it('are what the template gets, and headers are sent', async () => {
    const service: any = Object.create(HooksService.prototype);
    service.logger = { error: jest.fn() };
    const requests: any[] = [];
    service.hookModel = {
      findOne: async () => ({
        _id: 'h1',
        hooks: [
          {
            _id: 'o1',
            method: 'POST',
            url: 'https://hooks.example.com',
            template: '{{ variables | json }}',
            payload: 'nonSensitive',
            headers: [
              {
                name: 'Authorization',
                sensitive: true,
                value: encryptHeader(
                  hookContextOf('h1', {
                    _id: 'o1',
                    url: 'https://hooks.example.com',
                  }),
                  'Authorization',
                  'Bearer secret-token',
                ),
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
      variables: variables('pw'),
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
