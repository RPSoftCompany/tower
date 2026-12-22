import { parseVariableName } from './parseVariableName';

export type VariableIdentity = string | number;
export type VariableGroupId = symbol;

/** IDs must be unique within the input, even when two rows have the same name. */
export interface VariableReference<Id extends VariableIdentity> {
	readonly id: Id;
	readonly name: string;
}

interface HierarchyPosition<Id extends VariableIdentity> {
	readonly label: string;
	readonly parent: VariableGroup<Id> | undefined;
	/** Root nodes have depth zero. */
	readonly depth: number;
}

export interface VariableGroup<
	Id extends VariableIdentity,
> extends HierarchyPosition<Id> {
	readonly kind: 'group';
	readonly id: VariableGroupId;
	readonly children: readonly VariableHierarchyNode<Id>[];
}

export interface VariableLeaf<Id extends VariableIdentity>
	extends HierarchyPosition<Id>, VariableReference<Id> {
	readonly kind: 'variable';
}

export type VariableHierarchyNode<Id extends VariableIdentity> =
	VariableGroup<Id> | VariableLeaf<Id>;

export interface VariableHierarchy<Id extends VariableIdentity> {
	readonly separator: string | undefined;
	readonly roots: readonly VariableHierarchyNode<Id>[];
	/** Finds an immediate group by its exact label. Omit the parent ID for root groups. */
	findGroup(
		parentId: VariableGroupId | undefined,
		label: string,
	): VariableGroup<Id> | undefined;
}

interface BuildingGroup<Id extends VariableIdentity> extends VariableGroup<Id> {
	readonly children: VariableHierarchyNode<Id>[];
}

/**
 * Builds the hierarchy in input order. A group takes its position when its
 * first member is encountered. Only row IDs and names are retained.
 *
 * Pass the previous hierarchy from the same open configuration to preserve
 * group IDs by exact path when the separator stays the same. IDs are local
 * symbols. An absent group, a change of separator or a fresh build starts
 * new identities for the affected groups.
 *
 * Work is proportional to parsing the names and looking up their labels.
 * Storage is linear in the nodes and their label text, with one group lookup
 * entry per group and temporary parsing storage for one name at a time.
 */
export function buildVariableHierarchy<Id extends VariableIdentity>(
	variables: readonly VariableReference<Id>[],
	separator?: string,
	previous?: VariableHierarchy<Id>,
): VariableHierarchy<Id> {
	if (separator === '') {
		throw new RangeError('Variable name separator must not be empty');
	}

	const roots: VariableHierarchyNode<Id>[] = [];
	const groups = new Map<
		VariableGroupId | undefined,
		Map<string, BuildingGroup<Id>>
	>();
	const identities = new Set<Id>();
	const prior = previous?.separator === separator ? previous : undefined;

	for (const { id, name } of variables) {
		if (identities.has(id)) {
			throw new TypeError('Duplicate variable identity in hierarchy');
		}
		identities.add(id);

		const labels = parseVariableName(name, separator);
		let parent: BuildingGroup<Id> | undefined;
		let depth = 0;
		for (const label of labels) {
			const siblings = parent?.children ?? roots;
			if (depth === labels.length - 1) {
				siblings.push({ kind: 'variable', id, name, label, parent, depth });
				break;
			}

			const parentId = parent?.id;
			let byLabel = groups.get(parentId);
			if (!byLabel) {
				byLabel = new Map();
				groups.set(parentId, byLabel);
			}
			let group = byLabel.get(label);
			if (!group) {
				group = {
					kind: 'group',
					id: prior?.findGroup(parentId, label)?.id ?? Symbol(),
					label,
					parent,
					depth,
					children: [],
				};
				byLabel.set(label, group);
				siblings.push(group);
			}
			parent = group;
			depth++;
		}
	}

	return {
		separator,
		roots,
		findGroup: (parentId, label) => groups.get(parentId)?.get(label),
	};
}

/** Reconstructs one exact prefix in time proportional to its depth and length. */
export function getGroupPath<Id extends VariableIdentity>(
	group: VariableGroup<Id>,
): string {
	const labels: string[] = [];
	for (
		let node: VariableGroup<Id> | undefined = group;
		node;
		node = node.parent
	) {
		labels.push(node.label);
	}
	return labels.reverse().join('');
}

/** Adds one row per visited node and uses a traversal stack bounded by depth. */
function flatten<Id extends VariableIdentity>(
	roots: readonly VariableHierarchyNode<Id>[],
	expandedGroups?: ReadonlySet<VariableGroupId>,
): VariableHierarchyNode<Id>[] {
	const rows: VariableHierarchyNode<Id>[] = [];
	const stack = [roots.values()];

	while (stack.length > 0) {
		const next = stack.at(-1)?.next();
		if (!next || next.done) {
			stack.pop();
			continue;
		}

		const node = next.value;
		rows.push(node);
		if (
			node.kind === 'group' &&
			(expandedGroups === undefined || expandedGroups.has(node.id))
		) {
			stack.push(node.children.values());
		}
	}
	return rows;
}

/** Returns visible rows in pre-order, visiting only expanded branches. */
export function getVisibleRows<Id extends VariableIdentity>(
	hierarchy: VariableHierarchy<Id>,
	expandedGroups: ReadonlySet<VariableGroupId>,
): VariableHierarchyNode<Id>[] {
	return flatten(hierarchy.roots, expandedGroups);
}

/** Returns all descendants in pre-order, excluding the starting group. */
export function getGroupDescendants<Id extends VariableIdentity>(
	group: VariableGroup<Id>,
): VariableHierarchyNode<Id>[] {
	return flatten(group.children);
}
