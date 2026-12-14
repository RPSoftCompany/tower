/**
 * Files of variables (docs/import-export-4.0.md): what export with passwords
 * returns. Export without passwords is written by the UI.
 */

export const VARIABLES_FILE_FORMAT = 'tower/variables/2';

export type VariablesFileKind = 'configuration' | 'constantVariables';

/**
 * A saved version as a file with the values of its passwords. A password
 * that cannot be decrypted is omitted as unreadable.
 *
 * @param record A version the user can see, with passwords decrypted.
 * @param baseNames Names of the bases, in order.
 */
export const variablesFile = (
  kind: VariablesFileKind,
  record: any,
  baseNames: string[],
) => {
  const plain =
    typeof record?.toObject === 'function' ? record.toObject() : record;

  const models: Record<string, string> = {};
  for (const base of baseNames) {
    if (typeof plain[base] === 'string') {
      models[base] = plain[base];
    }
  }

  let included = 0;
  let omitted = 0;
  const variables = (plain.variables ?? []).map((el: any) => {
    const out: Record<string, unknown> = { name: el.name, type: el.type };
    if (kind === 'constantVariables') {
      out.forced = !!el.forced;
      out.addIfAbsent = !!el.addIfAbsent;
    }
    if (el.type === 'password') {
      if (el.valueState !== 'unreadable' && typeof el.value === 'string') {
        out.value = el.value;
        included++;
      } else {
        out.valueOmitted = true;
        out.valueState = 'unreadable';
        omitted++;
      }
    } else {
      out.value = el.value;
      if (el.valueKey !== undefined && el.valueKey !== null) {
        out.valueKey = el.valueKey;
      }
    }
    return out;
  });

  return {
    file: {
      format: VARIABLES_FILE_FORMAT,
      kind,
      exportedAt: new Date().toISOString(),
      source: { models, version: plain.version },
      passwords: 'included',
      variables,
    },
    included,
    omitted,
  };
};
