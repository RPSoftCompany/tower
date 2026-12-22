import { computed, nextTick, shallowRef } from 'vue';
import { pathValuesKey } from 'components/navigator/configurationPath';
import { useVariableGrouping } from 'components/configuration/useVariableGrouping';
import type {
	VariableGroup,
	VariableGroupId,
} from 'components/configuration/variableHierarchy';
import type {
	GroupingTarget,
	GroupingView,
} from 'components/configuration/groupingPreferences';
import { useVariableTree } from './useVariableTree';

/** What variableTreegrid.vue exposes. */
interface Treegrid {
	reveal(key: string): Promise<boolean>;
	select(key: string): Promise<boolean>;
	edit(key: string): Promise<boolean>;
	keepFocus(key: string): Promise<void>;
	resume(keys: ReadonlyArray<string | VariableGroupId>): void;
	settle(): Promise<void>;
}

interface NamedRow {
	readonly id: string;
	readonly name: string;
}

/**
 * The Table and the Tree of the variables of a page, Configuration or
 * Constants. The rows stay with the page, which edits, checks and saves them:
 * the tree knows them by an identity and a name, and nothing else of them.
 *
 * The page gives `treegrid` as the ref of its `variable-treegrid`.
 */
export function useVariableViews<Row extends { name: string }>(options: {
	target(): GroupingTarget;
	/** Every variable the user can see here, in display order */
	rows(): readonly Row[];
	/** Those matching the filter, in the same order */
	matching(): readonly Row[];
	/** What they are filtered with; empty when they are not */
	filter(): string;
	loading(): boolean;
}) {
	const treegrid = shallowRef<Treegrid | null>(null);

	// By an identity that is unique also if a name is there twice
	const rowsById = computed(() => {
		const byId = new Map<string, Row>();
		const idOf = new Map<Row, string>();
		for (const row of options.rows()) {
			let id = row.name;
			for (let copy = 2; byId.has(id); copy++) {
				id = `${row.name}\u0000${copy}`;
			}
			byId.set(id, row);
			idOf.set(row, id);
		}
		return { byId, idOf };
	});

	// The same list while the names stay: editing a value regroups nothing
	const namesOf = (
		rows: readonly Row[],
		previous: readonly NamedRow[] | undefined,
	): readonly NamedRow[] => {
		const next = rows.map((row) => ({
			id: rowsById.value.idOf.get(row) ?? row.name,
			name: row.name,
		}));
		return previous?.length === next.length &&
			next.every((el, i) => el.id === previous[i]?.id)
			? previous
			: next;
	};
	const allNames = computed<readonly NamedRow[]>((previous) =>
		namesOf(options.rows(), previous),
	);
	const matchingNames = computed<readonly NamedRow[]>((previous) =>
		namesOf(options.matching(), previous),
	);
	const plainNames = computed(() => allNames.value.map((el) => el.name));

	const grouping = useVariableGrouping({
		target: options.target,
		names: () => plainNames.value,
		loading: options.loading,
	});

	const tree = useVariableTree({
		variables: () => allNames.value,
		matching: () => matchingNames.value,
		filter: options.filter,
		separator: () => grouping.separator.value,
		scope: () => pathValuesKey(options.target().path),
		loading: options.loading,
	});

	/** None for a moment, when the variable is gone and its row not yet. */
	const treeRow = (id: string): Row[] => {
		const row = rowsById.value.byId.get(id);
		return row ? [row] : [];
	};

	/** The identity of a row, also of one that shares its name. */
	const idOf = (row: Row) => rowsById.value.idOf.get(row) ?? row.name;

	/** The groups a row of the tree is in, from the nearest. */
	const groupsAbove = (row: string | VariableGroup<string> | undefined) => {
		const ids: VariableGroupId[] = [];
		let group =
			typeof row === 'string'
				? tree.nodes.value.find((el) => el.id === row)?.parent
				: row;
		for (; group; group = group.parent) {
			ids.push(group.id);
		}
		return ids;
	};

	/** Shows a table or a tree, of the same edited variables. */
	const setView = async (view: GroupingView) => {
		// What is being typed in a field is finished first, not cut
		await treegrid.value?.settle();
		await grouping.setView(view);
	};

	const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

	/**
	 * Shows a variable in the tree, in its expanded groups. It is there once the
	 * variables are loaded and drawn. With `select` its row gets the focus, with
	 * `edit` its value.
	 */
	const showInTree = async (
		name: string,
		how: 'reveal' | 'select' | 'edit' = 'reveal',
	) => {
		const idOf = () => allNames.value.find((el) => el.name === name)?.id;
		for (
			let frames = 0;
			frames < 60 &&
			(options.loading() || !treegrid.value || idOf() === undefined);
			frames++
		) {
			await frame();
		}
		const id = idOf();
		if (id === undefined || !tree.expandTo(id)) {
			return false;
		}
		await nextTick();
		return (await treegrid.value?.[how](id)) ?? false;
	};

	/** Brings a variable into view, in the view shown. False when it is not there. */
	const locate = async (name: string) => {
		await grouping.whenReady;
		await nextTick();
		if (grouping.view.value === 'tree') {
			return showInTree(name);
		}

		// The rows are drawn once the table is in view, a few frames after the
		// variables load
		let row: Element | null = null;
		for (let frames = 0; frames < 60 && !row; frames++) {
			row = document.querySelector(`[data-variable="${CSS.escape(name)}"]`);
			if (!row) {
				await frame();
			}
		}
		row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
		return !!row;
	};

	return {
		grouping,
		tree,
		treegrid,
		treeRow,
		idOf,
		rowOf: (id: string) => rowsById.value.byId.get(id),
		groupsAbove,
		showInTree,
		locate,
		/** What a new variable is named with */
		naming: {
			view: grouping.view,
			separator: grouping.separator,
			customSeparator: grouping.customSeparator,
			needSeparator: grouping.needSeparator,
			variables: allNames,
			hierarchy: tree.hierarchy,
		},
		/** What the toolbar of the page shows and changes */
		controls: {
			groupingView: grouping.view,
			setGroupingView: setView,
			customSeparator: grouping.customSeparator,
			detectedSeparator: grouping.detectedSeparator,
			saveSeparator: grouping.saveSeparator,
			resetSeparator: grouping.resetSeparator,
		},
	};
}

export type VariableNaming = ReturnType<typeof useVariableViews>['naming'];
