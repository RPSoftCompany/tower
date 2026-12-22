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

import { defineStore } from 'pinia';
import type { TowerAxios } from 'boot/classes/TowerAxios';

export const userStore = defineStore('tower_user', {
	state: () => ({
		loggedIn: false,
		name: '',
		username: '',
		nonLocalUser: false,
		roles: [] as Array<string>,
	}),
	getters: {
		getUsername: (state) => state.name,
		isLoggedIn: (state) => state.loggedIn,
		getRoles: (state) => state.roles,
		hasAdminRights: (state) => {
			return state.roles.includes('admin');
		},
		isNonLocalUser: (state) => {
			return state.nonLocalUser;
		},
	},
	actions: {
		setUserDetails(
			username: string,
			name: string,
			roles: string[],
			nonLocalUser: boolean,
		) {
			this.loggedIn = true;
			this.name = name;
			this.username = username;
			this.roles = roles;
			this.nonLocalUser = nonLocalUser;
		},
		logout() {
			this.$reset();
		},
		/**
		 * Reads details of the user from the server. The session is kept in a cookie
		 * which scripts cannot read.
		 *
		 * @return HTTP status of the response.
		 */
		async restore(towerAxios: TowerAxios) {
			const response = await towerAxios.axios.get('/members/getUserData', {
				// Do not redirect to the login page
				validateStatus: () => true,
			});

			if (response.status === 200) {
				this.setUserDetails(
					response.data.username,
					response.data.display
						? response.data.display
						: response.data.username,
					response.data.roles,
					response.data.type !== 'local',
				);
			}

			return response.status;
		},
	},
});
