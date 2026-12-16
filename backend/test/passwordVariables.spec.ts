import {
  resolvePasswordSources,
  revealedPassword,
  withoutPasswordValues,
} from '../src/crypto/passwordVariables';
import { passwordSearchKey } from '../src/crypto/keys';
import { fingerprint } from '../src/crypto/passwordIndex';
import { clearKeys, useTestKeys } from './testKeys';

// Unit test: no database or running backend needed.
const password = (name: string, value: unknown, more = {}) => ({
  name,
  type: 'password',
  value,
  ...more,
});

describe('withoutPasswordValues', () => {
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

  describe('with keys', () => {
    beforeEach(() => useTestKeys());
    afterEach(() => clearKeys());

    const tagsOf = (...variables: any[]) =>
      withoutPasswordValues({ variables }).variables.map(
        (el: any) => el.valueTag,
      );

    // Decision D-12: versions are compared without values
    it('tags passwords, equal values with equal tags', () => {
      const [a, same, other, unreadable] = tagsOf(
        password('A', 'zażółć'),
        password('B', 'zażółć'),
        password('C', 'other'),
        password('D', null, { valueState: 'unreadable' }),
      );
      expect(a).toMatch(/^ct1\.[A-Za-z0-9_-]{22}$/);
      expect(same).toBe(a);
      expect(other).not.toBe(a);
      expect(unreadable).toBeUndefined();
      // Never a fingerprint of the password index
      expect(a).not.toContain(fingerprint(passwordSearchKey(), 'zażółć'));
      expect(JSON.stringify(tagsOf(password('A', 'zażółć')))).not.toContain(
        'zażółć',
      );
    });

    it('tags differently with another search key', () => {
      const [before] = tagsOf(password('A', 'value'));
      useTestKeys();
      expect(tagsOf(password('A', 'value'))[0]).not.toBe(before);
    });

    it('does not save tags sent back', async () => {
      const [resolved] = await resolvePasswordSources(
        [{ name: 'P', type: 'password', value: 'new', valueTag: 'ct1.x' }],
        async () => null,
      );
      expect(resolved).not.toHaveProperty('valueTag');
    });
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
