<!--
	A treegrid of variables grouped by their names. Only the rows near the
	viewport are rendered. It shows the rows and moves between them; what a
	variable is and how it is edited comes with the slot, from whoever holds
	the variables. No value of a variable passes through here.

	Focus: one row is the tab stop. While it is not rendered the grid itself
	is, and the keys continue from that row.
-->
<template>
	<div
		ref="grid"
		:aria-colcount="columns"
		:aria-label="label"
		:aria-rowcount="virtual.rows.value.length + 1"
		:style="{ '--tower-treegrid-scrollbar': `${virtual.scrollbar.value}px` }"
		:tabindex="tabStop === undefined ? 0 : -1"
		class="tower-treegrid"
		role="treegrid"
		@compositionend="onCompositionEnd"
		@compositionstart="onCompositionStart"
		@focusin="onFocusIn"
		@focusout="onCompositionEnd"
		@input="!($event as InputEvent).isComposing && onCompositionEnd()"
		@keydown="onKeydown"
	>
		<div
			ref="head"
			aria-rowindex="1"
			class="tower-treegrid__head"
			role="row"
			@scroll.passive="follow(scroller, head)"
		>
			<slot name="header" />
		</div>
		<div
			ref="scroller"
			class="tower-treegrid__scroller"
			role="rowgroup"
			@scroll.passive="onScroll"
		>
			<div :style="{ height: `${total}px` }" class="tower-treegrid__canvas">
				<div :style="{ height: `${blockTop}px` }"></div>
				<div :style="blockStyle" class="tower-treegrid__block">
					<template v-for="row of rendered" :key="row.node.id">
						<div
							v-if="row.node.kind === 'group'"
							:ref="refOf(row.node.id)"
							:aria-expanded="expanded.has(row.node.id)"
							:aria-label="groupLabel(row.node)"
							:aria-level="row.node.depth + 1"
							:aria-posinset="row.position"
							:aria-rowindex="row.index + 2"
							:aria-setsize="row.siblings"
							:style="row.style"
							:tabindex="row.node.id === tabStop ? 0 : -1"
							class="tower-treegrid__row tower-treegrid__group"
							role="row"
						>
							<div
								:aria-colspan="columns"
								class="tower-treegrid__group-cell"
								role="rowheader"
								@click="onGroupClick($event, row.node)"
							>
								<q-btn
									:aria-label="`${expanded.has(row.node.id) ? 'Collapse' : 'Expand'} ${getGroupPath(row.node)}`"
									:icon="
										expanded.has(row.node.id)
											? 'sym_o_keyboard_arrow_down'
											: 'sym_o_keyboard_arrow_right'
									"
									class="tower-treegrid__toggle"
									flat
									padding="none"
									tabindex="-1"
								/>
								<treegrid-name
									:count="counts.get(row.node.id) ?? 0"
									:node="row.node"
									:separator="separator"
								/>
								<actions-button
									:tabindex="row.node.id === tabStop ? 0 : -1"
									:target="{ kind: 'group', group: row.node }"
								/>
							</div>
						</div>
						<div
							v-else
							:ref="refOf(row.node.id)"
							:aria-label="row.node.name"
							:aria-level="row.node.depth + 1"
							:aria-posinset="row.position"
							:aria-rowindex="row.index + 2"
							:aria-setsize="row.siblings"
							:class="{ 'tower-row-highlight': highlighted === row.node.id }"
							:data-variable="row.node.name"
							:style="row.style"
							:tabindex="row.node.id === tabStop ? 0 : -1"
							class="tower-treegrid__row"
							role="row"
						>
							<slot :node="row.node" name="variable" />
						</div>
					</template>
				</div>
			</div>
		</div>
	</div>
</template>

<script lang="ts" setup>
import {
	computed,
	nextTick,
	onBeforeUnmount,
	shallowRef,
	useTemplateRef,
	watch,
} from 'vue';
import type { CSSProperties } from 'vue';
import ActionsButton from 'components/variableActions/actionsButton.vue';
import TreegridName from './treegridName.vue';
import { stickyInset, useVirtualRows } from './virtualRows';
import type { RowKey } from './virtualRows';
import { getGroupPath } from 'components/configuration/variableHierarchy';
import type {
	VariableGroup,
	VariableGroupId,
	VariableHierarchyNode,
	VariableLeaf,
} from 'components/configuration/variableHierarchy';

type Node = VariableHierarchyNode<string>;

const props = defineProps<{
	label: string;
	/** The visible rows, in order */
	nodes: readonly Node[];
	expanded: ReadonlySet<VariableGroupId>;
	/** Variables in each group */
	counts: ReadonlyMap<VariableGroupId, number>;
	/** What the names are split with */
	separator: string | undefined;
	columns: number;
	/** The identity of a variable pointed out for a moment */
	highlighted?: string | undefined;
	/**
	 * Where the parts of a variable go below each other: in a table narrower
	 * than so many rem, and about how high it is then, in pixels
	 */
	stacked: { below: number; height: number };
}>();

const emit = defineEmits<{
	toggle: [id: VariableGroupId, open: boolean];
}>();

defineSlots<{
	header(): unknown;
	variable(props: { node: VariableLeaf<string> }): unknown;
}>();

// Where entering a row leads: the first control of its value
const EDITOR =
	'.tower-row__value :is(input, textarea, button):not([disabled], [tabindex="-1"])';

const grid = useTemplateRef<HTMLElement>('grid');
const scroller = useTemplateRef<HTMLElement>('scroller');
const head = useTemplateRef<HTMLElement>('head');

// The row the keys continue from, also while it is not rendered
const active = shallowRef<RowKey>();
// The row whose text is being composed with an input method. It stays
// rendered, and the rows stay as they are, until the composition ends:
// removing or moving its input would end it with half of a word.
const composing = shallowRef<RowKey>();

// Columns wider than the grid: the headings scroll sideways with the rows, and
// the rows with a heading that gets the focus
const follow = (element: HTMLElement | null, other: HTMLElement | null) => {
	if (element && other && element.scrollLeft !== other.scrollLeft) {
		element.scrollLeft = other.scrollLeft;
	}
};
const onScroll = () => {
	virtual.update();
	follow(head.value, scroller.value);
};

//====================================================
// Rendered rows
//====================================================
const virtual = useVirtualRows<Node>({
	scroller,
	keyOf: (node) => node.id,
	// The usual heights; the real ones are taken once a row is rendered
	estimate: (node, width) =>
		width >= props.stacked.below * 16
			? 36
			: node.kind === 'group'
				? 44
				: props.stacked.height,
	beforeLeave: (isRendered) => {
		const key = focusedRow();
		if (key !== undefined && key !== composing.value && !isRendered(key)) {
			park();
		}
	},
});

const offsetOf = (index: number) => virtual.offsets.value[index] ?? 0;
const total = computed(() => offsetOf(virtual.rows.value.length));
const blockTop = computed(() => offsetOf(virtual.range.value.from));
const blockStyle = computed(() => {
	const height = offsetOf(virtual.range.value.to) - blockTop.value;
	const inset = `${stickyInset(virtual.viewHeight.value, height)}px`;
	return { top: inset, bottom: inset };
});

// The place of each row among those with the same parent. They are all
// visible when one of them is.
const places = computed(() => {
	const siblings = new Map<VariableGroupId | undefined, number>();
	const positions = virtual.rows.value.map(({ parent }) => {
		const position = (siblings.get(parent?.id) ?? 0) + 1;
		siblings.set(parent?.id, position);
		return position;
	});
	return { siblings, positions };
});

const rendered = computed(() => {
	const { from, to } = virtual.range.value;
	const describe = (index: number, apart: boolean) => {
		const node = virtual.rows.value[index] as Node;
		const style: CSSProperties = { '--tower-treegrid-depth': node.depth };
		if (apart) {
			style.position = 'absolute';
			style.top = `${offsetOf(index) - blockTop.value}px`;
		}
		return {
			node,
			index,
			position: places.value.positions[index],
			siblings: places.value.siblings.get(node.parent?.id),
			style,
		};
	};

	const list = [];
	for (let index = from; index < to; index++) {
		list.push(describe(index, false));
	}
	const kept =
		composing.value === undefined
			? undefined
			: virtual.indexOf(composing.value);
	// In the order of the rows, so that its element is never moved
	if (kept !== undefined && kept < from) {
		list.unshift(describe(kept, true));
	} else if (kept !== undefined && kept >= to) {
		list.push(describe(kept, true));
	}
	return list;
});

const tabStop = computed(() => {
	// Enter on the first row until the user has focused a row. Keep the grid
	// as the fallback when the active row is outside the rendered window.
	const key = active.value;
	const row =
		key === undefined || virtual.indexOf(key) === undefined
			? virtual.rows.value[0]?.id
			: key;
	return rendered.value.some(({ node }) => node.id === row) ? row : undefined;
});

const groupLabel = (group: VariableGroup<string>) => {
	const count = props.counts.get(group.id) ?? 0;
	return `${getGroupPath(group)}, ${count} ${count === 1 ? 'variable' : 'variables'}`;
};

// One function for each row: a new one would observe the row again each time
const refs = new Map<RowKey, (element: unknown) => void>();
const refOf = (key: RowKey) => {
	let ref = refs.get(key);
	if (!ref) {
		ref = (element) => {
			virtual.setElement(key, element as HTMLElement | null);
			if (!element) {
				refs.delete(key);
			}
		};
		refs.set(key, ref);
	}
	return ref;
};

let rowsWait = false;
watch(
	() => props.nodes,
	(nodes) => {
		if (composing.value !== undefined) {
			rowsWait = true;
		} else {
			void showRows(nodes);
		}
	},
	{ immediate: true },
);

/**
 * Shows other rows. A focused row that is not among them gives the focus to
 * the nearest group it was in, or to the grid; pending input is taken first.
 */
async function showRows(nodes: readonly Node[]) {
	rowsWait = false;
	const key = focusedRow();
	const focused = document.activeElement;
	let heir: VariableGroupId | undefined;
	if (key !== undefined && !nodes.some(({ id }) => id === key)) {
		const ids = new Set<RowKey>(nodes.map(({ id }) => id));
		let group = virtual.rows.value[virtual.indexOf(key) ?? -1]?.parent;
		while (group && !ids.has(group.id)) {
			group = group.parent;
		}
		heir = group?.id;
		park();
		active.value = heir;
	}

	virtual.setRows(nodes);
	await nextTick();
	if (heir !== undefined && document.activeElement === grid.value) {
		focus(virtual.elementOf(heir));
	} else if (
		key !== undefined &&
		document.activeElement === document.body &&
		focused instanceof HTMLElement &&
		focused.isConnected
	) {
		// Moved among the other rows, which takes the focus from it
		focus(focused);
	}
}

//====================================================
// Focus
//====================================================
const focus = (element: HTMLElement | null | undefined) =>
	element?.focus({ preventScroll: true });

/** The row the focus is in. */
function focusedRow(): RowKey | undefined {
	const row = document.activeElement?.closest('.tower-treegrid__row');
	return row && grid.value?.contains(row)
		? virtual.keyOfElement(row)
		: undefined;
}

/**
 * Moves the focus from a row to the grid. Fields hand over what was typed as
 * they lose it, so nothing is lost with the row.
 */
function park() {
	focus(grid.value);
}

const onFocusIn = () => {
	const key = focusedRow();
	if (key !== undefined) {
		active.value = key;
	}
};

// Only the last of several moves gets the focus
let moves = 0;

async function moveTo(
	key: RowKey,
	to: 'row' | 'editor' | 'view' = 'row',
	align: 'nearest' | 'center' = 'nearest',
) {
	const move = ++moves;
	active.value = key;
	const row = await virtual.scrollToRow(key, align);
	if (move === moves && row && to !== 'view') {
		const editor =
			to === 'editor' ? row.querySelector<HTMLElement>(EDITOR) : null;
		focus(editor ?? row);
	}
	return !!row;
}

function onGroupClick(event: MouseEvent, group: VariableGroup<string>) {
	if ((event.target as Element).closest('.tower-actions-button')) {
		return;
	}
	focus(virtual.elementOf(group.id));
	emit('toggle', group.id, !props.expanded.has(group.id));
}

function onKeydown(event: KeyboardEvent) {
	if (
		event.isComposing ||
		event.defaultPrevented ||
		event.ctrlKey ||
		event.altKey ||
		event.metaKey
	) {
		return;
	}

	const target = event.target as HTMLElement;
	const inside = focusedRow();
	if (target !== grid.value && target !== virtual.elementOf(inside ?? '')) {
		// In a control of a row: its own keys, except the one to leave it. An
		// open list of options is closed by it first.
		if (
			event.key === 'Escape' &&
			inside !== undefined &&
			target.getAttribute('aria-expanded') !== 'true'
		) {
			event.preventDefault();
			event.stopPropagation();
			focus(virtual.elementOf(inside));
		}
		return;
	}

	const rows = virtual.rows.value;
	const index = virtual.indexOf(active.value ?? '') ?? -1;
	const node = rows[index];
	const pageFrom = (direction: 1 | -1) =>
		virtual.indexAt(offsetOf(index) + direction * virtual.viewHeight.value);
	const go = (to: number) => {
		const row = rows[Math.min(rows.length - 1, Math.max(0, to))];
		if (row) {
			void moveTo(row.id);
		}
	};

	switch (event.key) {
		case 'ArrowDown':
			go(index + 1);
			break;
		case 'ArrowUp':
			go(index - 1);
			break;
		case 'Home':
			go(0);
			break;
		case 'End':
			go(rows.length - 1);
			break;
		case 'PageDown':
			go(Math.max(index + 1, pageFrom(1)));
			break;
		case 'PageUp':
			go(Math.min(index - 1, pageFrom(-1)));
			break;
		case 'ArrowRight':
			if (node?.kind !== 'group') {
				return;
			}
			if (props.expanded.has(node.id)) {
				go(index + 1);
			} else {
				emit('toggle', node.id, true);
			}
			break;
		case 'ArrowLeft':
			if (node?.kind === 'group' && props.expanded.has(node.id)) {
				emit('toggle', node.id, false);
			} else if (node?.parent) {
				void moveTo(node.parent.id);
			} else {
				return;
			}
			break;
		case 'Enter':
		case 'F2':
		case ' ':
			if (node?.kind === 'group') {
				if (event.key === 'F2') {
					return;
				}
				emit('toggle', node.id, !props.expanded.has(node.id));
			} else if (node && event.key !== ' ') {
				void moveTo(node.id, 'editor');
			} else {
				return;
			}
			break;
		default:
			return;
	}
	event.preventDefault();
}

/**
 * Call before an action that removes the control it was started with, or its
 * row: the focus goes to the row, or to the one that takes its place, once
 * the dialog of the action is closed.
 */
async function keepFocus(key: string) {
	const index = virtual.indexOf(key) ?? 0;
	for (let frame = 0; frame < 60; frame++) {
		await new Promise(requestAnimationFrame);
		if (!document.querySelector('.q-dialog')) {
			break;
		}
	}
	const rows = virtual.rows.value;
	const row =
		rows[virtual.indexOf(key) ?? Math.min(index, rows.length - 1)]?.id;
	if (row !== undefined && document.activeElement === document.body) {
		await moveTo(row);
	}
}

/**
 * Gives the focus to the first of these rows there is, or to the grid, from
 * where the keys continue. The rows stay where they are.
 */
function resume(keys: readonly RowKey[]) {
	const key = keys.find((el) => virtual.indexOf(el) !== undefined);
	active.value = key;
	focus((key === undefined ? null : virtual.elementOf(key)) ?? grid.value);
}

//====================================================
// Input methods
//====================================================
let compositions = 0;
let settled: Array<() => void> = [];

const onCompositionStart = () => {
	compositions++;
	composing.value = focusedRow();
};

// Also when the field loses the focus or takes plain text: a browser drops a
// composition without a word when the page writes to its field
async function onCompositionEnd() {
	if (composing.value === undefined) {
		return;
	}
	const composition = compositions;
	// The field takes the composed text with the same event
	await nextTick();
	const key = composing.value;
	if (key === undefined || composition !== compositions) {
		return;
	}
	const index = virtual.indexOf(key) ?? -1;
	const { from, to } = virtual.range.value;
	if ((index < from || index >= to) && focusedRow() === key) {
		park();
	}
	composing.value = undefined;
	if (rowsWait) {
		await showRows(props.nodes);
	}
	release();
}

const release = () => {
	settled.forEach((resolve) => resolve());
	settled = [];
};

/**
 * Wait for it to remove the grid: text being composed is finished first, and
 * a field with the focus hands over what was typed.
 */
async function settle() {
	if (composing.value !== undefined) {
		await new Promise<void>((resolve) => settled.push(resolve));
	}
	if (focusedRow() !== undefined) {
		park();
	}
}

onBeforeUnmount(() => {
	composing.value = undefined;
	release();
});

defineExpose({
	/** Brings a variable that is among the rows into view. */
	reveal: (key: string) => moveTo(key, 'view', 'center'),
	/** The same, and focuses its row. */
	select: (key: string) => moveTo(key, 'row', 'center'),
	/** The same, and focuses its value. */
	edit: (key: string) => moveTo(key, 'editor', 'center'),
	keepFocus,
	resume,
	settle,
});
</script>
