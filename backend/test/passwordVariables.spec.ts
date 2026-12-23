import {
  resolvePasswordSources,
  revealedPassword,
  stringifyWithoutPasswordValues,
  withoutPasswordValues,
} from '../src/crypto/passwordVariables';
import { Member, MemberSchema } from '../src/modules/members/member.schema';
import { model } from 'mongoose';

// Unit test: no database or running backend needed.
const password = (name: string, value: unknown, more = {}) => ({
  name,
  type: 'password',
  value,
  ...more,
});

describe('withoutPasswordValues', () => {
  it('can serialize one record through the same security boundary without a parsed clone', () => {
    const body = {
      Environment: '',
      effectiveDate: new Date('2024-01-02T03:04:05.000Z'),
      variables: [
        { name: 'plain', type: 'string', value: '' },
        password('P', 'fictional-secret', {
          valueKey: 'key-1',
          internalFingerprint: 'must-not-leak',
        }),
        { name: 'stored', value: 'tv3.key.ciphertext' },
      ],
    };

    const json = stringifyWithoutPasswordValues(body);
    expect(typeof json).toBe('string');
    expect(JSON.parse(json!)).toEqual(withoutPasswordValues(body));
    expect(json).not.toMatch(/fictional-secret|must-not-leak|tv3\./);
    expect(stringifyWithoutPasswordValues(undefined)).toBeUndefined();
  });

  it('preserves the historical JSON response shape for mixed read fixtures', () => {
    const MemberModel = model(Member.name, MemberSchema);
    const author = new MemberModel({
      username: 'fictional-author',
      password: 'stored-hash-must-not-leak',
      type: 'local',
      groups: [],
      display: 'Fictional Author',
    });
    const at = new Date('2024-01-02T03:04:05.000Z');
    const body = {
      currentConfiguration: {
        version: 3,
        effectiveDate: at,
        createdBy: author,
        Environment: '',
        __metadata: { Environment: '' },
        variables: [
          { name: 'empty', type: 'string', value: '' },
          { name: 'nil', type: 'string', value: null },
          password('P', 'fictional-plaintext', {
            valueKey: 'key',
            internalFingerprint: 'hidden',
          }),
          { name: 'ciphertext', value: 'tv3.key.c2VjcmV0' },
        ],
      },
      historicalConfiguration: {
        version: 1,
        variables: [password('P', null, { valueState: 'unreadable' })],
      },
      currentConstant: {
        variables: [
          password('CONSTANT', 'fictional-constant', {
            sourceBase: 'Environment',
          }),
        ],
      },
      historicalConstant: {
        variables: [{ name: 'N', type: 'number', value: 0 }],
      },
      templateDependent: {
        template: '{{Environment}}',
        selected: undefined,
        active: false,
      },
    };
    const result = withoutPasswordValues(body);
    expect(result.currentConfiguration.effectiveDate).toBe(at.toISOString());
    expect(result.currentConfiguration.createdBy).not.toHaveProperty(
      'password',
    );
    expect(result.currentConfiguration.Environment).toBe('');
    expect(result.currentConfiguration.variables).toEqual([
      { name: 'empty', type: 'string', value: '' },
      { name: 'nil', type: 'string', value: null },
      { name: 'P', type: 'password', valueKey: 'key', valueConfigured: true },
      { name: 'ciphertext' },
    ]);
    expect(result.historicalConfiguration.variables[0]).toEqual({
      name: 'P',
      type: 'password',
      valueConfigured: true,
      valueState: 'unreadable',
    });
    expect(result.currentConstant.variables[0]).toEqual({
      name: 'CONSTANT',
      type: 'password',
      sourceBase: 'Environment',
      valueConfigured: true,
    });
    expect(result.historicalConstant.variables[0].value).toBe(0);
    expect(result.templateDependent).toEqual({
      template: '{{Environment}}',
      active: false,
    });
    expect(JSON.stringify(result)).not.toMatch(
      /fictional-plaintext|fictional-constant|stored-hash-must-not-leak|tv3\.|internalFingerprint/,
    );
  });
  it('leaves out encrypted values read without their type', () => {
    expect(
      withoutPasswordValues([
        {
          variables: [
            { name: 'pw', value: 'tv3.key.c2VjcmV0' },
            { name: 'a', value: 'plain' },
            { name: 'b', type: 'string', value: 'tv3.is.text' },
          ],
        },
      ]),
    ).toEqual([
      {
        variables: [
          { name: 'pw' },
          { name: 'a', value: 'plain' },
          { name: 'b', type: 'string', value: 'tv3.is.text' },
        ],
      },
    ]);
  });

  it('shows passwords as set, at any depth, and keeps everything else', () => {
    const body = {
      _id: 'c1',
      Environment: 'PROD',
      variables: [
        { name: 'A', type: 'string', value: 'plain' },
        password('P', 'secret', { forced: true, addIfAbsent: false }),
        { ...password('S', 'tv3.x'), stringVariable: 'tv3.x' },
      ],
      nested: [{ variables: [password('Q', 'other')] }],
    };

    expect(withoutPasswordValues(body)).toEqual({
      _id: 'c1',
      Environment: 'PROD',
      variables: [
        { name: 'A', type: 'string', value: 'plain' },
        {
          name: 'P',
          type: 'password',
          forced: true,
          addIfAbsent: false,
          valueConfigured: true,
        },
        { name: 'S', type: 'password', valueConfigured: true },
      ],
      nested: [
        {
          variables: [{ name: 'Q', type: 'password', valueConfigured: true }],
        },
      ],
    });
    expect(JSON.stringify(withoutPasswordValues(body))).not.toMatch(
      /secret|other|tv3/,
    );
  });

  it('finds passwords outside lists of records, as inherited constants', () => {
    const body = [
      {
        ...password('P', 'secret'),
        sourceBase: 'Project',
        sourceModel: 'X',
        sourceId: 'k1',
        forced: false,
      },
      { name: 'S', type: 'string', value: 'v', sourceId: 'k1' },
    ];
    expect(withoutPasswordValues(body)).toEqual([
      {
        name: 'P',
        type: 'password',
        sourceBase: 'Project',
        sourceModel: 'X',
        sourceId: 'k1',
        forced: false,
        valueConfigured: true,
      },
      { name: 'S', type: 'string', value: 'v', sourceId: 'k1' },
    ]);
  });

  it('says when a value cannot be decrypted', () => {
    const body = [
      { variables: [password('P', null, { valueState: 'unreadable' })] },
    ];
    expect(withoutPasswordValues(body)).toEqual([
      {
        variables: [
          {
            name: 'P',
            type: 'password',
            valueConfigured: true,
            valueState: 'unreadable',
          },
        ],
      },
    ]);
  });

  it('uses what documents send as JSON', () => {
    const doc = {
      toJSON: () => ({ variables: [password('P', 'secret')], when: 1 }),
    };
    expect(withoutPasswordValues(doc)).toEqual({
      variables: [{ name: 'P', type: 'password', valueConfigured: true }],
      when: 1,
    });
    expect(withoutPasswordValues(undefined)).toBeUndefined();
    expect(withoutPasswordValues(5)).toBe(5);
  });

  it('does not expose a comparison tag for a masked password', async () => {
    const [result] = withoutPasswordValues({
      variables: [
        password('P', 'fictional-password', { valueTag: 'ct1.fake' }),
      ],
    }).variables;
    expect(result).toEqual({
      name: 'P',
      type: 'password',
      valueConfigured: true,
    });
    expect(result).not.toHaveProperty('valueTag');
    const [saved] = await resolvePasswordSources(
      [{ name: 'P', type: 'password', value: 'new', valueTag: 'ct1.fake' }],
      async () => null,
    );
    expect(saved).not.toHaveProperty('valueTag');
  });
});

describe('resolvePasswordSources', () => {
  const records = {
    v1: {
      variables: [
        password('P', 'old'),
        password('U', null, { valueState: 'unreadable' }),
      ],
    },
    v2: {
      variables: [
        password('P', 'new'),
        { name: 'S', type: 'string', value: 'x' },
      ],
    },
  };
  const read = jest.fn(async (id: string) => records[id] ?? null);
  beforeEach(() => read.mockClear());

  it('keeps new values and copies saved ones, also under another name', async () => {
    const result = await resolvePasswordSources(
      [
        {
          name: 'A',
          type: 'string',
          value: 'a',
          source: { id: 'v1', name: 'P' },
        },
        password('N', 'typed', { valueConfigured: true }),
        { name: 'K', type: 'password', source: { id: 'v2', name: 'P' } },
        { name: 'R', type: 'password', source: { id: 'v1', name: 'P' } },
        { name: 'P', type: 'password', source: { id: 'v1', name: 'P' } },
      ],
      read,
    );
    expect(result).toEqual([
      { name: 'A', type: 'string', value: 'a' },
      password('N', 'typed'),
      password('K', 'new'),
      password('R', 'old'),
      password('P', 'old'),
    ]);
    // Each record is read once
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('keeps an empty new value', async () => {
    expect(await resolvePasswordSources([password('P', '')], read)).toEqual([
      password('P', ''),
    ]);
  });

  it.each([
    [{ name: 'P', type: 'password' }, 'needs a value'],
    [password('P', null), 'needs a value'],
    [password('P', 5), 'needs a value'],
    [
      {
        name: 'P',
        type: 'password',
        valueState: 'unreadable',
        valueConfigured: true,
      },
      'needs a value',
    ],
    [
      password('P', 'x', { source: { id: 'v1', name: 'P' } }),
      'both a value and a source',
    ],
    [{ name: 'P', type: 'password', source: 'v1' }, 'is not valid'],
    [{ name: 'P', type: 'password', source: { id: 'v1' } }, 'is not valid'],
    [
      { name: 'P', type: 'password', source: { id: 'none', name: 'P' } },
      'cannot be found',
    ],
    [
      { name: 'P', type: 'password', source: { id: 'v2', name: 'S' } },
      'cannot be found',
    ],
    [
      { name: 'P', type: 'password', source: { id: 'v1', name: 'U' } },
      'cannot be decrypted',
    ],
  ])('refuses %p', async (variable, message) => {
    await expect(
      resolvePasswordSources([variable], read),
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining(message),
    });
  });

  it('refuses a source the user cannot read, as one that does not exist', async () => {
    const failing = async () => {
      throw new Error('hidden');
    };
    await expect(
      resolvePasswordSources(
        [{ name: 'P', type: 'password', source: { id: 'v1', name: 'P' } }],
        failing,
      ),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('revealedPassword', () => {
  const record = {
    variables: [
      password('P', 'secret'),
      password('U', null, { valueState: 'unreadable' }),
      { name: 'S', type: 'string', value: 'x' },
    ],
  };

  it('returns one value', () => {
    expect(revealedPassword(record, 'P')).toEqual({ value: 'secret' });
  });

  it('answers null for a record that cannot be seen', () => {
    expect(revealedPassword(null, 'P')).toBeNull();
  });

  it('refuses other variables and unreadable values', () => {
    expect(() => revealedPassword(record, 'S')).toThrow(
      'There is no password of that name',
    );
    expect(() => revealedPassword(record, 'U')).toThrow(
      'The password cannot be decrypted',
    );
  });
});
