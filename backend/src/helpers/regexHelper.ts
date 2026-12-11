import { BadRequestException } from '@nestjs/common';
import * as vm from 'vm';

const MAX_LENGTH = 1000;
const TIMEOUT_MS = 100;

/**
 * Escapes characters that have a special meaning in regular expressions.
 */
export const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/**
 * Creates a regular expression from a text provided by a user. Use it only in
 * queries, MongoDB stops expressions which are too complex, Node does not.
 */
export const userRegExp = (text: unknown, flags?: string) => {
  if (typeof text !== 'string' || text.length > MAX_LENGTH) {
    throw new BadRequestException('Invalid regular expression');
  }

  try {
    return new RegExp(text, flags);
  } catch (e) {
    throw new BadRequestException(`Invalid regular expression: ${e.message}`);
  }
};

const script = new vm.Script('new RegExp(pattern).test(value)');
// Only one, because creating it is slow
const context = vm.createContext({});

/**
 * Tests a regular expression provided by a user, without blocking the server
 * when it is too complex.
 */
export const testUserRegExp = (pattern: unknown, value: unknown): boolean => {
  userRegExp(pattern);

  try {
    Object.assign(context, { pattern, value: `${value}` });
    return script.runInContext(context, { timeout: TIMEOUT_MS });
  } catch (e) {
    throw new BadRequestException(
      `Regular expression ${pattern} is too complex`,
    );
  }
};
