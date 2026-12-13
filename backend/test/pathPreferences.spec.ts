import {
  parsePath,
  samePath,
  statusOf,
} from '../src/modules/path-preferences/pathPreferences';

const bases = [{ name: 'Region' }, { name: 'Country' }, { name: 'Tenant' }];
const models = [
  { base: 'Region', name: 'emea' },
  {
    base: 'Region',
    name: 'flat',
    options: { templateEnabled: true },
    template: [true, false, true],
  },
  { base: 'Country', name: 'spain' },
  {
    base: 'Tenant',
    name: 'acme',
    options: { hasRestrictions: true },
    restrictions: [{ Country: 'spain', __id: 'r1' }],
  },
  { base: 'Tenant', name: 'globex' },
];
const at = (...values: string[]) =>
  values.map((value, i) => ({ base: bases[i].name, value }));

describe('Pinned and recent paths', () => {
  it('are only bases and values', () => {
    expect(
      parsePath([{ base: 'Region', value: 'emea', variables: ['x'] }]),
    ).toEqual([{ base: 'Region', value: 'emea' }]);
    for (const wrong of [
      null,
      [],
      'emea',
      [{ base: 'Region' }],
      [{ base: 1, value: 'x' }],
    ]) {
      expect(() => parsePath(wrong)).toThrow('path must be');
    }
    expect(samePath(at('emea'), at('emea'))).toBe(true);
    expect(samePath(at('emea'), at('emea', 'spain'))).toBe(false);
  });

  it('are configurations or levels of constants', () => {
    expect(statusOf(at('emea', 'spain', 'acme'), bases, models, [])).toBe(
      'configuration',
    );
    expect(statusOf(at('emea', '__NONE__', 'globex'), bases, models, [])).toBe(
      'configuration',
    );
    expect(statusOf(at('emea', 'spain'), bases, models, [])).toBe('constants');
    // Template: Country does not apply
    expect(
      statusOf(
        [
          { base: 'Region', value: 'flat' },
          { base: 'Tenant', value: 'globex' },
        ],
        bases,
        models,
        [],
      ),
    ).toBe('configuration');
  });

  it('can never be opened again when a model or base is gone', () => {
    expect(statusOf(at('apac'), bases, models, [])).toBe('invalid');
    expect(statusOf(at('flat', 'spain'), bases, models, [])).toBe('invalid');
    expect(statusOf([{ base: 'City', value: 'x' }], bases, models, [])).toBe(
      'invalid',
    );
    expect(statusOf(at('emea', '__NONE__'), bases, models, [])).toBe('invalid');
  });

  it('are hidden, not invalid, while the user cannot see them', () => {
    expect(
      statusOf(at('emea', 'spain'), bases, models, [
        { base: 'Country', name: 'spain' },
      ]),
    ).toBe('hidden');
    expect(statusOf(at('emea', '__NONE__', 'acme'), bases, models, [])).toBe(
      'restricted',
    );
  });
});
