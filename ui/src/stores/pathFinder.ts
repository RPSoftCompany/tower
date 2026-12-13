import { defineStore } from 'pinia';

// Whether Find path is open; it is opened from anywhere (Ctrl+K or ⌘K)
export const pathFinderStore = defineStore('tower_path_finder', {
	state: () => ({ open: false }),
	actions: {
		show() {
			this.open = true;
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
