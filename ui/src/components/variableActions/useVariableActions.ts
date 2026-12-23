import {
	computed,
	inject,
	nextTick,
	onBeforeUnmount,
	provide,
	ref,
	shallowRef,
	watch,
} from 'vue';
import type { InjectionKey, Ref } from 'vue';
import type { useVariableTree } from 'components/treegrid/useVariableTree';
import type { Treegrid } from 'components/treegrid/useVariableViews';
import { detectVariableSeparator } from 'components/configuration/detectVariableSeparator';
import { getGroupDescendants } from 'components/configuration/variableHierarchy';
import type {
	VariableGroup,
	VariableGroupId,
} from 'components/configuration/variableHierarchy';
import type { VariableDetails } from './variableDetails';

/**
 * What a menu is about. A row gives the actions it allows now, and nothing of
 * the value: an action that is not there is not in the menu.
 */
export type ActionTarget =
	| {
			kind: 'variable';
			/** The identity of the row, see useVariableViews */
			id: string;
			name: string;
			deleted: boolean;
			/** Undoes the changes, or the removal */
			revert?: (() => void) | undefined;
			/** Asks before it removes */
			remove?: (() => void) | undefined;
	  }
	| { kind: 'group'; group: VariableGroup<string> };

interface Origin {
	/** The button. Its row can go at any time */
	anchor: HTMLElement;
	/** The row, then the groups it is in, from the nearest */
	rows: Array<string | VariableGroupId>;
}

interface MenuOwner {
	isOpenAt(anchor: HTMLElement | null): boolean;
	toggle(anchor: HTMLElement, target: () => ActionTarget): void;
	/** The button is being removed */
	release(anchor: HTMLElement): void;
}

const OWNER: InjectionKey<MenuOwner> = Symbol('variable actions');

export const useMenuOwner = () => inject(OWNER);

/** What useVariableViews gives, and useComparisonTree. */
interface Views {
	grouping: { separator: Readonly<Ref<string | undefined>> };
	tree: Pick<ReturnType<typeof useVariableTree>, 'setExpanded' | 'groupsAbove'>;
	treegrid: Readonly<Ref<Treegrid | null>>;
	naming: { variables: Readonly<Ref<readonly { name: string }[]>> };
}

/**
 * The menu of the variables and groups of a page, and the details of a
 * variable. There is one of each for all rows. The menu
 * belongs to the button that opened it, and closes when the button is removed
 * or scrolled out of view. The details belong to the identity of a variable.
 */
export function useVariableActions<Row>(
	views: Views,
	page: {
		/** Being saved or loaded: nothing can be done with the variables */
		locked(): boolean;
		canAdd(): boolean;
		addTo(group: VariableGroupId): void;
		/**
		 * What the variables are read from, when one name can stand for another
		 * value: the versions compared. Menu and details close when it changes.
		 */
		context?(): string;
		/** The row with an identity, while there is one */
		row(id: string): Row | undefined;
		describe(row: Row, separator: string | undefined): VariableDetails;
	},
) {
	//====================================================
	// Focus
	//====================================================
	/**
	 * Gives the focus back, without scrolling, unless it is somewhere already:
	 * to the button, or else to the row, the nearest group left, or the list.
	 */
	const restoreFocus = ({ anchor, rows }: Origin) => {
		const active = document.activeElement;
		if (
			active &&
			active !== document.body &&
			!active.closest('.tower-actions-menu, .tower-variable-details')
		) {
			return;
		}
		if (anchor.isConnected) {
			anchor.focus({ preventScroll: true });
			return;
		}
		if (views.treegrid.value) {
			views.treegrid.value.resume(rows);
			return;
		}
		const [id] = rows;
		const button =
			typeof id === 'string'
				? document.querySelector<HTMLElement>(
						`[data-variable="${CSS.escape(id)}"] .tower-actions-button`,
					)
				: null;
		if (button) {
			button.focus({ preventScroll: true });
			return;
		}
		// Focusable only now: otherwise each click in it would take the focus
		const list = document.querySelector<HTMLElement>(
			'.tower-variables, .tower-comparison > .tower-data-card',
		);
		if (list) {
			list.tabIndex = -1;
			list.addEventListener('blur', () => list.removeAttribute('tabindex'), {
				once: true,
			});
			list.focus({ preventScroll: true });
		}
	};

	/**
	 * Call before an action that replaces the row or removes it: the focus is
	 * given to what takes its place, once the dialog of the action is closed.
	 */
	const keepFocus = async (id: string) => {
		if (views.treegrid.value) {
			await views.treegrid.value.keepFocus(id);
			return;
		}
		for (let frame = 0; frame < 60; frame++) {
			await new Promise(requestAnimationFrame);
			if (!document.querySelector('.q-dialog')) {
				break;
			}
		}
		restoreFocus({ anchor: document.createElement('button'), rows: [id] });
	};

	//====================================================
	// Menu
	//====================================================
	const open = ref(false);
	const anchor = shallowRef<HTMLElement>();
	const getTarget = shallowRef<() => ActionTarget>();
	const target = computed(() => getTarget.value?.());
	let origin: Origin | undefined;
	let inView: IntersectionObserver | undefined;

	const close = async () => {
		if (!open.value) {
			return;
		}
		open.value = false;
		inView?.disconnect();
		const from = origin;
		await nextTick();
		if (from && !open.value) {
			restoreFocus(from);
		}
	};

	const show = async (button: HTMLElement, get: () => ActionTarget) => {
		if (page.locked()) {
			return;
		}
		const about = get();
		anchor.value = button;
		getTarget.value = get;
		origin = {
			anchor: button,
			rows:
				about.kind === 'group'
					? [about.group.id, ...views.tree.groupsAbove(about.group.parent)]
					: [about.id, ...views.tree.groupsAbove(about.id)],
		};
		// The menu takes its new anchor first
		await nextTick();
		if (!button.isConnected) {
			return;
		}
		open.value = true;
		inView?.disconnect();
		inView = new IntersectionObserver((entries) => {
			if (!entries.at(-1)?.isIntersecting) {
				void close();
			}
		});
		inView.observe(button);
	};

	const forget = () => {
		if (!open.value) {
			anchor.value = undefined;
			getTarget.value = undefined;
		}
	};

	provide(OWNER, {
		isOpenAt: (button) => open.value && anchor.value === button,
		toggle: (button, get) =>
			void (open.value && anchor.value === button
				? close()
				: show(button, get)),
		release: (button) => {
			if (anchor.value === button) {
				void close();
			}
		},
	});

	/** Closes the menu, gives the focus back and then does something. */
	const run = async (action: () => void) => {
		// Still fading out, it does nothing more
		if (!open.value) {
			return;
		}
		await close();
		action();
	};

	const setDescendants = (group: VariableGroup<string>, expanded: boolean) => {
		const inside = getGroupDescendants(group)
			.filter((el) => el.kind === 'group')
			.map((el) => el.id);
		// Nothing below a collapsed group would be seen to expand
		views.tree.setExpanded(expanded ? [group.id, ...inside] : inside, expanded);
	};

	//====================================================
	// Details
	//====================================================
	const detailsOpen = ref(false);
	const context = () => page.context?.() ?? '';
	const detailsOf = shallowRef<{
		id: string;
		from: Origin | undefined;
		context: string;
	}>();
	const detailsRow = computed(() =>
		detailsOf.value && !page.locked() && detailsOf.value.context === context()
			? page.row(detailsOf.value.id)
			: undefined,
	);
	// In a table the names may not have been compared yet. Finding what
	// separates them for the details changes nothing for the page.
	const detailsSeparator = computed(() =>
		detailsOf.value === undefined
			? undefined
			: (views.grouping.separator.value ??
				detectVariableSeparator(
					views.naming.variables.value.map((el) => el.name),
				)),
	);
	const details = computed(() =>
		detailsRow.value === undefined
			? undefined
			: page.describe(detailsRow.value, detailsSeparator.value),
	);
	// Another variable never takes the place of one that is gone, also when it
	// has the same name in another configuration
	watch(
		() => detailsOf.value !== undefined && detailsRow.value === undefined,
		(gone) => {
			if (gone) {
				detailsOpen.value = false;
			}
		},
	);

	const showDetails = (id: string) => {
		detailsOf.value = { id, from: origin, context: context() };
		detailsOpen.value = true;
	};

	const onDetailsClosed = () => {
		const from = detailsOf.value?.from;
		detailsOf.value = undefined;
		if (from) {
			restoreFocus(from);
		}
	};

	watch(page.locked, (locked) => {
		if (locked) {
			void close();
		}
	});
	watch(context, () => void close());
	onBeforeUnmount(() => inView?.disconnect());

	return {
		menu: {
			open,
			anchor,
			target,
			canAdd: page.canAdd,
			close,
			forget,
			run,
			addTo: page.addTo,
			setDescendants,
			showDetails,
		},
		details,
		detailsOpen,
		onDetailsClosed,
		keepFocus,
	};
}

export type VariableActions = ReturnType<typeof useVariableActions>;
