import { computed, effectScope, ref, watch } from 'vue';
import { userStore } from 'stores/user';
import { pathValuesKey } from '../navigator/configurationPath';
import { detectVariableSeparator } from './detectVariableSeparator';
import { createGroupingPreferences } from './groupingPreferences';
import type {
	GroupingPreferences,
	GroupingTarget,
	GroupingView,
} from './groupingPreferences';

let current: { username: string; preferences: GroupingPreferences } | undefined;

/** One for the time a user is signed in: it remembers what storage refused. */
export function preferencesOf(user: ReturnType<typeof userStore>) {
	const { username } = user;
	if (!username) {
		return undefined;
	}
	if (current?.username !== username) {
		current = {
			username,
			preferences: createGroupingPreferences({
				deployment: globalThis.location.origin,
				username,
			}),
		};
		const scope = effectScope(true);
		scope.run(() =>
			watch(
				() => user.username,
				() => {
					current = undefined;
					scope.stop();
				},
				{ flush: 'sync' },
			),
		);
	}
	return current.preferences;
}

/**
 * How the variables of one path are shown: as a table or as a tree, and what
 * separates the groups in their names. A separator the user chose for the
 * path comes before the detected one.
 */
export function useVariableGrouping(options: {
	target(): GroupingTarget;
	/** Of every variable the user can see here, whatever the filter */
	names(): readonly string[];
	loading(): boolean;
}) {
	const preferences = preferencesOf(userStore());

	const view = ref<GroupingView>('table');
	const customSeparator = ref<string>();
	const detectedSeparator = ref<string>();
	// The preferences were read: showing anything before would show it twice
	const ready = ref(false);
	let becomeReady = () => {};
	const whenReady = new Promise<void>((resolve) => (becomeReady = resolve));

	const separator = computed(
		() => customSeparator.value ?? detectedSeparator.value,
	);

	let detected = false;
	// Needed also while the table is shown
	const needed = ref(false);

	// A choice made while the preferences are being read is not undone by them
	let viewChosen = false;
	let reading = 0;
	watch(
		() => pathValuesKey(options.target().path),
		async () => {
			const read = ++reading;
			customSeparator.value = undefined;
			detected = false;
			const target = options.target();
			const [savedView, savedSeparator] = await Promise.all([
				preferences?.readPreferredView(target.kind) ?? ('table' as const),
				preferences?.readCustomSeparator(target),
			]);
			if (read !== reading) {
				return;
			}
			if (!viewChosen) {
				view.value = savedView;
			}
			customSeparator.value = savedSeparator;
			ready.value = true;
			becomeReady();
		},
		{ immediate: true },
	);

	// Detected once the variables are loaded, and kept, also when they are
	// loaded again after saving: a variable added or removed must not regroup
	// the others. While nothing is found, names added
	// later can still tell.
	const detect = () => {
		if (
			!options.loading() &&
			(view.value === 'tree' || needed.value) &&
			(!detected || detectedSeparator.value === undefined)
		) {
			detectedSeparator.value = detectVariableSeparator(options.names());
			detected = true;
		}
	};
	watch([options.names, options.loading, view], detect, { immediate: true });

	return {
		view,
		ready,
		whenReady,
		separator,
		customSeparator,
		detectedSeparator,
		async setView(next: GroupingView) {
			viewChosen = true;
			view.value = next;
			await preferences?.savePreferredView(next, options.target().kind);
		},
		async saveSeparator(next: string) {
			reading++;
			customSeparator.value = next;
			await preferences?.saveCustomSeparator(options.target(), next);
		},
		async resetSeparator() {
			reading++;
			customSeparator.value = undefined;
			detected = false;
			detect();
			await preferences?.resetCustomSeparator(options.target());
		},
		/**
		 * Detects the separator also in a table, to add a variable to a group.
		 * The tree uses the same one afterwards.
		 */
		needSeparator() {
			needed.value = true;
			detect();
		},
		/** The variables were replaced by others: detects their separator. */
		redetect() {
			detected = false;
		},
	};
}
