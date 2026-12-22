import { parseVariableName } from './parseVariableName';
import { getGroupPath } from './variableHierarchy';
import type { VariableGroup, VariableHierarchy } from './variableHierarchy';

/** The name of a variable, entered level by level. */
export interface GuidedName {
	/** The existing group it goes in; none at the root */
	readonly parent: VariableGroup<string> | undefined;
	/** New groups below the parent, without separators */
	readonly groups: readonly string[];
	/** The last part, without a separator */
	readonly label: string;
}

/** The parts below the parent, in order. */
const partsOf = ({ groups, label }: GuidedName) => [...groups, label];

/**
 * The full name, exactly as it will be saved. Without a separator there are
 * no levels, and the name is its last part.
 */
export function joinGuidedName(
	guided: GuidedName,
	separator: string | undefined,
): string {
	if (separator === undefined) {
		return guided.label;
	}
	const parts = partsOf(guided);
	if (guided.parent) {
		parts.unshift(getGroupPath(guided.parent));
	}
	return parts.join(separator);
}

/**
 * The first part that would not become the one level it was entered as, such
 * as one with the separator in it: its position below the parent, and the
 * levels the name has instead.
 */
export function findSplitPart(
	guided: GuidedName,
	separator: string | undefined,
): { index: number; levels: string[] } | undefined {
	if (separator === undefined) {
		return undefined;
	}
	const intended: string[] = [];
	for (let group = guided.parent; group; group = group.parent) {
		intended.unshift(group.label);
	}
	const above = intended.length;
	for (const part of partsOf(guided)) {
		intended.push(intended.length === 0 ? part : separator + part);
	}

	const levels = parseVariableName(
		joinGuidedName(guided, separator),
		separator,
	);
	const index = intended.findIndex((label, i) => label !== levels[i]);
	return index === -1
		? undefined
		: { index: Math.max(0, index - above), levels };
}

/**
 * A full name level by level, in the deepest existing group it fits in.
 * Undefined when a new group in it would have no name: that cannot be told
 * from a field left empty. Joining the result gives back the same name.
 */
export function toGuidedName(
	name: string,
	hierarchy: VariableHierarchy<string>,
): GuidedName | undefined {
	const { separator } = hierarchy;
	const parts = parseVariableName(name, separator);
	// Labels below the first begin with the separator they were split at
	const text = (index: number) =>
		(parts[index] ?? '').slice(index === 0 ? 0 : separator?.length);

	const last = parts.length - 1;
	let parent: VariableGroup<string> | undefined;
	let depth = 0;
	for (; depth < last; depth++) {
		const group = hierarchy.findGroup(parent?.id, parts[depth] ?? '');
		if (!group) {
			break;
		}
		parent = group;
	}

	const groups: string[] = [];
	for (; depth < last; depth++) {
		groups.push(text(depth));
	}
	return groups.includes('')
		? undefined
		: { parent, groups, label: text(last) };
}
