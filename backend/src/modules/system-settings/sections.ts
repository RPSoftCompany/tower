import { BadRequestException } from '@nestjs/common';

// Persistence contracts only. M1 does not replace active environment settings.
export interface Sections {
  sessionPolicy: { ttlSeconds: number };
  accountSecurity: {
    temporaryBlockingEnabled: boolean;
    invalidAttempts: number;
    blockDurationSeconds: number;
    ipFailureLimit: number;
  };
}

export type Section = keyof Sections;
export const SCHEMA_VERSION = 1;

export interface StoredSection<K extends Section> {
  _id: K;
  schemaVersion: number;
  revision: number;
  value: Sections[K];
  updatedAt: Date;
  updatedBy: import('mongoose').Types.ObjectId;
}

const count = (value: unknown, min = 1): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min)
    throw new BadRequestException();
  return value;
};

export const expectedRevision = (value: unknown) => {
  const revision = count(value, 0);
  if (!Number.isSafeInteger(revision + 1)) throw new BadRequestException();
  return revision;
};

function fields(input: unknown, names: string[]): Record<string, unknown> {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.getPrototypeOf(input) !== Object.prototype ||
    Object.keys(input).length !== names.length ||
    names.some((name) => !Object.prototype.hasOwnProperty.call(input, name))
  )
    throw new BadRequestException();
  return input as Record<string, unknown>;
}

// Reconstruct the public value explicitly, including on reads from MongoDB.
export const sections: { [K in Section]: (input: unknown) => Sections[K] } = {
  sessionPolicy(input) {
    const value = fields(input, ['ttlSeconds']);
    return { ttlSeconds: count(value.ttlSeconds) };
  },
  accountSecurity(input) {
    const value = fields(input, [
      'temporaryBlockingEnabled',
      'invalidAttempts',
      'blockDurationSeconds',
      'ipFailureLimit',
    ]);
    if (typeof value.temporaryBlockingEnabled !== 'boolean')
      throw new BadRequestException();
    return {
      temporaryBlockingEnabled: value.temporaryBlockingEnabled,
      invalidAttempts: count(value.invalidAttempts),
      blockDurationSeconds: count(value.blockDurationSeconds),
      ipFailureLimit: count(value.ipFailureLimit, 0),
    };
  },
};
