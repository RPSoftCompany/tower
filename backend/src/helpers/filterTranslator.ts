import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { Statement } from './clauses';
import { userRegExp } from './regexHelper';

/**
 * Filters of requests. Every condition a user gives goes through here before
 * a query, with the contract of the records it is for: what is not listed is
 * refused with 400. See SECURITY.md, Filters of requests.
 */

export interface MongoFilter {
  /** Fields that find records: see FilterContract */
  lookup?: readonly string[];
  fields?: Array<any>;
  where?: any;
  order?: any;
  limit?: number;
  skip?: number;
}

/** What a filter may name, for one kind of record */
export interface FilterContract {
  /** Fields of conditions and of the order */
  fields: readonly string[];
  /** Fields inside a list: conditions only, as a list cannot be ordered by them */
  items?: readonly string[];
  /** Fields that can only be returned */
  returned?: readonly string[];
  /**
   * Fields that say which record it is, not what it has. Equality of these is
   * evaluated together with the restriction, to use the indexes; any other
   * condition only after it.
   */
  lookup?: readonly string[];
}

const COMMON = ['_id'];
const VARIABLE_ITEMS = [
  'variables.name',
  'variables.type',
  'variables.valueKey',
];
// Values can be returned, without those of passwords, but not searched: a
// condition would also compare what is stored for passwords
const VARIABLES = ['variables', 'variables.value', '__metadata'];

const ofBases = (bases: readonly string[], prefix = '') =>
  bases.map((el) => `${prefix}${el}`);

export const configurationContract = (
  bases: readonly string[],
): FilterContract => ({
  fields: [
    ...COMMON,
    'version',
    'effectiveDate',
    'createdBy',
    'promoted',
    'draft',
    'comment',
    ...ofBases(bases),
    ...ofBases(bases, '__metadata.'),
  ],
  items: VARIABLE_ITEMS,
  returned: VARIABLES,
  lookup: [
    ...COMMON,
    'version',
    ...ofBases(bases),
    ...ofBases(bases, '__metadata.'),
  ],
});

export const constantVariableContract = (
  bases: readonly string[],
): FilterContract => ({
  fields: [
    ...COMMON,
    'version',
    'effectiveDate',
    'createdBy',
    ...ofBases(bases),
    ...ofBases(bases, '__metadata.'),
  ],
  items: [...VARIABLE_ITEMS, 'variables.forced', 'variables.addIfAbsent'],
  returned: VARIABLES,
  lookup: [
    ...COMMON,
    'version',
    ...ofBases(bases),
    ...ofBases(bases, '__metadata.'),
  ],
});

export const executionContract = (
  bases: readonly string[],
): FilterContract => ({
  fields: [
    ...COMMON,
    'correlationId',
    'trigger',
    'integration',
    'connectionId',
    'definition',
    'destination',
    'destinationKey',
    'sequence',
    'configurationId',
    'version',
    'revision',
    'userId',
    'outcome',
    'error',
    'createdAt',
    'startedAt',
    'endedAt',
    ...ofBases(bases, 'bases.'),
  ],
  returned: ['bases'],
  lookup: [...COMMON, 'correlationId', ...ofBases(bases, 'bases.')],
});

export const CONTRACTS = {
  configurationModel: {
    fields: [
      ...COMMON,
      'base',
      'name',
      'deleted',
      'options.hasRestrictions',
      'options.forceComment',
      'options.templateEnabled',
    ],
    items: ['rules'],
    returned: ['rules', 'restrictions', 'options', 'template'],
    lookup: [...COMMON, 'base', 'name'],
  },
  baseConfiguration: { fields: [...COMMON, 'name', 'sequenceNumber', 'icon'] },
  restConfiguration: {
    fields: [...COMMON, 'url', 'returnType', 'sequenceNumber', 'template'],
  },
  promotion: {
    fields: [...COMMON, 'base', 'fromModel'],
    items: ['toModels'],
    returned: ['toModels'],
  },
  group: {
    fields: [...COMMON, 'name'],
    items: ['roles'],
    returned: ['roles'],
  },
  role: { fields: [...COMMON, 'name'] },
  member: {
    fields: [
      ...COMMON,
      'username',
      'display',
      'type',
      'blocked',
      'temporaryBlocked',
      'technicalUser',
      'newUser',
      'isAdmin',
      'lastInvalidLoginAttemptDate',
      'invalidLoginAttempts',
    ],
    items: ['groups'],
    returned: ['groups'],
  },
  hook: {
    fields: [...COMMON, 'model', 'method'],
    items: ['hooks._id', 'hooks.url', 'hooks.method'],
    returned: ['hooks'],
  },
  // Credentials are never named here; answers leave them out anyway
  connection: {
    fields: [...COMMON, 'system', 'enabled', 'name', 'url', 'host', 'port'],
    returned: [
      'items',
      'namespace',
      'username',
      'useGlobalToken',
      'region',
      'authType',
      'hostKey',
    ],
  },
  accessToken: { fields: [...COMMON, 'userId', 'ttl', 'created'] },
} satisfies Record<string, FilterContract>;

const bad = (message: string) => new BadRequestException(message);

const isScalar = (value: any) =>
  value === null ||
  value === undefined ||
  ['string', 'number', 'boolean'].includes(typeof value) ||
  value instanceof Types.ObjectId ||
  value instanceof Date;

const isPlain = (value: any) =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  !(value instanceof Types.ObjectId) &&
  !(value instanceof Date);

const isList = (value: any) => Array.isArray(value) && value.every(isScalar);

/**
 * The operators of a condition, and what each may be given. $expr, $where and
 * any other that computes are not here: they run code, or fail depending on a
 * value.
 */
const OPERATORS: Record<string, (value: any) => boolean> = {
  $eq: (el) => isScalar(el) || isList(el),
  $ne: (el) => isScalar(el) || isList(el),
  $gt: isScalar,
  $gte: isScalar,
  $lt: isScalar,
  $lte: isScalar,
  $in: isList,
  $nin: isList,
  $all: isList,
  $exists: (el) => typeof el === 'boolean',
  $type: (el) => ['string', 'number'].includes(typeof el) || isList(el),
  $size: (el) => Number.isInteger(el) && el >= 0,
  $mod: (el) =>
    isList(el) && el.length === 2 && el.every(Number.isInteger) && el[0] !== 0,
  $regex: (el) => !!userRegExp(el),
  $options: (el) => typeof el === 'string' && /^[imsx]*$/.test(el),
};

const MAX_DEPTH = 10;

const checkOperators = (value: any, field: string, depth: number) => {
  if (depth > MAX_DEPTH) {
    throw bad('The filter is nested too deeply');
  }
  const entries = Object.entries(value);
  if (entries.length === 0) {
    throw bad(`The condition of ${field} is empty`);
  }
  for (const [operator, operand] of entries) {
    if (operator === '$not') {
      if (!isPlain(operand)) {
        throw bad('The value of $not is not valid');
      }
      checkOperators(operand, field, depth + 1);
    } else if (!Object.prototype.hasOwnProperty.call(OPERATORS, operator)) {
      throw bad(`${operator} is not allowed in filters`);
    } else if (!OPERATORS[operator](operand)) {
      throw bad(`The value of ${operator} is not valid`);
    }
  }
  if ('$options' in value && !('$regex' in value)) {
    throw bad('The value of $options is not valid');
  }
};

const checkElement = (
  value: any,
  field: string,
  contract: FilterContract,
  depth: number,
) => {
  if (!isPlain(value)) {
    throw bad('The value of $elemMatch is not valid');
  }
  if (Object.keys(value).some((el) => el.startsWith('$'))) {
    return checkOperators(value, field, depth);
  }
  for (const [key, condition] of Object.entries(value)) {
    checkField(`${field}.${key}`, condition, contract, depth);
  }
};

const checkField = (
  field: string,
  condition: any,
  contract: FilterContract,
  depth: number,
) => {
  const items = contract.items ?? [];

  // A list as a whole: conditions on its items, each checked as a field
  if (isPlain(condition) && '$elemMatch' in condition) {
    if (
      !items.some((el) => el === field || el.startsWith(`${field}.`)) ||
      Object.keys(condition).length > 1
    ) {
      throw bad(`${field} is not allowed in filters`);
    }
    return checkElement(condition.$elemMatch, field, contract, depth + 1);
  }

  if (!contract.fields.includes(field) && !items.includes(field)) {
    throw bad(`${field} is not allowed in filters`);
  }
  if (isPlain(condition)) {
    checkOperators(condition, field, depth + 1);
  } else if (!isScalar(condition) && !isList(condition)) {
    throw bad(`The condition of ${field} is not valid`);
  }
};

const LOGICAL: Record<string, string> = {
  or: '$or',
  and: '$and',
  $or: '$or',
  $and: '$and',
  $nor: '$nor',
};

/** A condition as MongoDB takes it, checked at every depth */
const conditionOf = (where: any, contract: FilterContract, depth = 0): any => {
  if (!isPlain(where)) {
    throw bad('where must be an object');
  }
  if (depth > MAX_DEPTH) {
    throw bad('The filter is nested too deeply');
  }

  const result: any = {};
  const all: any[] = [];
  for (const [key, value] of Object.entries<any>(where)) {
    if (Object.prototype.hasOwnProperty.call(LOGICAL, key)) {
      if (!Array.isArray(value) || value.length === 0) {
        throw bad(`The value of ${key} is not valid`);
      }
      // Each one kept, also when both or and $or are given
      all.push({
        [LOGICAL[key]]: value.map((el) => conditionOf(el, contract, depth + 1)),
      });
      continue;
    }
    if (key.startsWith('$')) {
      throw bad(`${key} is not allowed in filters`);
    }

    const like =
      depth === 0 &&
      isPlain(value) &&
      ['like', 'ilike'].find((el) =>
        Object.prototype.hasOwnProperty.call(value, el),
      );
    if (like) {
      checkField(key, null, contract, depth);
      result[key] = userRegExp(value[like], like === 'ilike' ? 'i' : undefined);
      continue;
    }

    checkField(key, value, contract, depth);
    result[key] = value;
  }

  if (all.length === 1) {
    return { ...result, ...all[0] };
  }
  return all.length > 1 ? { ...result, $and: all } : result;
};

const orderOf = (order: any, contract: FilterContract) => {
  const entries: Array<[string, any]> = [];
  if (typeof order === 'string') {
    const [, field, direction] =
      /^\s*(\S.*?)(?:\s+(ASC|DESC))?\s*$/i.exec(order) ?? [];
    if (field) {
      entries.push([field, /^desc$/i.test(direction ?? '') ? -1 : 1]);
    }
  } else if (isPlain(order)) {
    entries.push(...Object.entries(order));
  } else {
    throw bad('order must be an object or "field ASC|DESC"');
  }

  const result: Record<string, 1 | -1> = {};
  for (const [field, direction] of entries) {
    if (!contract.fields.includes(field)) {
      throw bad(`${field} is not allowed in filters`);
    }
    if (/^(1|asc|ascending)$/i.test(`${direction}`)) {
      result[field] = 1;
    } else if (/^(-1|desc|descending)$/i.test(`${direction}`)) {
      result[field] = -1;
    } else {
      throw bad('Directions of order must be 1 or -1');
    }
  }
  return entries.length > 0 ? result : undefined;
};

const numberOf = (value: any, name: string) => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const number = typeof value === 'string' ? Number(value) : value;
  if (!Number.isSafeInteger(number) || number < 0) {
    throw bad(`${name} must be a whole number`);
  }
  return number || undefined;
};

/**
 * A filter of a request, checked against the contract of its records and as
 * MongoDB takes it.
 *
 * @throws {BadRequestException} It names a field or an operator that is not
 * in the contract, or is not a filter.
 */
export const filterTranslator = (
  filter: Statement | undefined,
  contract: FilterContract,
): MongoFilter => {
  if (filter === undefined || filter === null) {
    return {
      fields: undefined,
      where: undefined,
      order: undefined,
      limit: undefined,
      skip: undefined,
    };
  }
  if (!isPlain(filter)) {
    throw bad('Invalid filter');
  }

  let fields: string[];
  if (filter.fields) {
    if (typeof filter.fields !== 'object') {
      throw bad('fields must be an object');
    }
    fields = Object.keys(filter.fields).filter(
      (key) => filter.fields[key] === true,
    );
    const known = [
      ...contract.fields,
      ...(contract.items ?? []),
      ...(contract.returned ?? []),
    ];
    const unknown = fields.find((el) => !known.includes(el));
    if (unknown !== undefined) {
      throw bad(`${unknown} is not allowed in filters`);
    }
  }

  return {
    lookup: contract.lookup,
    fields,
    where: filter.where ? conditionOf(filter.where, contract) : undefined,
    order: filter.order ? orderOf(filter.order, contract) : undefined,
    limit: numberOf(filter.limit, 'limit'),
    skip: numberOf(filter.skip, 'skip'),
  };
};

/**
 * Checks the values of bases given as an object of their own, not as a
 * filter: each a text, or null for none ({ $eq: null } means the same).
 */
export const checkBaseValues = (values: any, bases: readonly string[]) => {
  if (!isPlain(values)) {
    throw bad('Invalid filter');
  }
  for (const [key, value] of Object.entries<any>(values)) {
    if (!bases.includes(key)) {
      throw bad('Invalid base model');
    }
    const plain =
      isPlain(value) && Object.keys(value).join() === '$eq' ? value.$eq : value;
    if (plain !== null && plain !== undefined && typeof plain !== 'string') {
      throw bad('Values of bases must be strings');
    }
  }
};

/**
 * Nothing after it is evaluated before it: MongoDB does not move a condition
 * over a limit, while it merges and reorders conditions that follow each
 * other. It limits nothing.
 */
const BOUNDARY = { $limit: Number.MAX_SAFE_INTEGER };

const isEquality = (value: any) =>
  isScalar(value) ||
  (isPlain(value) &&
    Object.keys(value).join() === '$eq' &&
    isScalar(value.$eq));

/**
 * The stages that answer a filter. The restriction, of records the user may
 * not see, is always evaluated first: no other condition of the user is ever
 * evaluated on a record it leaves out, so nothing of it can be observed.
 *
 * @param restrictionObject - A condition made by the server
 * @param filter - A filter from filterTranslator
 */
export const prepareAggregateArray = (
  restrictionObject?: any,
  filter?: MongoFilter,
) => {
  const array: any[] = [];
  const where = filter?.where;

  if (restrictionObject) {
    const entries = Object.entries(where ?? {});
    const isLookup = ([key, value]: [string, any]) =>
      !!filter?.lookup?.includes(key) && isEquality(value);
    const lookup = entries.filter(isLookup);
    const rest = entries.filter((el) => !isLookup(el));

    array.push({
      $match:
        lookup.length > 0
          ? { $and: [Object.fromEntries(lookup), restrictionObject] }
          : restrictionObject,
    });
    if (rest.length > 0) {
      array.push(BOUNDARY, { $match: Object.fromEntries(rest) });
    }
  } else if (where) {
    array.push({ $match: where });
  }

  if (filter?.order) {
    array.push({ $sort: filter.order });
  }

  if (filter?.fields?.length > 0) {
    array.push({
      $project: Object.fromEntries(filter.fields.map((el) => [el, true])),
    });
  }

  if (filter?.skip) {
    array.push({ $skip: filter.skip });
  }

  if (filter?.limit) {
    array.push({ $limit: filter.limit });
  }

  return array;
};
