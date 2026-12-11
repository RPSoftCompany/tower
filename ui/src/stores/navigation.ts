import { defineStore } from 'pinia';
import { TowerAxios } from 'boot/classes/TowerAxios';

export const navigationStore = defineStore('tower_navigation', {
	state: () => ({
		canNavigate: true,
		destination: '',
		showDialog: false,
		initialized: false,
		// Is it possible to connect to the backend
		available: true,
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
		setInitialized(initialized: boolean) {
			this.initialized = initialized;
		},
	},
});
