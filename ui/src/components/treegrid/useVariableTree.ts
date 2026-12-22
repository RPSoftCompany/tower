import { computed, shallowRef, watch } from 'vue';
import {
	buildVariableHierarchy,
	getVisibleRows,
} from 'components/configuration/variableHierarchy';
import type {
	VariableGroup,
	VariableGroupId,
	VariableHierarchy,
	VariableHierarchyNode,
	VariableReference,
} from 'components/configuration/variableHierarchy';

type Hierarchy = VariableHierarchy<string>;
type Node = VariableHierarchyNode<string>;

export interface VariableTreeOptions {
	/** Every variable the user can see here, in display order */
	variables(): readonly VariableReference<string>[];
	/** Those matching the filter, in the same order */
	matching(): readonly VariableReference<string>[];
	/** What the variables are filtered with; empty when they are not */
	filter(): string;
	separator(): string | undefined;
	/** What is shown: groups of one configuration are unknown to another */
	scope(): string;
	/** The variables are being loaded again: the groups are kept meanwhile */
	loading(): boolean;
}

/** Groups in the order they are shown, whether expanded or not. */
export function groupsOf(roots: readonly Node[]): VariableGroup<string>[] {
	const groups: VariableGroup<string>[] = [];
	const pending = [...roots].reverse();
	for (let node = pending.pop(); node; node = pending.pop()) {
		if (node.kind === 'group') {
			groups.push(node);
			for (let i = node.children.length - 1; i >= 0; i--) {
				pending.push(node.children[i] as Node);
			}
		}
	}
	return groups;
}

/**
 * The visible rows of the variables grouped by their names, and which groups
 * are expanded. It holds names only, never the variables: what is edited
 * stays with its owner.
 *
 * Groups start collapsed. While the variables are filtered every group with a
 * match is expanded, and collapsing one lasts until the filter changes; what
 * the user expanded before comes back with the filter cleared.
 */
export function useVariableTree(options: VariableTreeOptions) {
	let builtScope: string | undefined;

	const hierarchy = computed<Hierarchy>((previous) => {
		const scope = options.scope();
		const same = builtScope === scope ? previous : undefined;
		if (same && options.loading()) {
			return same;
		}
		builtScope = scope;
		// Groups keep their identity while their path and the separator stay
		return buildVariableHierarchy(
			options.variables(),
			options.separator(),
			same,
		);
	});

	const filtering = computed(() => options.filter() !== '');
	const shown = computed(() =>
		filtering.value
			? buildVariableHierarchy(
					options.matching(),
					options.separator(),
					hierarchy.value,
				)
			: hierarchy.value,
	);

	// Identities of groups that are gone match nothing
	const expandedByUser = shallowRef<ReadonlySet<VariableGroupId>>(new Set());
	const collapsedInFilter = shallowRef<ReadonlySet<VariableGroupId>>(new Set());
	watch(options.filter, () => (collapsedInFilter.value = new Set()), {
		flush: 'sync',
	});

	const groups = computed(() => groupsOf(shown.value.roots));
	const expanded = computed<ReadonlySet<VariableGroupId>>(() =>
		filtering.value
			? new Set(
					groups.value
						.map(({ id }) => id)
						.filter((id) => !collapsedInFilter.value.has(id)),
				)
			: expandedByUser.value,
	);

	const nodes = computed(() => getVisibleRows(shown.value, expanded.value));

	/** Variables in each group shown, at any depth */
	const counts = computed(() => {
		const result = new Map<VariableGroupId, number>();
		for (const group of groups.value) {
			const own = group.children.filter((el) => el.kind === 'variable').length;
			for (
				let above: VariableGroup<string> | undefined = group;
				own > 0 && above;
				above = above.parent
			) {
				result.set(above.id, (result.get(above.id) ?? 0) + own);
			}
		}
		return result;
	});

	function setExpanded(ids: Iterable<VariableGroupId>, open: boolean) {
		const target = filtering.value ? collapsedInFilter : expandedByUser;
		const next = new Set(target.value);
		for (const id of ids) {
			if (open !== filtering.value) {
				next.add(id);
			} else {
				next.delete(id);
			}
		}
		target.value = next;
	}

	/** Expands the groups a variable is in. False when it is not shown. */
	function expandTo(id: string): boolean {
		const isIt = (el: Node) => el.kind === 'variable' && el.id === id;
		const owner = groups.value.find((group) => group.children.some(isIt));
		if (!owner && !shown.value.roots.some(isIt)) {
			return false;
		}
		const above: VariableGroupId[] = [];
		for (
			let group: VariableGroup<string> | undefined = owner;
			group;
			group = group.parent
		) {
			above.push(group.id);
		}
		setExpanded(above, true);
		return true;
	}

	/** The groups a row is in, from the nearest. */
	function groupsAbove(row: string | VariableGroup<string> | undefined) {
		const ids: VariableGroupId[] = [];
		let group =
			typeof row === 'string'
				? nodes.value.find((el) => el.id === row)?.parent
				: row;
		for (; group; group = group.parent) {
			ids.push(group.id);
		}
		return ids;
	}

	return {
		/** Of every variable, whatever the filter */
		hierarchy,
		nodes,
		expanded,
		counts,
		hasGroups: computed(() => groups.value.length > 0),
		setExpanded,
		expandTo,
		groupsAbove,
		expandAll: () =>
			setExpanded(
				groups.value.map(({ id }) => id),
				true,
			),
		collapseAll: () =>
			setExpanded(
				groups.value.map(({ id }) => id),
				false,
			),
	};
}
