/*
 * Copyright RPSoft 2019,2023. All Rights Reserved.
 * This file is part of RPSoft Tower.
 *
 * Tower is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 3 of the License, or
 * (at your option) any later version.
 *
 * Tower is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
 */

import { defineRouter } from '#q-app';
import {
	createMemoryHistory,
	createRouter,
	createWebHashHistory,
	createWebHistory,
} from 'vue-router';

import { userStore } from 'stores/user';

import routes from './routes';
import { basesStore } from 'stores/bases';
import { towerAxios } from 'boot/axios';
import { navigationStore } from 'stores/navigation';
import { AxiosError } from 'axios';
import { itemChangeOnly } from './item';

/*
 * If not building with SSR mode, you can
 * directly export the Router instantiation;
 *
 * The function below can be async too; either use
 * async/await or return a Promise which resolves
 * with the Router instance.
 */

export default defineRouter(function (/* { store, ssrContext } */) {
	const createHistory = import.meta.env.QUASAR_SERVER
		? createMemoryHistory
		: import.meta.env.QUASAR_VUE_ROUTER_MODE === 'history'
			? createWebHistory
			: createWebHashHistory;

	const Router = createRouter({
		// The entity of a list and detail page (?item=) changes within the
		// page, which keeps its own scroll positions
		scrollBehavior: (to, from) =>
			itemChangeOnly(to, from) ? false : { left: 0, top: 0 },
		routes,

		// Leave this as is and make changes in quasar.conf.js instead!
		// quasar.conf.js -> build -> vueRouterMode
		// quasar.conf.js -> build -> publicPath
		history: createHistory(import.meta.env.QUASAR_VUE_ROUTER_BASE),
	});

	Router.beforeEach(async (to, from) => {
		const navigationSt = navigationStore();

		if (to.name === 'Initialization') {
			return true;
		}

		if (to.fullPath === '/sso/login') {
			return true;
		}

		if (navigationSt && !navigationSt.initialized) {
			await navigationSt.getInitialization(towerAxios);
			if (!navigationSt.initialized) {
				return { name: 'Initialization', query: { redirect: to.fullPath } };
			}
		}

		if (navigationSt && !navigationSt.getCanNavigate) {
			const local = navigationSt.local?.(to, from);
			if (local !== undefined) {
				return local;
			}
			navigationSt.guardRoute(to.fullPath);
			return false;
		}

		if (to.name === 'Login' || to.name === 'SsoLogin') {
			return true;
		}

		const store = userStore();
		if (to.meta.requiresAuth && !store.isLoggedIn) {
			try {
				await store.restore(towerAxios);
			} catch (e) {
				// No connection
			}
		}

		if (to.meta.requiresAuth && !store.isLoggedIn) {
			// With its query, such as ?variable=
			navigationSt.setDestination(to.fullPath);
			return { name: 'Login' };
		}

		if (to.meta.adminPrivileges && !store.hasAdminRights) {
			navigationSt.setDestination('');
			return { name: 'Login' };
		}

		if (to.name === 'ChangePassword' && store.isNonLocalUser) {
			return { name: 'Login' };
		}

		if (to.name === 'ChangePassword') {
			return true;
		}

		if (to.name === 'InsufficientPermissions') {
			return true;
		}

		const bases = basesStore();
		if (bases.getBases.length === 0) {
			try {
				await bases.requestBases(towerAxios);
			} catch (e) {
				if ((e as AxiosError)?.response?.status === 401) {
					return { name: 'Login' };
				}
				return { name: 'InsufficientPermissions' };
			}

			if (bases.getBases.length === 0 && to.name !== 'BaseModels') {
				return { name: 'BaseModels' };
			}
		}

		if (!to.path || to.path === '/') {
			return { name: 'Configuration' };
		}

		return true;
	});

	return Router;
});
