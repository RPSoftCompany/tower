import { computed, nextTick, ref, shallowRef } from 'vue';
import { useQuasar } from 'quasar';
import type { ConfigurationVariableType } from 'components/constantVariables/constantVariable';
import type { useVariableViews } from 'components/treegrid/useVariableViews';
import type { VariableGroupId } from './variableHierarchy';

/** What the dialog hands over. */
export interface NewVariable {
	name: string;
	type: ConfigurationVariableType;
	value: unknown;
	valueKey: string;
}

type Views = Pick<
	ReturnType<typeof useVariableViews>,
	'grouping' | 'showInTree'
>;

/**
 * The dialog adding a variable to the draft of a page, Configuration or
 * Constants, and showing it there. The page decides who may add variables,
 * and adds them.
 */
export function useVariableCreation(
	views: Views,
	page: {
		/** The user may add variables, and they are loaded */
		allowed(): boolean;
		add(variable: NewVariable): void;
		/** The variable is among those the filter shows */
		isShown(name: string): boolean;
		clearFilter(): void;
		/** Brings a variable into view and points it out */
		locate(name: string): Promise<boolean>;
	},
) {
	const $q = useQuasar();

	const asked = ref(false);
	const group = shallowRef<VariableGroupId>();
	// Asked for before the variables are loaded, the dialog opens after
	const open = computed({
		get: () => asked.value && page.allowed(),
		set: (next) => (asked.value = next),
	});

	let addedName: string | undefined;

	const start = (inGroup?: VariableGroupId) => {
		group.value = inGroup;
		asked.value = true;
	};

	const add = (variable: NewVariable, separator: string | undefined) => {
		if (!page.allowed()) {
			return;
		}
		if (separator !== undefined) {
			void views.grouping.saveSeparator(separator);
		}
		page.add(variable);
		addedName = variable.name;
	};

	const show = async (name: string) => {
		await page.locate(name);
		if (views.grouping.view.value === 'tree') {
			await views.showInTree(name, 'select');
			return;
		}
		// The button that opened the dialog has the focus again. One that is gone
		// with the empty page leaves it to the new variable.
		for (
			let frames = 0;
			frames < 60 && document.activeElement === document.body;
			frames++
		) {
			document
				.querySelector<HTMLElement>(
					`[data-variable="${CSS.escape(name)}"] .tower-row__value :is(input, textarea, button)`,
				)
				?.focus({ preventScroll: true });
			await new Promise((resolve) => requestAnimationFrame(resolve));
		}
	};

	/** Once the dialog is closed and the focus is back where it was. */
	const onClosed = async () => {
		const name = addedName;
		addedName = undefined;
		if (name === undefined) {
			return;
		}
		if (page.isShown(name)) {
			await show(name);
			return;
		}
		$q.notify({
			color: 'warning',
			position: 'top',
			icon: 'sym_o_info',
			message: `${name} was added. The filter hides it.`,
			timeout: 10000,
			actions: [
				{
					label: 'Clear filter',
					color: 'secondary',
					handler: () => {
						page.clearFilter();
						void nextTick(() => show(name));
					},
				},
			],
		});
	};

	return {
		open,
		group,
		start,
		cancel: () => (asked.value = false),
		add,
		onClosed,
	};
}
