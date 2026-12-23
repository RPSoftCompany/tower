<!--
  - Copyright RPSoft 2019,2023. All Rights Reserved.
  - This file is part of RPSoft Tower.
  -
  - Tower is free software: you can redistribute it and/or modify
  - it under the terms of the GNU General Public License as published by
  - the Free Software Foundation; either version 3 of the License, or
  - (at your option) any later version.
  -
  - Tower is distributed in the hope that it will be useful,
  - but WITHOUT ANY WARRANTY; without even the implied warranty of
  - MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  - GNU General Public License for more details.
  -
  - You should have received a copy of the GNU General Public License
  - along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
  -->

<template>
	<q-item
		:aria-label="`Account ${userSt.name}`"
		aria-haspopup="menu"
		class="tower-nav-item"
		clickable
		role="button"
	>
		<q-menu anchor="top right">
			<q-list>
				<q-item class="tw:max-w-[15rem]">
					<q-item-section class="tw:font-medium fullWordWrap">
						{{ userSt.name }}
					</q-item-section>
				</q-item>
				<q-separator spaced="0.25rem" />
				<q-item clickable @click="changePassword" v-if="!userSt.isNonLocalUser">
					<q-item-section avatar>
						<q-icon name="sym_o_lock_reset" />
					</q-item-section>
					<q-item-section>Change password</q-item-section>
				</q-item>
				<q-item clickable @click="changeTheme">
					<q-item-section avatar>
						<q-icon name="sym_o_contrast" />
					</q-item-section>
					<q-item-section>Change theme</q-item-section>
				</q-item>
				<q-item clickable @click="logout">
					<q-item-section avatar>
						<q-icon name="sym_o_logout" />
					</q-item-section>
					<q-item-section>Sign out</q-item-section>
				</q-item>
			</q-list>
		</q-menu>
		<q-tooltip v-if="collapsed" anchor="center right" self="center left">
			Account {{ userSt.name }}
		</q-tooltip>
		<q-icon name="sym_o_account_circle" size="1.125rem" />
		<div class="tower-nav-label tw:hidden tw:xl:block tw:grow tw:truncate">
			{{ userSt.name }}
		</div>
		<q-icon class="tw:text-secondary" name="sym_o_chevron_right" size="1rem" />
	</q-item>
</template>

<script lang="ts" setup>
import { userStore } from 'stores/user';
import { setAppearance } from 'components/basic/appearance';
import { navigationStore } from 'stores/navigation';
import { useRouter } from 'vue-router';
import { basesStore } from 'stores/bases';
import { configurationModelsStore } from 'stores/configurationModels';
import { pathPreferencesStore } from 'stores/pathPreferences';
import { useQuasar } from 'quasar';
import { computed, inject } from 'vue';
import { NAVIGATION_LABELS } from 'components/drawer/types';
import { AxiosError } from 'axios';
import { towerAxios } from 'boot/axios';

const userSt = userStore();
const navigationSt = navigationStore();
const router = useRouter();
const baseSt = basesStore();
const modelsSt = configurationModelsStore();
const preferencesSt = pathPreferencesStore();
const $q = useQuasar();
const labels = inject(NAVIGATION_LABELS, false);
const collapsed = computed(() => !labels && $q.screen.width < 1280);

//====================================================
// Methods
//====================================================
/**
 * logout
 */
const logout = async () => {
	try {
		await towerAxios.post('/members/logout', undefined, { timeout: 5000 });
	} catch (e) {
		// 401: the session has already ended
		if ((e as AxiosError).response?.status !== 401) {
			$q.notify({
				color: 'negative',
				position: 'top',
				icon: 'sym_o_error',
				message: 'Error logging out',
			});
			return;
		}
	}

	userSt.logout();
	// Signed out on purpose: nothing to return to
	navigationSt.setDestination('');
	baseSt.reset();
	// Another user can see other models
	modelsSt.reset();
	preferencesSt.reset();
	router.push({ name: 'Login' });
};

/**
 * changePassword
 */
const changePassword = () => {
	router.push({ name: 'ChangePassword' });
};

/**
 * changeTheme
 */
const changeTheme = () =>
	setAppearance($q, $q.dark.isActive ? 'light' : 'dark');
</script>

<style scoped></style>
