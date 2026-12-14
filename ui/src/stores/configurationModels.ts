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
import { TowerAxios } from 'boot/classes/TowerAxios';
import { ConfigurationModel } from 'components/configurationModel/configurationModel';
import { ModelsByBase } from 'components/navigator/configurationPath';

/**
 * The models of every base the user can see, for configuration paths.
 * Loaded again each time a page with a path opens, since they change in
 * settings.
 */
export const configurationModelsStore = defineStore(
	'tower_configuration_models',
	{
		state: () => ({
			byBase: {} as ModelsByBase,
			loaded: false,
			loading: false,
			error: false,
		}),
		actions: {
			reset() {
				this.$reset();
			},
			async load(axios: TowerAxios) {
				this.loading = true;
				this.error = false;
				try {
					const filter = { order: 'name ASC' };
					const response = await axios.get(
						`configurationModels?filter=${JSON.stringify(filter, null, '')}`,
					);
					const byBase: ModelsByBase = {};
					for (const model of response.data as Array<ConfigurationModel>) {
						(byBase[model.base] ??= []).push(model);
					}
					this.byBase = byBase;
					this.loaded = true;
				} catch {
					this.error = true;
				}
				this.loading = false;
			},
		},
	},
);
