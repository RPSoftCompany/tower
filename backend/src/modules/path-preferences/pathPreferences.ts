import { BadRequestException } from '@nestjs/common';
import {
  applicableBases,
  EMPTY,
  PathBase,
  PathKind,
  PathModel,
} from '../configurations/configurationPaths';

/**
 * Pinned and recent paths of a user: the values of the bases, in order, and
 * nothing else (no variables, no versions). Their validity is checked again
 * every time they are read.
 */

export const MAX_PINNED = 50;
export const MAX_RECENT = 20;
const MAX_TEXT = 500;

export interface PathSegment {
  base: string;
  value: string;
}

export interface PreferenceModel extends PathModel {
  options?: { templateEnabled?: boolean; hasRestrictions?: boolean | string };
  restrictions?: Array<Record<string, unknown>>;
}

/**
 * A path sent by a client, with only its base and value, or a 400.
 */
export const parsePath = (input: unknown): PathSegment[] => {
  const invalid = () =>
    new BadRequestException('path must be a list of { base, value }');
  if (!Array.isArray(input) || input.length === 0 || input.length > 100) {
    throw invalid();
  }
  return input.map((el) => {
    if (
      typeof el?.base !== 'string' ||
      typeof el?.value !== 'string' ||
      !el.base ||
      !el.value ||
      el.base.length > MAX_TEXT ||
      el.value.length > MAX_TEXT
    ) {
      throw invalid();
    }
    return { base: el.base, value: el.value };
  });
};

export const samePath = (a: PathSegment[], b: PathSegment[]) =>
  a.length === b.length &&
  a.every((el, i) => el.base === b[i].base && el.value === b[i].value);

const allowed = (model: PreferenceModel, earlier: PathSegment[]): boolean => {
  const restricted =
    model.options?.hasRestrictions === true ||
    model.options?.hasRestrictions === 'true';
  if (!restricted) {
    return true;
  }
  return (model.restrictions ?? []).some((restriction) =>
    Object.keys(restriction)
      .filter((key) => key !== '__id' && key !== '_id')
      .every((key) =>
        earlier.some((el) => el.base === key && el.value === restriction[key]),
      ),
  );
};

/**
 * What a path is now:
 * - invalid: it can never be opened again (a base or model was deleted, the
 *   bases changed, or it has nothing to show), and cleanup may remove it;
 * - hidden: the user may not see one of its values, which may change back;
 * - restricted: a restriction no longer allows one of its values;
 * - otherwise a configuration, or the constant variables of a level.
 */
export const statusOf = (
  path: PathSegment[],
  bases: PathBase[],
  models: PreferenceModel[],
  hidden: Array<{ base: string; name: string }>,
): PathKind | 'invalid' | 'hidden' | 'restricted' => {
  const applicable = applicableBases(bases, models, path[0]?.value);
  if (
    path.length > applicable.length ||
    path.some((el, i) => el.base !== applicable[i].name)
  ) {
    return 'invalid';
  }
  const found = path.map((el) =>
    el.value === EMPTY
      ? null
      : models.find(
          (model) => model.base === el.base && model.name === el.value,
        ),
  );
  if (found.some((el, i) => el === undefined && path[i].value !== EMPTY)) {
    return 'invalid';
  }
  const kind: PathKind =
    path.length === applicable.length ? 'configuration' : 'constants';
  if (
    path.every((el) => el.value === EMPTY) ||
    (kind === 'constants' && path[path.length - 1].value === EMPTY)
  ) {
    return 'invalid';
  }
  if (
    path.some((el) =>
      hidden.some((role) => role.base === el.base && role.name === el.value),
    )
  ) {
    return 'hidden';
  }
  if (found.some((el, i) => el && !allowed(el, path.slice(0, i)))) {
    return 'restricted';
  }
  return kind;
};
