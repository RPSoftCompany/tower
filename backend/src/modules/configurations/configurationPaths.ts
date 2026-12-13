import { escapeRegExp } from '../../helpers/regexHelper';

/**
 * Finding configuration paths: saved configurations, and levels with
 * constant variables, whose base values or base names match a query.
 *
 * A path is the values of the bases that apply, in order (a template of the
 * first base's value leaves bases out), with EMPTY for a base without a
 * value. A configuration has every base that applies; a level of constant
 * variables ends with the last base it is set at. Only paths saved exist:
 * values are never combined into new ones.
 */

export const EMPTY = '__NONE__';
export const MAX_RESULTS = 50;
export const DEFAULT_RESULTS = 20;
// Matching documents read for ranking, at most
export const CANDIDATES = 500;
const MAX_TERMS = 8;
const MAX_TERM_LENGTH = 100;

export type PathKind = 'configuration' | 'constants';

export interface PathBase {
  name: string;
}

export interface PathModel {
  base: string;
  name: string;
  options?: { templateEnabled?: boolean };
  template?: boolean[];
}

export interface QueryTerm {
  // Only values of this base
  base?: string;
  text: string;
}

export interface FoundPath {
  kind: PathKind;
  path: Array<{ base: string; value: string }>;
  variables: number;
  version?: number;
  effectiveDate?: Date;
}

const simple = (text: string) => text.toLowerCase().replace(/\s+/g, '');

/**
 * Words of a query; `base:value` limits a word to one base, its name written
 * without spaces, in any case.
 */
export const parseQuery = (query: unknown, bases: PathBase[]): QueryTerm[] => {
  if (typeof query !== 'string') {
    return [];
  }
  return query
    .trim()
    .split(/\s+/)
    .filter((el) => el)
    .slice(0, MAX_TERMS)
    .map((word) => word.slice(0, MAX_TERM_LENGTH))
    .map((word) => {
      const colon = word.indexOf(':');
      if (colon > 0) {
        const base = bases.find(
          (el) => simple(el.name) === simple(word.slice(0, colon)),
        );
        if (base) {
          return { base: base.name, text: word.slice(colon + 1) };
        }
      }
      return { text: word };
    })
    .filter((el) => el.text);
};

const hasValue = { $exists: true, $nin: [null, ''] };

/**
 * A query condition: every word matches a value, or names a base with a
 * value.
 */
export const termsFilter = (terms: QueryTerm[], bases: PathBase[]) =>
  terms.map((term) => {
    const regex = { $regex: escapeRegExp(term.text), $options: 'i' };
    if (term.base) {
      return { [term.base]: regex };
    }
    const named = bases.filter((el) =>
      simple(el.name).includes(simple(term.text)),
    );
    return {
      $or: [
        ...bases.map((el) => ({ [el.name]: regex })),
        ...named.map((el) => ({ [el.name]: hasValue })),
      ],
    };
  });

export const applicableBases = (
  bases: PathBase[],
  models: PathModel[],
  first: unknown,
) => {
  const model = models.find(
    (el) => el.base === bases[0]?.name && el.name === first,
  );
  return model?.options?.templateEnabled && Array.isArray(model.template)
    ? bases.filter((_, index) => index === 0 || model.template[index])
    : bases;
};

const valueOf = (doc: any, base: string) =>
  doc[base] === undefined || doc[base] === null || doc[base] === ''
    ? EMPTY
    : `${doc[base]}`;

/**
 * The path of a saved document, or null when it is not one that can be
 * opened: a value of a model that no longer exists, a value of a base that
 * does not apply, or constant variables set at every base.
 */
export const pathOf = (
  doc: any,
  kind: PathKind,
  bases: PathBase[],
  models: PathModel[],
): FoundPath | null => {
  const applicable = applicableBases(bases, models, doc[bases[0]?.name ?? '']);
  const others = bases.filter((el) => !applicable.includes(el));
  if (others.some((el) => valueOf(doc, el.name) !== EMPTY)) {
    return null;
  }

  let depth = applicable.length;
  if (kind === 'constants') {
    while (depth > 0 && valueOf(doc, applicable[depth - 1].name) === EMPTY) {
      depth--;
    }
    if (depth === 0 || depth === applicable.length) {
      return null;
    }
  }

  const path = applicable.slice(0, depth).map((el) => ({
    base: el.name,
    value: valueOf(doc, el.name),
  }));
  const exists = path.every(
    (el) =>
      el.value === EMPTY ||
      models.some((model) => model.base === el.base && model.name === el.value),
  );
  if (!exists) {
    return null;
  }

  const found: FoundPath = { kind, path, variables: doc.variables ?? 0 };
  if (doc.version !== undefined) {
    found.version = doc.version;
  }
  if (doc.effectiveDate) {
    found.effectiveDate = doc.effectiveDate;
  }
  return found;
};

/**
 * How well a path matches: for each word, its best match (the whole value 4,
 * its start 3, a part 2, the base name 1); 0 when a word matches nothing.
 */
export const scoreOf = (found: FoundPath, terms: QueryTerm[]) => {
  let total = 0;
  for (const term of terms) {
    const text = term.text.toLowerCase();
    let best = 0;
    for (const segment of found.path) {
      if (term.base && segment.base !== term.base) {
        continue;
      }
      const value = segment.value === EMPTY ? '' : segment.value.toLowerCase();
      if (value === text) {
        best = Math.max(best, 4);
      } else if (value.startsWith(text)) {
        best = Math.max(best, 3);
      } else if (value.includes(text)) {
        best = Math.max(best, 2);
      } else if (
        !term.base &&
        segment.value !== EMPTY &&
        simple(segment.base).includes(simple(term.text))
      ) {
        best = Math.max(best, 1);
      }
    }
    if (best === 0) {
      return 0;
    }
    total += best;
  }
  return total;
};

const textOf = (found: FoundPath) => found.path.map((el) => el.value).join('/');

/**
 * Paths that match every word, best first; then shorter paths, then in
 * alphabetical order. The same path is listed once.
 */
export const ranked = (found: FoundPath[], terms: QueryTerm[]) => {
  const seen = new Set<string>();
  return found
    .map((el) => ({ el, score: scoreOf(el, terms) }))
    .filter(({ el, score }) => {
      const key = `${el.kind}:${JSON.stringify(el.path)}`;
      if (score === 0 || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.el.path.length - b.el.path.length ||
        textOf(a.el).localeCompare(textOf(b.el)),
    )
    .map(({ el }) => el);
};
