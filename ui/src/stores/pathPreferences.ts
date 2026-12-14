import { defineStore } from 'pinia';
import { TowerAxios } from 'boot/classes/TowerAxios';

const MAX_RECENT = 20;

export interface SavedPath {
	kind: 'configuration' | 'constants';
	path: Array<{ base: string; value: string }>;
}

export type PathValues = SavedPath['path'];

export const samePath = (a: PathValues, b: PathValues) =>
	a.length === b.length &&
	a.every((el, i) => el.base === b[i]?.base && el.value === b[i]?.value);

/**
 * The user's pinned and recent paths, kept by the backend and checked there
 * when read: only paths the user can open now are listed.
 */
export const pathPreferencesStore = defineStore('tower_path_preferences', {
	state: () => ({
		pinned: [] as SavedPath[],
		recent: [] as SavedPath[],
		loaded: false,
		error: false,
	}),
	getters: {
		isPinned: (state) => (path: PathValues) =>
			state.pinned.some((el) => samePath(el.path, path)),
	},
	actions: {
		async load(axios: TowerAxios) {
			try {
				const response = await axios.get('/pathPreferences');
				this.pinned = response.data.pinned;
				this.recent = response.data.recent;
				this.loaded = true;
				this.error = false;
			} catch {
				this.error = true;
			}
		},
		async pin(axios: TowerAxios, path: PathValues) {
			await axios.post('/pathPreferences/pinned', { path });
			await this.load(axios);
		},
		async unpin(axios: TowerAxios, path: PathValues) {
			await axios.delete('/pathPreferences/pinned', {
				params: { path: JSON.stringify(path) },
			});
			this.pinned = this.pinned.filter((el) => !samePath(el.path, path));
		},
		// A path was opened; not worth an error if it could not be recorded
		async visit(axios: TowerAxios, saved: SavedPath) {
			try {
				await axios.post('/pathPreferences/recent', { path: saved.path });
				this.recent = [
					saved,
					...this.recent.filter((el) => !samePath(el.path, saved.path)),
				].slice(0, MAX_RECENT);
			} catch {
				// Only a convenience
			}
		},
		reset() {
			this.pinned = [];
			this.recent = [];
			this.loaded = false;
			this.error = false;
		},
	},
});
