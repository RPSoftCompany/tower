import { defineStore } from 'pinia';
import { markRaw } from 'vue';

export type FoundValues = Array<{ base: string; value: string }>;

/**
 * A page that takes what Find path finds instead of opening it: Archive and
 * Time archive put a configuration in their selection.
 */
export interface FinderTarget {
	choose: (path: FoundValues) => void;
}

// Whether Find path is open; it is opened from anywhere (Ctrl+K or ⌘K)
export const pathFinderStore = defineStore('tower_path_finder', {
	state: () => ({ open: false, target: null as FinderTarget | null }),
	actions: {
		show() {
			this.open = true;
		},
		setTarget(target: FinderTarget) {
			this.target = markRaw(target);
		},
		clearTarget(target: FinderTarget) {
			if (this.target === target) {
				this.target = null;
			}
		},
	},
});

export const isMac = () =>
	/Mac|iPhone|iPad/.test(globalThis.navigator?.userAgent ?? '');

export const shortcutText = () => (isMac() ? '⌘K' : 'Ctrl+K');
export const shortcutKeys = () => (isMac() ? 'Meta+K' : 'Control+K');

/** Whether a key press opens Find path: not inside a code editor. */
export const isFinderShortcut = (event: KeyboardEvent) =>
	event.key.toLowerCase() === 'k' &&
	(isMac() ? event.metaKey : event.ctrlKey) &&
	!event.altKey &&
	!event.shiftKey &&
	!(event.target instanceof Element && event.target.closest('.ace_editor'));
