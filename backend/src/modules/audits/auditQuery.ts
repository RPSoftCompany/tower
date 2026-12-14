import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { SENSITIVE_PATH } from '../../helpers/auditSanitizer';
import { escapeRegExp, userRegExp } from '../../helpers/regexHelper';

export const MAX_LIMIT = 100;
export const DEFAULT_LIMIT = 20;
export const MAX_SKIP = 1_000_000;
export const MAX_SEARCH = 200;
export const LEGACY_MAX_LIMIT = 1000;

export const SORTS = ['date', 'user', 'method', 'entity', 'outcome'] as const;
export type AuditSort = (typeof SORTS)[number];

/** The query of GET /audits/events, checked */
export interface AuditQuery {
  q?: string;
  from?: Date;
  to?: Date;
  /** A member's id, or none for requests made without a user */
  user?: Types.ObjectId | 'none';
  entity?: string;
  method?: string;
  notMethod?: string;
  outcome?: 'success' | 'failure';
  /** An exact code, a family (4 for 4xx), or unknown */
  statusCode?: number | { family: number } | 'unknown';
  sort: AuditSort;
  descending: boolean;
  skip: number;
  limit: number;
}

const METHOD = /^[A-Z]{3,7}$/;

const bad = (message: string) => new BadRequestException(message);

const single = (raw: Record<string, unknown>, name: string) => {
  const value = raw[name];

  if (value === undefined || value === '') {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw bad(`${name} must be given once`);
  }

  return value;
};

const dateOf = (raw: Record<string, unknown>, name: string) => {
  const value = single(raw, name);

  if (value === undefined) {
    return undefined;
  }

  // Only full times with a zone: a time without one would be ambiguous
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(
      value,
    )
  ) {
    throw bad(`${name} must be an ISO 8601 time with a time zone`);
  }

  const date = new Date(value);

  if (isNaN(date.getTime())) {
    throw bad(`${name} is not a valid time`);
  }

  return date;
};

const integerOf = (
  raw: Record<string, unknown>,
  name: string,
  min: number,
  max: number,
  fallback: number,
) => {
  const value = single(raw, name);

  if (value === undefined) {
    return fallback;
  }

  if (!/^\d+$/.test(value) || +value < min || +value > max) {
    throw bad(`${name} must be a whole number from ${min} to ${max}`);
  }

  return +value;
};

const methodOf = (raw: Record<string, unknown>, name: string) => {
  const value = single(raw, name);

  if (value !== undefined && !METHOD.test(value)) {
    throw bad(`${name} must be an HTTP method, such as GET`);
  }

  return value;
};

/**
 * Checks the query parameters of GET /audits/events.
 */
export const parseAuditQuery = (raw: Record<string, unknown>): AuditQuery => {
  const known = [
    'q',
    'from',
    'to',
    'user',
    'entity',
    'method',
    'notMethod',
    'outcome',
    'statusCode',
    'sort',
    'order',
    'skip',
    'limit',
  ];
  const unknown = Object.keys(raw).filter((key) => !known.includes(key));

  if (unknown.length) {
    throw bad(`Unknown parameters: ${unknown.join(', ')}`);
  }

  const query: AuditQuery = {
    sort: 'date',
    descending: true,
    skip: integerOf(raw, 'skip', 0, MAX_SKIP, 0),
    limit: integerOf(raw, 'limit', 1, MAX_LIMIT, DEFAULT_LIMIT),
  };

  const q = single(raw, 'q')?.trim();

  if (q) {
    if (q.length > MAX_SEARCH) {
      throw bad(`q must be at most ${MAX_SEARCH} characters`);
    }

    query.q = q;
  }

  query.from = dateOf(raw, 'from');
  query.to = dateOf(raw, 'to');

  if (query.from && query.to && query.from > query.to) {
    throw bad('from must not be after to');
  }

  const user = single(raw, 'user');

  if (user === 'none') {
    query.user = 'none';
  } else if (user !== undefined) {
    if (!/^[0-9a-f]{24}$/i.test(user)) {
      throw bad('user must be the id of a user, or none');
    }

    query.user = new Types.ObjectId(user);
  }

  const entity = single(raw, 'entity');

  if (entity !== undefined) {
    if (entity.length > 100) {
      throw bad('entity must be at most 100 characters');
    }

    query.entity = entity;
  }

  query.method = methodOf(raw, 'method');
  query.notMethod = methodOf(raw, 'notMethod');

  const outcome = single(raw, 'outcome');

  if (outcome !== undefined) {
    if (outcome !== 'success' && outcome !== 'failure') {
      throw bad('outcome must be success or failure');
    }

    query.outcome = outcome;
  }

  const statusCode = single(raw, 'statusCode');

  if (statusCode === 'unknown') {
    query.statusCode = 'unknown';
  } else if (/^[1-5]xx$/i.test(statusCode ?? '')) {
    query.statusCode = { family: +statusCode[0] };
  } else if (/^[1-5]\d\d$/.test(statusCode ?? '')) {
    query.statusCode = +statusCode;
  } else if (statusCode !== undefined) {
    throw bad(
      'statusCode must be a code such as 404, a family such as 4xx, or unknown',
    );
  }

  const sort = single(raw, 'sort');

  if (sort !== undefined) {
    if (!SORTS.includes(sort as AuditSort)) {
      throw bad(`sort must be one of ${SORTS.join(', ')}`);
    }

    query.sort = sort as AuditSort;
  }

  const order = single(raw, 'order');

  if (order !== undefined) {
    if (order !== 'asc' && order !== 'desc') {
      throw bad('order must be asc or desc');
    }

    query.descending = order === 'desc';
  }

  return query;
};

/**
 * A condition on the path that never matches a path saved before Tower 4.0
 * that may hold a credential: matching it could reveal what is withheld.
 * Paths saved since then had credentials removed before saving.
 */
export const onSafePath = (condition: any) => ({
  $and: [
    { url: condition },
    {
      $or: [
        { redaction: { $exists: true } },
        { url: { $not: SENSITIVE_PATH } },
      ],
    },
  ],
});

/**
 * The MongoDB filter of a checked query. Searching never looks at bodies,
 * query parameters or errors.
 *
 * @param query The checked query
 * @param usersNamed Ids of the users whose current name matches the search,
 *  for records saved without one
 */
export const matchOf = (
  query: AuditQuery,
  usersNamed: Types.ObjectId[] = [],
) => {
  const and: any[] = [];

  if (query.q) {
    const pattern = { $regex: escapeRegExp(query.q), $options: 'i' };

    and.push({
      $or: [
        onSafePath(pattern),
        { entity: pattern },
        { username: pattern },
        ...(usersNamed.length
          ? [{ username: { $exists: false }, userId: { $in: usersNamed } }]
          : []),
      ],
    });
  }

  if (query.from || query.to) {
    and.push({
      date: {
        ...(query.from ? { $gte: query.from } : {}),
        ...(query.to ? { $lte: query.to } : {}),
      },
    });
  }

  if (query.user === 'none') {
    and.push({ userId: null });
  } else if (query.user) {
    and.push({ userId: query.user });
  }

  if (query.entity !== undefined) {
    and.push({ entity: query.entity });
  }

  if (query.method) {
    and.push({ method: query.method });
  }

  if (query.notMethod) {
    and.push({ method: { $ne: query.notMethod } });
  }

  if (query.outcome) {
    and.push({ status: query.outcome === 'success' ? 'SUCCESS' : 'ERROR' });
  }

  if (query.statusCode === 'unknown') {
    and.push({ statusCode: { $nin: rangeOf(100, 599) } });
  } else if (typeof query.statusCode === 'number') {
    and.push({
      statusCode: { $in: [query.statusCode, `${query.statusCode}`] },
    });
  } else if (query.statusCode) {
    const from = query.statusCode.family * 100;

    and.push({ statusCode: { $in: rangeOf(from, from + 99) } });
  }

  return and.length ? { $and: and } : {};
};

// Codes are numbers, but nothing stopped them from being saved as strings
const rangeOf = (from: number, to: number) => {
  const codes: Array<number | string> = [];

  for (let code = from; code <= to; code++) {
    codes.push(code, `${code}`);
  }

  return codes;
};

/**
 * The order of a checked query; the time and the id make it stable.
 */
export const sortOf = (query: AuditQuery) => {
  const direction = query.descending ? -1 : 1;
  const fields: Record<AuditSort, Record<string, 1 | -1>> = {
    date: {},
    user: { sortUser: direction },
    method: { method: direction },
    entity: { entity: direction },
    outcome: { status: direction, statusCode: direction },
  };

  return {
    ...fields[query.sort],
    date: query.sort === 'date' ? direction : -1,
    _id: query.sort === 'date' ? direction : -1,
  };
};

//====================================================
// The filter of GET /audits and /audits/count
//====================================================

/** Fields of records the legacy filter may match and order by */
const LEGACY_FIELDS = [
  '_id',
  'entity',
  'url',
  'method',
  'status',
  'statusCode',
  'date',
  'user',
  'userId',
];

/** Fields it may select */
export const LEGACY_OUTPUT = [
  '_id',
  'entity',
  'url',
  'method',
  'query',
  'body',
  'status',
  'statusCode',
  'errorDescription',
  'date',
  'user',
];

const LEGACY_OPERATORS = [
  'like',
  'ilike',
  '$eq',
  '$ne',
  '$gt',
  '$gte',
  '$lt',
  '$lte',
  '$in',
  '$nin',
  '$exists',
  '$regex',
  '$options',
];

const isPrimitive = (value: any) =>
  value === null ||
  ['string', 'number', 'boolean'].includes(typeof value) ||
  value instanceof Date;

/**
 * Checks the where of a legacy filter: only metadata fields, only simple
 * operators, so request bodies, query parameters and errors can never be
 * matched, nor counted.
 */
export const checkLegacyWhere = (where: any, depth = 0) => {
  if (depth > 8) {
    throw bad('The filter is nested too deeply');
  }

  if (!where || typeof where !== 'object' || Array.isArray(where)) {
    throw bad('where must be an object');
  }

  for (const [key, value] of Object.entries(where)) {
    if (key === 'and' || key === 'or' || key === '$and' || key === '$or') {
      if (!Array.isArray(value)) {
        throw bad(`${key} must be a list`);
      }

      value.forEach((el) => checkLegacyWhere(el, depth + 1));
      continue;
    }

    if (!LEGACY_FIELDS.includes(key)) {
      throw bad(
        `Audit records can be filtered by ${LEGACY_FIELDS.join(', ')} only`,
      );
    }

    if (isPrimitive(value)) {
      continue;
    }

    if (typeof value !== 'object' || Array.isArray(value)) {
      throw bad(`Invalid condition on ${key}`);
    }

    for (const [operator, operand] of Object.entries(value)) {
      if (!LEGACY_OPERATORS.includes(operator)) {
        throw bad(`The operator ${operator} is not allowed on audit records`);
      }

      const operands = Array.isArray(operand) ? operand : [operand];

      if (!operands.every(isPrimitive)) {
        throw bad(`Invalid condition on ${key}`);
      }
    }
  }
};

/**
 * The MongoDB filter of a checked legacy where. Conditions on user match the
 * name recorded with the request, or, for older records, the user's name now.
 *
 * @param where The checked where
 * @param usersMatching Ids of the users whose current name matches a
 *  condition on user
 */
export const legacyMatchOf = async (
  where: any,
  usersMatching: (condition: any) => Promise<Types.ObjectId[]>,
): Promise<any> => {
  const and: any[] = [];

  for (const [key, value] of Object.entries(where)) {
    if (['and', 'or', '$and', '$or'].includes(key)) {
      const list = await Promise.all(
        (value as any[]).map((el) => legacyMatchOf(el, usersMatching)),
      );

      and.push({ [key.startsWith('$') ? key : `$${key}`]: list });
      continue;
    }

    if (key === 'user') {
      const condition = regExpOf(value) ?? value;

      and.push({
        $or: [
          { username: condition },
          {
            username: { $exists: false },
            userId: { $in: await usersMatching(condition) },
          },
        ],
      });
    } else if (key === 'url') {
      and.push(onSafePath(regExpOf(value) ?? value));
    } else {
      and.push(legacyClauseOf(key, value));
    }
  }

  return and.length ? { $and: and } : {};
};

// like, ilike and $regex as a regular expression
const regExpOf = (value: any): RegExp | undefined => {
  if (!value || typeof value !== 'object' || value instanceof Date) {
    return undefined;
  }

  if (Object.prototype.hasOwnProperty.call(value, 'like')) {
    return userRegExp(value.like);
  }

  if (Object.prototype.hasOwnProperty.call(value, 'ilike')) {
    return userRegExp(value.ilike, 'i');
  }

  if (Object.prototype.hasOwnProperty.call(value, '$regex')) {
    return userRegExp(value.$regex, value.$options);
  }

  return undefined;
};

/** Fields saved as other types than the text the legacy API returns */
const CONVERTED = ['date', 'statusCode', '_id', 'userId'];

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})?$/;

// The legacy API matched the text it returns: times as ISO strings, codes as
// text. A value is matched as text and as what is saved.
const alternativesOf = (key: string, value: any): any[] => {
  if (key === 'date' && typeof value === 'string' && ISO_TIME.test(value)) {
    return [new Date(value), value];
  }

  if (key === 'statusCode' && /^-?\d+$/.test(`${value}`)) {
    return [+value, `${value}`];
  }

  if (
    (key === '_id' || key === 'userId') &&
    /^[0-9a-f]{24}$/i.test(`${value}`)
  ) {
    return [new Types.ObjectId(`${value}`), value];
  }

  return [value];
};

const legacyClauseOf = (key: string, value: any) => {
  const pattern = regExpOf(value);

  if (pattern) {
    if (!CONVERTED.includes(key)) {
      return { [key]: pattern };
    }

    // Matched against the text the record is returned as
    return {
      $expr: {
        $regexMatch: {
          input: { $toString: `$${key}` },
          regex: pattern.source,
          options: pattern.flags.replace(/[^imsx]/g, ''),
        },
      },
    };
  }

  if (!CONVERTED.includes(key)) {
    return { [key]: value };
  }

  if (isPrimitive(value)) {
    return { [key]: { $in: alternativesOf(key, value) } };
  }

  const condition: Record<string, any> = {};

  for (const [operator, operand] of Object.entries(value)) {
    const alternatives = [operand]
      .flat()
      .flatMap((el) => alternativesOf(key, el));

    if (operator === '$eq' || operator === '$in') {
      condition.$in = [...(condition.$in ?? []), ...alternatives];
    } else if (operator === '$ne' || operator === '$nin') {
      condition.$nin = [...(condition.$nin ?? []), ...alternatives];
    } else if (operator === '$exists') {
      condition.$exists = operand;
    } else {
      // A comparison, with the saved type
      condition[operator] = alternatives[0];
    }
  }

  return { [key]: condition };
};

/**
 * Checks the order of a legacy filter, as an object or "field ASC|DESC".
 */
export const legacySortOf = (order: any): Record<string, 1 | -1> => {
  const sort: Record<string, 1 | -1> = {};

  if (order === undefined || order === null || order === '') {
    return { date: -1, _id: -1 };
  }

  const entries: Array<[string, any]> =
    typeof order === 'string'
      ? [order.trim().split(/\s+/) as [string, any]].map(
          ([name, direction]) => [
            name,
            /^desc$/i.test(direction ?? '') ? -1 : 1,
          ],
        )
      : typeof order === 'object' && !Array.isArray(order)
        ? Object.entries(order)
        : null;

  if (!entries) {
    throw bad('order must be an object or "field ASC|DESC"');
  }

  for (const [name, direction] of entries) {
    const field = name === 'userId.username' ? 'user' : name;

    if (!LEGACY_FIELDS.includes(field)) {
      throw bad(
        `Audit records can be ordered by ${LEGACY_FIELDS.join(', ')} only`,
      );
    }

    const value =
      typeof direction === 'string' && /^desc$/i.test(direction)
        ? -1
        : +direction;

    if (value !== 1 && value !== -1) {
      throw bad('Directions of order must be 1 or -1');
    }

    sort[field === 'user' ? 'sortUser' : field] = value;
  }

  return { ...sort, date: sort.date ?? -1, _id: sort._id ?? -1 };
};

/**
 * Checks the fields of a legacy filter.
 */
export const legacyFieldsOf = (fields: any): string[] | undefined => {
  if (fields === undefined || fields === null) {
    return undefined;
  }

  if (typeof fields !== 'object' || Array.isArray(fields)) {
    throw bad('fields must be an object');
  }

  const selected = Object.keys(fields).filter((key) => fields[key] === true);

  for (const field of selected) {
    if (!LEGACY_OUTPUT.includes(field)) {
      throw bad(`Audit records have the fields ${LEGACY_OUTPUT.join(', ')}`);
    }
  }

  return selected.length ? selected : undefined;
};

/**
 * Checks skip and limit of a legacy filter; limit is at most 1000.
 */
export const legacyPageOf = (filter: any) => {
  const number = (value: any, name: string, max: number) => {
    if (value === undefined || value === null) {
      return undefined;
    }

    if (!Number.isInteger(+value) || +value < 0 || +value > max) {
      throw bad(`${name} must be a whole number from 0 to ${max}`);
    }

    return +value;
  };

  return {
    skip: number(filter?.skip ?? filter?.offset, 'skip', MAX_SKIP) ?? 0,
    limit: Math.min(
      number(filter?.limit, 'limit', Number.MAX_SAFE_INTEGER) ||
        LEGACY_MAX_LIMIT,
      LEGACY_MAX_LIMIT,
    ),
  };
};
