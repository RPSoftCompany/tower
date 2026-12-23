import { defineStore } from 'pinia';
import { TowerAxios } from 'boot/classes/TowerAxios';
import { RouteLocationNormalized } from 'vue-router';

/**
 * A page of Tower to return to after signing in: a path of this site, never
 * another site (//host, /\\host), nor the sign-in page itself
 */
export const internalPath = (path: unknown): string | null =>
	typeof path === 'string' &&
	/^\/(?![/\\])/.test(path) &&
	!/[\u0000-\u001f\u007f]/.test(path) &&
	!/^\/(login|ssoLogin)(?![\w-])/i.test(path)
		? path
		: null;

export const navigationStore = defineStore('tower_navigation', {
	state: () => ({
		canNavigate: true,
		destination: '',
		showDialog: false,
		initialized: false,
		// Is it possible to connect to the backend
		available: true,
		// What happens once the unsaved changes are saved or discarded
		pending: null as PendingNavigation | null,
		// The editor with the unsaved changes, when it can save them
		editor: null as UnsavedEditor | null,
		// A page that handles some changes of its own address itself, such as
		// the entity of a list and detail page (?item=)
		local: null as LocalNavigation | null,
	}),
	getters: {
		getCanNavigate: (state) => state.canNavigate,
		getShowDialog: (state) => state.showDialog,
		getDestination: (state) => state.destination,
	},
	actions: {
		preventNavigation() {
			this.canNavigate = false;
		},
		allowNavigation() {
			this.canNavigate = true;
		},
		setDestination(destination: string) {
			this.destination = destination;
		},
		showNavigationDialog() {
			this.showDialog = true;
		},
		closeNavigationDialog() {
			this.showDialog = false;
		},
		/**
		 * Runs a change of what is shown, after asking about unsaved changes
		 * when there are any. Only a confirmed change asks.
		 */
		guard(next: string, run: () => unknown) {
			if (this.canNavigate) {
				run();
				return;
			}
			this.pending = { next, run };
			this.showDialog = true;
		},
		// A route change stopped by unsaved changes
		guardRoute(path: string) {
			this.destination = path;
			this.pending = { next: 'another page', route: path };
			this.showDialog = true;
		},
		registerEditor(editor: UnsavedEditor) {
			this.editor = editor;
		},
		unregisterEditor(editor: UnsavedEditor) {
			if (this.editor === editor) {
				this.editor = null;
			}
		},
		async getInitialization(axios: TowerAxios) {
			try {
				const response = await axios.get('configurations/initialized', {
					timeout: 5000,
				});
				this.initialized = response.data === true;
				this.available = true;
			} catch (e) {
				this.available = false;
			}
		},
	},
});

export interface PendingNavigation {
	// Named in the dialog
	next: string;
	run?: () => unknown;
	route?: string;
}

/**
 * Decides a change of address within the page while there are unsaved
 * changes: true lets it happen, false stops it (the page asks itself), and
 * undefined leaves it to the question of Tower
 */
export type LocalNavigation = (
	to: RouteLocationNormalized,
	from: RouteLocationNormalized,
) => boolean | undefined;

export interface UnsavedEditor {
	// What has the unsaved changes, named in the dialog
	label: () => string;
	canSave: () => boolean;
	// true when saved; nothing else happens otherwise
	save: () => Promise<boolean>;
}
