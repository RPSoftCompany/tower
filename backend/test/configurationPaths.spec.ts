import {
  EMPTY,
  parseQuery,
  pathOf,
  ranked,
  termsFilter,
} from '../src/modules/configurations/configurationPaths';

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
  { base: 'Country', name: 'spainish' },
  { base: 'Tenant', name: 'acme' },
];

describe('Finding configuration paths', () => {
  it('reads words, and base:value for one base', () => {
    expect(parseQuery('  spain  tenant:AC ', bases)).toEqual([
      { text: 'spain' },
      { base: 'Tenant', text: 'AC' },
    ]);
    // Not a base: an ordinary word
    expect(parseQuery('city:x', bases)).toEqual([{ text: 'city:x' }]);
    expect(parseQuery(undefined, bases)).toEqual([]);
    expect(parseQuery('a b c d e f g h i j', bases)).toHaveLength(8);
  });

  it('match values as text, never as patterns', () => {
    const [condition] = termsFilter([{ text: 'a.*(' }], bases) as any[];
    expect(condition.$or[0]).toEqual({
      Region: { $regex: 'a\\.\\*\\(', $options: 'i' },
    });
    // The name of a base matches paths with a value for it
    const [named] = termsFilter([{ text: 'tenant' }], bases) as any[];
    expect(named.$or).toContainEqual({
      Tenant: { $exists: true, $nin: [null, ''] },
    });
  });

  it('are the paths saved, with Empty values in place', () => {
    expect(
      pathOf(
        { Region: 'emea', Tenant: 'acme', version: 3, variables: 2 },
        'configuration',
        bases,
        models,
      ),
    ).toEqual({
      kind: 'configuration',
      path: [
        { base: 'Region', value: 'emea' },
        { base: 'Country', value: EMPTY },
        { base: 'Tenant', value: 'acme' },
      ],
      variables: 2,
      version: 3,
    });

    // Constant variables: up to the last base they are set at
    expect(
      pathOf({ Region: 'emea', Country: 'spain' }, 'constants', bases, models)
        ?.path,
    ).toEqual([
      { base: 'Region', value: 'emea' },
      { base: 'Country', value: 'spain' },
    ]);
  });

  it('leave out bases a template does not use, and what cannot be opened', () => {
    expect(
      pathOf({ Region: 'flat', Tenant: 'acme' }, 'configuration', bases, models)
        ?.path,
    ).toEqual([
      { base: 'Region', value: 'flat' },
      { base: 'Tenant', value: 'acme' },
    ]);
    // A value of a base the template leaves out
    expect(
      pathOf(
        { Region: 'flat', Country: 'spain', Tenant: 'acme' },
        'configuration',
        bases,
        models,
      ),
    ).toBeNull();
    // A model deleted since
    expect(pathOf({ Region: 'apac' }, 'constants', bases, models)).toBeNull();
    // Constants set at every base are the configuration's
    expect(
      pathOf(
        { Region: 'emea', Country: 'spain', Tenant: 'acme' },
        'constants',
        bases,
        models,
      ),
    ).toBeNull();
  });

  it('are ranked: whole values, then starts, then parts', () => {
    const path = (...values: string[]) => ({
      kind: 'constants' as const,
      variables: 0,
      path: values.map((value, i) => ({ base: bases[i].name, value })),
    });
    const found = [
      path('emea', 'spainish'),
      path('emea', 'spain'),
      path('emea', 'spain'),
      path('emea', 'xspain'),
      path('emea', 'italy'),
    ];

    expect(
      ranked(found, [{ text: 'spain' }]).map((el) => el.path[1].value),
    ).toEqual(['spain', 'spainish', 'xspain']);
    // Every word must match
    expect(ranked(found, [{ text: 'spain' }, { text: 'acme' }])).toEqual([]);
    // A word for one base
    expect(ranked(found, [{ base: 'Region', text: 'spain' }])).toEqual([]);
  });
});
