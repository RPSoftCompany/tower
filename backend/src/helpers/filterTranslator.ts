import { Statement } from './clauses';
import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { userRegExp } from './regexHelper';

export interface MongoFilter {
  fields?: Array<any>;
  where?: any;
  order?: any;
  limit?: number;
  skip?: number;
}

/**
 * The operators of a condition given by a user. Any other is refused: those
 * that run JavaScript in the database, and $expr, whose expressions can fail
 * on a record. MongoDB may evaluate a filter on records the user is not
 * allowed to see before it leaves them out, so an error that depends on a
 * value would tell what the value is.
 */
const ALLOWED_OPERATORS = new Set([
  '$eq',
  '$ne',
  '$gt',
  '$gte',
  '$lt',
  '$lte',
  '$in',
  '$nin',
  '$and',
  '$or',
  '$nor',
  '$not',
  '$exists',
  '$type',
  '$all',
  '$elemMatch',
  '$size',
  '$mod',
  '$regex',
  '$options',
]);

/**
 * Refuses a condition given by a user that has other operators, at any depth.
 * Every condition from a request goes through it before a query.
 */
export const checkOperators = (value: any) => {
  if (!value || typeof value !== 'object' || value instanceof Types.ObjectId) {
    return;
  }

  for (const key of Object.keys(value)) {
    if (key.startsWith('$') && !ALLOWED_OPERATORS.has(key)) {
      throw new BadRequestException(`${key} is not allowed in filters`);
    }

    checkOperators(value[key]);
  }
};

export const filterTranslator = (filter: Statement) => {
  const newFilter: MongoFilter = {
    fields: undefined,
    where: undefined,
    order: undefined,
    limit: filter?.limit ? filter?.limit : undefined,
    skip: filter?.skip ? filter?.skip : undefined,
  };

  if (!filter) {
    return newFilter;
  }

  if (filter.fields) {
    newFilter.fields = [];
    for (const key in filter.fields) {
      if (filter.fields[key] === true) {
        newFilter.fields.push(key);
      }
    }
  }

  if (filter.where) {
    checkOperators(filter.where);
    newFilter.where = {};

    for (const key in filter.where) {
      if (filter.where[key] instanceof Types.ObjectId) {
        newFilter.where[key] = filter.where[key];
      } else if (key === 'or') {
        newFilter.where.$or = filter.where.or;
      } else if (key === 'and') {
        newFilter.where.$and = filter.where.and;
      } else if (filter.where[key] && typeof filter.where[key] === 'object') {
        if (filter.where[key].hasOwnProperty('like')) {
          newFilter.where[key] = userRegExp((filter.where[key] as any)['like']);
        } else if (filter.where[key].hasOwnProperty('ilike')) {
          newFilter.where[key] = userRegExp(
            (filter.where[key] as any)['ilike'],
            'i',
          );
        } else {
          newFilter.where[key] = filter.where[key];
        }
      } else {
        newFilter.where[key] = filter.where[key];
      }
    }
  }

  if (filter.order) {
    if (typeof filter.order === 'object') {
      for (const key in filter.order) {
        if (!newFilter.order) {
          newFilter.order = {};
        }
        if (filter.order) {
          newFilter.order[key] = filter.order[key];
        }
      }
    } else {
      const nameRegex = /^[\S]+/;
      const sort = nameRegex.exec(filter.order);
      if (sort && sort[0]) {
        const sortName = sort[0];
        const sortOrderRegEx = /(ASC|DESC)$/i;
        const sortOrder = sortOrderRegEx.exec(filter.order);
        if (sortOrder && sortOrder[0]) {
          newFilter.order = {};
          newFilter.order[sortName] =
            `${sortOrder[0]}`.toUpperCase() === 'ASC' ? 1 : -1;
        } else {
          newFilter.order = {};
          newFilter.order[sortName] = 1;
        }
      }
    }
  }

  return newFilter;
};

export const prepareAggregateArray = (
  restrictionObject?: any,
  filter?: MongoFilter,
) => {
  const array = [];

  if (filter?.where) {
    array.push({
      $match: filter.where,
    });
  }

  if (restrictionObject) {
    array.push({
      $match: restrictionObject,
    });
  }

  if (filter?.order) {
    array.push({
      $sort: filter.order,
    });
  }

  if (filter?.fields) {
    const $project = {};
    filter.fields.forEach((el) => {
      $project[el] = true;
    });
    array.push({
      $project: $project,
    });
  }

  if (filter.skip) {
    array.push({
      $skip: filter.skip,
    });
  }

  if (filter.limit) {
    array.push({
      $limit: filter.limit,
    });
  }

  return array;
};
