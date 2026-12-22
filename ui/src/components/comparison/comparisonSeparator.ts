/**
 * The separator saved for every configuration compared: only when each has
 * one and it is the same, exactly as typed.
 */
export const sharedSeparator = (
	saved: readonly (string | undefined)[],
): string | undefined =>
	saved.every((el) => el === saved[0]) ? saved[0] : undefined;
