import { nextTick, onBeforeUnmount, shallowRef, watch } from 'vue';
import type { Ref } from 'vue';

export type RowKey = string | number | symbol;

export interface RowRange {
	readonly from: number;
	/** The row after the last one */
	readonly to: number;
}

/** Tops of the rows, then the height of all of them. */
export function rowOffsets<Row>(
	rows: readonly Row[],
	heightOf: (row: Row) => number,
): Float64Array {
	const offsets = new Float64Array(rows.length + 1);
	let top = 0;
	rows.forEach((row, index) => {
		offsets[index] = top;
		top += heightOf(row);
	});
	offsets[rows.length] = top;
	return offsets;
}

/** The row at a position; the first or the last one outside of the rows. */
export function rowAt(offsets: Float64Array, position: number): number {
	let low = 0;
	let high = Math.max(0, offsets.length - 2);
	while (low < high) {
		const middle = (low + high + 1) >> 1;
		if ((offsets[middle] ?? 0) <= position) {
			low = middle;
		} else {
			high = middle - 1;
		}
	}
	return low;
}

/** The rows between two positions, in part or whole. */
export function rowsBetween(
	offsets: Float64Array,
	top: number,
	bottom: number,
): RowRange {
	return offsets.length < 2
		? { from: 0, to: 0 }
		: { from: rowAt(offsets, top), to: rowAt(offsets, bottom) + 1 };
}

// Rows rendered beyond the viewport, in viewport heights. More of them in the
// direction of the scroll; none on a jump (a dragged scrollbar), which replaces
// every row: they follow once the scroll settles.
const AHEAD = 0.75;
const BEHIND = 0.25;
// Rows already rendered are kept this far, so that a change of direction
// does not render them again. This also bounds the number of rendered rows.
const KEEP = 0.75;
const SETTLED_MS = 120;

export interface VirtualRowsOptions<Row> {
	/** Scrolls the rows, and nothing else than them */
	readonly scroller: Readonly<Ref<HTMLElement | null>>;
	keyOf(row: Row): RowKey;
	/** Height of a row not rendered yet, with the width of the scroller */
	estimate(row: Row, width: number): number;
	/** Rows are about to stop being rendered: called while they still are */
	beforeLeave(isRendered: (key: RowKey) => boolean): void;
}

/**
 * Renders the rows near the viewport of a scrolling element.
 *
 * The window is updated within each scroll event, which the browser sends
 * before it paints a frame, and never waits for the scroll to end. A browser
 * that scrolls on another thread can still paint before that event is
 * handled; see stickyInset for what is shown then.
 *
 * Heights are measured and kept by the identity of a row, so they follow it
 * through sorting, filtering and collapsing. All are forgotten when the width
 * changes, as text wraps differently.
 */
export function useVirtualRows<Row>(options: VirtualRowsOptions<Row>) {
	const { scroller, keyOf, estimate } = options;

	const rows = shallowRef<readonly Row[]>([]);
	const offsets = shallowRef<Float64Array>(new Float64Array(1));
	const range = shallowRef<RowRange>({ from: 0, to: 0 });
	const viewHeight = shallowRef(0);
	const scrollbar = shallowRef(0);

	const heights = new Map<RowKey, number>();
	const indexes = new Map<RowKey, number>();
	const elements = new Map<RowKey, HTMLElement>();
	const keys = new WeakMap<Element, RowKey>();

	let width = 0;
	let lastTop = 0;
	let down = true;
	let settled: ReturnType<typeof setTimeout> | undefined;

	const offsetOf = (index: number) => offsets.value[index] ?? 0;
	const layOut = () => {
		offsets.value = rowOffsets(
			rows.value,
			(row) => heights.get(keyOf(row)) ?? estimate(row, width),
		);
	};

	/** Chooses the rows for a scroll position. */
	function update(top = scroller.value?.scrollTop ?? 0, rest = false) {
		const height = viewHeight.value;
		const moved = top - lastTop;
		lastTop = top;
		if (moved !== 0 && !rest) {
			down = moved > 0;
		}

		const jumped = !rest && Math.abs(moved) > height;
		if (jumped) {
			clearTimeout(settled);
			settled = setTimeout(() => update(undefined, true), SETTLED_MS);
		}
		const ahead = jumped ? 0 : height * AHEAD;
		const behind = jumped ? 0 : height * BEHIND;
		let { from, to } = rowsBetween(
			offsets.value,
			top - (down ? behind : ahead),
			top + height + (down ? ahead : behind),
		);

		const now = range.value;
		if (now.from < to && now.to > from) {
			const kept = rowsBetween(
				offsets.value,
				top - height * KEEP,
				top + height * (1 + KEEP),
			);
			from = Math.min(from, Math.max(now.from, kept.from));
			to = Math.max(to, Math.min(now.to, kept.to));
		}
		if (from === now.from && to === now.to) {
			return;
		}

		options.beforeLeave((key) => {
			const index = indexes.get(key);
			return index !== undefined && index >= from && index < to;
		});
		range.value = { from, to };
	}

	/** Scrolls once the height of the content matches the offsets. */
	async function scrollAfterRender(top: number) {
		await nextTick();
		const element = scroller.value;
		if (element && Math.abs(element.scrollTop - top) >= 1) {
			element.scrollTop = top;
			lastTop = element.scrollTop;
		}
	}

	/**
	 * Replaces the rows. The first visible row that is still there keeps its
	 * place; when none is, the rows are shown from the first one.
	 */
	function setRows(next: readonly Row[]) {
		const top = scroller.value?.scrollTop ?? 0;
		const visible = rowsBetween(offsets.value, top, top + viewHeight.value);
		const anchors = rows.value
			.slice(visible.from, visible.to)
			.map((row, i) => [keyOf(row), offsetOf(visible.from + i) - top] as const);

		rows.value = next;
		indexes.clear();
		next.forEach((row, index) => indexes.set(keyOf(row), index));
		layOut();

		const anchor = anchors.find(([key]) => indexes.has(key));
		const target =
			top > 0 && anchor
				? Math.max(0, offsetOf(indexes.get(anchor[0]) ?? 0) - anchor[1])
				: 0;
		// The rows changed: the old range says nothing about the new ones
		range.value = { from: 0, to: 0 };
		lastTop = target;
		update(target, true);
		void scrollAfterRender(target);
	}

	/** Takes new heights, keeping the first visible row where it is. */
	function measure(changes: Iterable<readonly [RowKey, number]>) {
		let changed = false;
		for (const [key, height] of changes) {
			if (height > 0 && heights.get(key) !== height) {
				heights.set(key, height);
				changed = true;
			}
		}
		if (!changed) {
			return;
		}
		const top = scroller.value?.scrollTop ?? 0;
		const anchor = rowAt(offsets.value, top);
		const within = top - offsetOf(anchor);
		layOut();
		const target = top > 0 ? offsetOf(anchor) + within : 0;
		update(target, true);
		void scrollAfterRender(target);
	}

	const heightOf = (element: HTMLElement) =>
		element.getBoundingClientRect().height;

	const observer = new ResizeObserver((entries) => {
		const changes: Array<[RowKey, number]> = [];
		for (const { target } of entries) {
			if (target === scroller.value) {
				resized(target as HTMLElement);
				continue;
			}
			const key = keys.get(target);
			if (key !== undefined && elements.get(key) === target) {
				changes.push([key, heightOf(target as HTMLElement)]);
			}
		}
		measure(changes);
	});

	function resized(element: HTMLElement) {
		viewHeight.value = element.clientHeight;
		scrollbar.value = element.offsetWidth - element.clientWidth;
		if (element.clientWidth !== width) {
			width = element.clientWidth;
			heights.clear();
			measure([...elements].map(([key, row]) => [key, heightOf(row)]));
		}
		update(undefined, true);
	}

	watch(
		scroller,
		(element, previous) => {
			if (previous) {
				observer.unobserve(previous);
			}
			if (element) {
				observer.observe(element);
				resized(element);
			}
		},
		{ flush: 'post' },
	);

	/** The element of a row, as a template ref gives it. */
	function setElement(key: RowKey, element: HTMLElement | null) {
		const previous = elements.get(key);
		if (previous === element) {
			return;
		}
		if (previous) {
			observer.unobserve(previous);
			elements.delete(key);
		}
		if (element) {
			elements.set(key, element);
			keys.set(element, key);
			observer.observe(element);
		}
	}

	/**
	 * Brings a row into view and renders it. The rows around it get their real
	 * heights on the way, which can move it: repeated until it stays.
	 */
	async function scrollToRow(key: RowKey, align: 'nearest' | 'center') {
		for (let attempt = 0; attempt < 5; attempt++) {
			const element = scroller.value;
			const index = indexes.get(key);
			if (!element || index === undefined) {
				return undefined;
			}
			const top = element.scrollTop;
			const start = offsetOf(index);
			const height = offsetOf(index + 1) - start;
			const room =
				viewHeight.value -
				(Number.parseFloat(getComputedStyle(element).scrollPaddingBottom) || 0);
			let target = top;
			if (align === 'center') {
				target = start - Math.max(0, (room - height) / 2);
			} else if (start < top || height > room) {
				target = start;
			} else if (start + height > top + room) {
				target = start + height - room;
			}
			target = Math.max(0, target);

			update(target);
			await scrollAfterRender(target);
			update();
			await nextTick();

			const before = offsets.value;
			measure([...elements].map(([id, row]) => [id, heightOf(row)]));
			await nextTick();
			if (before === offsets.value && elements.has(key)) {
				break;
			}
		}
		return elements.get(key);
	}

	onBeforeUnmount(() => {
		observer.disconnect();
		clearTimeout(settled);
	});

	return {
		rows,
		range,
		offsets,
		viewHeight,
		/** Width the scrollbar takes from the rows */
		scrollbar,
		setRows,
		update,
		setElement,
		scrollToRow,
		indexAt: (position: number) => rowAt(offsets.value, position),
		indexOf: (key: RowKey) => indexes.get(key),
		elementOf: (key: RowKey) => elements.get(key),
		keyOfElement: (element: Element) => keys.get(element),
	};
}

/**
 * Inset of the block of rendered rows, with position: sticky, on both sides.
 *
 * It lets the block scroll until its end reaches the end of the viewport and
 * holds it there. A scroll painted before the window is updated then shows
 * the nearest rendered rows, never the empty space beyond them.
 */
export const stickyInset = (viewHeight: number, blockHeight: number) =>
	Math.min(0, viewHeight - blockHeight);
