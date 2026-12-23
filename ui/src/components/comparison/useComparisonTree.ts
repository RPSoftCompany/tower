import { computed, ref, shallowRef, watch } from 'vue';
import type { ArchiveConfig } from 'components/basic/basics';
import { detectVariableSeparator } from 'components/configuration/detectVariableSeparator';
import type {
	GroupingPage,
	GroupingTarget,
	GroupingView,
} from 'components/configuration/groupingPreferences';
import { preferencesOf } from 'components/configuration/useVariableGrouping';
import { pathValuesKey } from 'components/navigator/configurationPath';
import { useVariableTree } from 'components/treegrid/useVariableTree';
import type { Treegrid } from 'components/treegrid/useVariableViews';
import { userStore } from 'stores/user';
import { sharedSeparator } from './comparisonSeparator';

/**
 * The Table and the Tree of the configurations compared, and what separates
 * the groups in their names. There is one tree, of the names of all of them:
 * a name is one row, whatever holds it. It knows the names only.
 *
 * The separator is, in this order:
 * - the one chosen for this comparison. It is kept in memory only, and
 *   forgotten when a configuration is added or removed; another order, version
 *   or time keeps it;
 * - the one saved for every configuration, when it is the same for all;
 * - the one found in all of the names.
 *
 * One configuration is not a comparison: a separator chosen for it is saved
 * for it, as on its own page, where it is used too.
 */
export function useComparisonTree(options: {
	page: GroupingPage;
	configs(): readonly ArchiveConfig[];
	/** Every name in the configurations, once each, in display order */
	names(): readonly string[];
	/** Those matching the filter, in the same order */
	matching(): readonly string[];
	filter(): string;
}) {
	const preferences = preferencesOf(userStore());
	const treegrid = shallowRef<Treegrid | null>(null);

	// The same list while the names stay: another version regroups nothing
	const listOf = (
		names: readonly string[],
		previous: readonly { id: string; name: string }[] | undefined,
	) =>
		previous?.length === names.length &&
		names.every((name, i) => name === previous[i]?.name)
			? previous
			: names.map((name) => ({ id: name, name }));
	const variables = computed<readonly { id: string; name: string }[]>(
		(previous) => listOf(options.names(), previous),
	);
	const matching = computed<readonly { id: string; name: string }[]>(
		(previous) => listOf(options.matching(), previous),
	);

	//====================================================
	// View
	//====================================================
	const view = ref<GroupingView>('table');
	// Read before anything is shown, so that it is not shown twice
	const ready = ref(false);
	let viewChosen = false;
	void (async () => {
		const saved = await preferences?.readPreferredView(options.page);
		if (saved && !viewChosen) {
			view.value = saved;
		}
		ready.value = true;
	})();

	//====================================================
	// Separator
	//====================================================
	const targets = computed<GroupingTarget[]>(() =>
		options
			.configs()
			.map((el) => ({ kind: 'configuration', path: el.values ?? [] })),
	);
	const single = computed(() => targets.value.length === 1);
	// Which configurations, whatever their order
	const compared = computed(() =>
		JSON.stringify(targets.value.map((el) => pathValuesKey(el.path)).sort()),
	);

	const override = ref<string>();
	const saved = ref<string>();
	const detected = computed(() =>
		detectVariableSeparator(variables.value.map((el) => el.name)),
	);
	const separator = computed(
		() => override.value ?? saved.value ?? detected.value,
	);

	let reading = 0;
	watch(
		compared,
		async () => {
			const read = ++reading;
			override.value = undefined;
			const separators = await Promise.all(
				targets.value.map((el) => preferences?.readCustomSeparator(el)),
			);
			if (read === reading) {
				saved.value = sharedSeparator(separators);
			}
		},
		{ immediate: true },
	);

	//====================================================
	// Tree
	//====================================================
	// Groups stay expanded from one selection to the next, until it is empty
	const round = ref(0);
	watch(
		() => targets.value.length === 0,
		(empty) => {
			if (empty) {
				round.value++;
			}
		},
	);

	const tree = useVariableTree({
		variables: () => variables.value,
		matching: () => matching.value,
		filter: options.filter,
		separator: () => separator.value,
		scope: () => `${round.value}`,
		// What is shown stays while a version loads
		loading: () => false,
	});

	return {
		grouping: {
			view,
			ready,
			single,
			separator,
			override,
			saved,
			detected,
			async setView(next: GroupingView) {
				viewChosen = true;
				view.value = next;
				await preferences?.savePreferredView(next, options.page);
			},
			async saveSeparator(next: string) {
				const [target] = targets.value;
				if (!single.value || !target) {
					override.value = next;
					return;
				}
				reading++;
				saved.value = next;
				await preferences?.saveCustomSeparator(target, next);
			},
			async resetSeparator() {
				const [target] = targets.value;
				if (!single.value || !target) {
					override.value = undefined;
					return;
				}
				reading++;
				saved.value = undefined;
				await preferences?.resetCustomSeparator(target);
			},
		},
		tree,
		treegrid,
		naming: { variables },
	};
}

export type ComparisonTree = ReturnType<typeof useComparisonTree>;
