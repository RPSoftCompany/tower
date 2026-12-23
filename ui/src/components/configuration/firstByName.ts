/**
 * Variables by name, the first when there are several of one name. Looking
 * each up in a list instead takes seconds with thousands of variables.
 */
export function firstByName<Variable extends { name: string }>(
	variables: readonly Variable[],
) {
	const byName = new Map<string, Variable>();
	for (const variable of variables) {
		if (!byName.has(variable.name)) {
			byName.set(variable.name, variable);
		}
	}
	return byName;
}
