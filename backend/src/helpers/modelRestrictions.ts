import { BadRequestException, ConflictException } from '@nestjs/common';

/**
 * Names of roles that restrict viewing of a model:
 * configurationModel.<base>.<model>.view. Names of models can contain dots.
 */
export const MODEL_VIEW_ROLE = /^configurationModel\.([^.]+)\.(.+)\.view$/;

/**
 * Names of roles that restrict viewing or modifying a model.
 */
export const MODEL_ROLE = /^configurationModel\.([^.]+)\.(.+)\.(view|modify)$/;

/**
 * The version a change of a configuration or of constant variables is based
 * on: the latest version when it was read, 0 when there was none.
 */
export const basedOnVersionOf = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new BadRequestException(
      'basedOnVersion is required: the latest version the change is based on, 0 when there is none',
    );
  }

  return value;
};

/**
 * Refuses a change based on a version that is not the latest any more.
 */
export const checkBasedOnVersion = (basedOn: number, current: number) => {
  if (basedOn !== current) {
    throw new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      message: `Version #${current} was saved after version #${basedOn}, which this change is based on. Nothing was saved.`,
      currentVersion: current,
    });
  }
};

/**
 * Finds models that a user is not allowed to see.
 *
 * @param {Array<{ name: string }>} modelRoles - All existing roles which match MODEL_VIEW_ROLE.
 * @param {string[]} userRoles - Roles of the user.
 */
export const getHiddenModels = (
  modelRoles: Array<{ name: string }>,
  userRoles: string[],
) =>
  userRoles.includes('admin')
    ? []
    : modelRoles
        .filter((role) => !userRoles.includes(role.name))
        .map((role) => {
          const [, base, name] = MODEL_VIEW_ROLE.exec(role.name);
          return { base, name };
        });

/**
 * Why a user may not view, or modify, the configuration of these base values,
 * or undefined when they may. A model is restricted only where its role
 * exists.
 *
 * @param {string[]} modelRoles - Names of all existing roles which match MODEL_ROLE.
 */
export const modelAccessError = (
  modelRoles: string[],
  userRoles: string[],
  bases: Record<string, unknown>,
  modify: boolean,
): string | undefined => {
  if (userRoles.includes('admin')) {
    return undefined;
  }

  for (const [base, value] of Object.entries(bases ?? {})) {
    if (!value) {
      continue;
    }

    const role = `configurationModel.${base}.${value}`;
    if (
      modelRoles.includes(`${role}.view`) &&
      !userRoles.includes(`${role}.view`)
    ) {
      return `Not allowed to view configurations of ${base} ${value}`;
    }
    if (
      modify &&
      modelRoles.includes(`${role}.modify`) &&
      !userRoles.includes(`${role}.modify`)
    ) {
      return `Not allowed to modify configurations of ${base} ${value}`;
    }
  }

  return undefined;
};
