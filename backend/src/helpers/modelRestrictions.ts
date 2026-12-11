/**
 * Names of roles that restrict viewing of a model:
 * configurationModel.<base>.<model>.view. Names of models can contain dots.
 */
export const MODEL_VIEW_ROLE = /^configurationModel\.([^.]+)\.(.+)\.view$/;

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
