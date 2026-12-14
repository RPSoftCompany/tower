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

import { AxiosError, AxiosInstance, AxiosRequestConfig } from 'axios';
import { Router } from 'vue-router';
import { QVueGlobals } from 'quasar';
import { markPasswordSources } from 'components/configuration/passwords';
import { userStore } from 'stores/user';
import { navigationStore } from 'stores/navigation';

export class TowerAxios {
	axios: AxiosInstance;
	$q: QVueGlobals;

	router: Router;

	// Going to the sign-in page after a refused request
	redirecting = false;

	constructor(axiosInstance: AxiosInstance, router: Router, q: QVueGlobals) {
		this.axios = axiosInstance;
		// The session cookie is accepted only with this header
		this.axios.defaults.headers.common['X-Requested-With'] = 'Tower';
		// The development server uses a different port
		this.axios.defaults.withCredentials = true;
		this.router = router;
		this.$q = q;

		this.addInterceptors();
	}

	addInterceptors() {
		//onError
		// Passwords of responses name where they are saved
		this.axios.interceptors.response.use(markPasswordSources, async (error) => {
			await this.onError(error);
		});
	}

	async onError(error: AxiosError) {
		const current = this.router.currentRoute.value;
		// Requests refused together go to the sign-in page once
		if (
			error.response?.status === 401 &&
			current.name !== 'Login' &&
			!this.redirecting
		) {
			this.redirecting = true;
			try {
				if (userStore().isLoggedIn) {
					// The session ended: said on the sign-in page (which signs the
					// user out), and it returns here
					navigationStore().setDestination(current.fullPath);
					await this.router.push({
						name: 'Login',
						query: { reason: 'expired' },
					});
				} else {
					await this.router.push('/login');
				}
			} finally {
				this.redirecting = false;
			}
		}

		return Promise.reject(error);
	}

	async get(url: string, config?: AxiosRequestConfig) {
		return await this.axios.get(url, config);
	}

	async post(url: string, data?: unknown, config?: AxiosRequestConfig) {
		return this.axios.post(url, data, config);
	}

	async put(url: string, data?: unknown, config?: AxiosRequestConfig) {
		return this.axios.put(url, data, config);
	}

	async patch(url: string, data?: unknown, config?: AxiosRequestConfig) {
		return await this.axios.patch(url, data, config);
	}

	async delete(url: string, config?: AxiosRequestConfig) {
		return await this.axios.delete(url, config);
	}
}
