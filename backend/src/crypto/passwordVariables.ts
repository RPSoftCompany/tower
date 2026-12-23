import { BadRequestException, ConflictException } from '@nestjs/common';
import { FORMAT } from './envelope';
import { UNREADABLE } from './secrets';

/**
 * Passwords of configurations and constant variables are never sent in
 * responses: a read says that a value is set, and the value is revealed one
 * at a time (docs/cryptography-4.0.md, Phase D). A save gives each password
 * a new value, or the source of a stored one to copy.
 */

export interface PasswordSource {
  id: string;
  name: string;
}

// Fields of a password variable that a response may carry
const PASSWORD_FIELDS = [
  'name',
  'type',
  'forced',
  'addIfAbsent',
  'valueKey',
  // Where an inherited constant comes from
  'sourceBase',
  'sourceModel',
  'sourceId',
];

const isPassword = (variable: any) =>
  variable !== null &&
  typeof variable === 'object' &&
  !Array.isArray(variable) &&
  variable.type === 'password';

// A variable, wherever it is in a response: lists of a record, inherited
// constants, results of a search
const isPasswordVariable = (value: any) =>
  isPassword(value) && typeof value.name === 'string';

/**
 * A password variable as responses show it: whether a value is set, whether
 * it cannot be decrypted, never the value or a password comparison tag.
 */
const shownPassword = (variable: any) => {
  const shown: any = Object.fromEntries(
    PASSWORD_FIELDS.filter((key) => variable[key] !== undefined).map((key) => [
      key,
      variable[key],
    ]),
  );
  shown.valueConfigured = true;
  if (variable.valueState === UNREADABLE) {
    shown.valueState = UNREADABLE;
  }
  return shown;
};

// An encrypted value of a variable read without its type (`fields` of a
// filter), which therefore was neither decrypted nor recognized as a password
const isStored = (variable: any, value: unknown) =>
  variable.type === undefined &&
  typeof value === 'string' &&
  value.startsWith(`${FORMAT}.`);

// JSON.stringify invokes toJSON before the replacer. This keeps the existing
// Mongoose/Date/ObjectId serialization semantics while removing the second
// full-response walk and object tree created by redact(JSON.parse(...)).
function sanitizeJson(this: any, key: string, value: any): any {
  if (isPasswordVariable(value)) {
    return shownPassword(value);
  }
  if (key === 'value' && isStored(this, value)) {
    return undefined;
  }
  return value;
}

/**
 * A response body without values of passwords: every password variable (an
 * object with a name and the type password), at any depth, shows only that
 * it is set (or unreadable). Mongoose
 * documents, dates and ids become what JSON would make of them.
 */
export const withoutPasswordValues = (body: unknown) =>
  body === undefined ? body : JSON.parse(JSON.stringify(body, sanitizeJson));

/**
 * Serialize one response record through the same password-sanitizing JSON
 * boundary without first parsing the complete serialized record back into an
 * object. Large streamed collections use this so their transient memory is
 * bounded by a single cursor batch rather than by a second response tree.
 */
export const stringifyWithoutPasswordValues = (body: unknown) =>
  body === undefined ? undefined : JSON.stringify(body, sanitizeJson);

const sourceOf = (variable: any): PasswordSource | null => {
  const source = variable.source;
  if (source === undefined || source === null) {
    return null;
  }

  if (
    typeof source !== 'object' ||
    typeof source.id !== 'string' ||
    typeof source.name !== 'string' ||
    !source.id ||
    !source.name
  ) {
    throw new BadRequestException(
      `The source of password ${JSON.stringify(`${variable.name}`)} is not valid`,
    );
  }

  return { id: source.id, name: source.name };
};

/**
 * The variables of a save, each password with its value: a new one, or the
 * stored value of its source, read with `read` (which applies the access of
 * the user, and answers null for a record they cannot see). Fields that only
 * responses carry are left out.
 *
 * @throws {BadRequestException} A password with both or neither, a source
 * that cannot be read or has no such password, or a stored value that cannot
 * be decrypted.
 */
export const resolvePasswordSources = async <T>(
  variables: T,
  read: (id: string, name: string) => Promise<any>,
): Promise<T> => {
  if (!Array.isArray(variables)) {
    return variables;
  }

  const records = new Map<string, Promise<any>>();
  const result = [];

  for (const variable of variables) {
    if (variable === null || typeof variable !== 'object') {
      result.push(variable);
      continue;
    }

    // Fields that only responses carry are not saved
    const rest = { ...variable };
    delete rest.source;
    delete rest.valueConfigured;
    delete rest.valueState;
    delete rest.valueTag;
    if (!isPassword(variable)) {
      result.push(rest);
      continue;
    }

    const name = JSON.stringify(`${variable.name}`);
    const from = sourceOf(variable);

    if (from && rest.value !== undefined) {
      throw new BadRequestException(
        `Password ${name} has both a value and a source`,
      );
    }

    if (!from) {
      if (typeof rest.value !== 'string') {
        throw new BadRequestException(
          `Password ${name} needs a value or the source of a saved one`,
        );
      }
      result.push(rest);
      continue;
    }

    if (!records.has(from.id)) {
      records.set(
        from.id,
        read(from.id, from.name).catch(() => null),
      );
    }
    const record = await records.get(from.id);
    const stored = record?.variables?.find(
      (el: any) => isPassword(el) && el.name === from.name,
    );

    if (!stored) {
      throw new BadRequestException(
        `The saved value of password ${name} cannot be found`,
      );
    }

    if (stored.valueState === UNREADABLE || typeof stored.value !== 'string') {
      throw new BadRequestException(
        `The saved value of password ${name} cannot be decrypted: enter a new value`,
      );
    }

    result.push({ ...rest, value: stored.value });
  }

  return result as T;
};

/**
 * The value of one password of a record the user can see (null if they
 * cannot, or it does not exist).
 *
 * @throws {BadRequestException} The record has no password of that name.
 * @throws {ConflictException} Its value cannot be decrypted.
 */
export const revealedPassword = (record: any, name: unknown) => {
  if (!record) {
    return null;
  }

  const stored = record.variables?.find(
    (el: any) => isPassword(el) && el.name === name,
  );

  if (!stored) {
    throw new BadRequestException('There is no password of that name');
  }

  if (stored.valueState === UNREADABLE || typeof stored.value !== 'string') {
    throw new ConflictException('The password cannot be decrypted');
  }

  return { value: stored.value };
};
