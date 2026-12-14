/**
 * Find variable: what can be searched and how (docs/find-variable.md).
 */

export const SEARCH_TARGETS = ['name', 'value', 'type'];
export const SEARCH_MATCHES = ['contains', 'exact', 'regex'];
export const MAX_SEARCH_LENGTH = 1000;

// The types of variables of the configuration schema
export const VARIABLE_TYPES = [
  'string',
  'number',
  'list',
  'text',
  'boolean',
  'password',
  'Vault',
  'AWS SM',
  'AZURE keyVault',
];

export interface VariableQuery {
  target: string;
  match: string;
  text: unknown;
  // The first bases of the path, each with a value or null for an empty one
  scope?: unknown;
}

/**
 * The query of GET /configurations/findVariable. The parameters of 3.x
 * (valueOrName, isRegex) still work; an exact search in values no longer
 * finds passwords, which have their own search.
 */
export const variableQueryOf = (params: Record<string, unknown>) => {
  const target =
    params.target ??
    (params.valueOrName === true || params.valueOrName === 'true'
      ? 'value'
      : 'name');
  const match =
    params.match ??
    (params.target === undefined
      ? params.isRegex === true || params.isRegex === 'true'
        ? 'regex'
        : 'exact'
      : 'contains');
  return {
    target: `${target}`,
    match: `${match}`,
    text: params.text ?? params.searchText,
    scope: params.scope,
  } as VariableQuery;
};

/**
 * A record of the results: without the text the search compared, and
 * without values of passwords, so that no comparison tag is added to them
 * either (results of other configurations must not show which passwords
 * are equal).
 */
export const withoutSearchFields = (record: any) => ({
  ...record,
  variables: (record.variables ?? []).map((variable: any) => {
    const result = { ...variable };
    delete result.stringVariable;
    if (result.type === 'password') {
      delete result.value;
    }
    return result;
  }),
});
