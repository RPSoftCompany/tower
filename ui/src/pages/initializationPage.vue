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
	<auth-panel v-if="!checked" title="Connecting to Tower..." />
	<auth-panel
		v-else-if="!navigationSt.available"
		description="The server is starting or is not available. This page will open Tower as soon as it is ready."
		title="Cannot connect to Tower"
	/>
	<auth-panel
		v-else-if="!canInitialize"
		description="Set the SECRET environment variable of the server to the 32-character encryption key and restart Tower. If it is already set, it is different than the key of the database."
		title="Tower is not configured"
	>
		<q-btn
			class="tower-btn-secondary tower-btn-large tw:w-full"
			flat
			label="Try again"
			@click="check"
		/>
	</auth-panel>
	<auth-panel
		v-else
		description="Tower uses this 32-character key to encrypt secrets."
		title="Set the encryption key"
	>
		<q-form autofocus class="tw:flex tw:flex-col" greedy @submit="initialize">
			<q-input
				aria-required="true"
				v-model="token"
				bottom-slots
				class="tower-mono-input"
				label="Encryption key"
				lazy-rules
			>
				<template #counter>
					<div :class="{ 'tw:text-negative': token.length !== 32 }">
						{{ token.length }}/32
					</div>
				</template>
			</q-input>
			<q-btn
				:disable="token?.length !== 32"
				:loading="loading"
				class="tw:bg-action tw:mt-2 tower-btn-large"
				flat
				label="Set encryption key"
				type="submit"
			/>
		</q-form>
	</auth-panel>
</template>

<script lang="ts" setup>
import AuthPanel from 'components/basic/authPanel.vue';
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useQuasar } from 'quasar';
import { useRouter } from 'vue-router';
import { towerAxios } from 'boot/axios';
import { navigationStore } from 'stores/navigation';
import { AxiosError } from 'axios';

//====================================================
// Const
//====================================================
const $q = useQuasar();
const router = useRouter();
const navigationSt = navigationStore();

//====================================================
// Data
//====================================================
const token = ref('');
const loading = ref(false);
const checked = ref(false);
const canInitialize = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
let active = true;

//====================================================
// Lifecycle
//====================================================
onMounted(() => check());

onBeforeUnmount(() => {
	active = false;
	clearTimeout(timer);
});

//====================================================
// Methods
//====================================================
/**
 * Opens Tower if it is already initialized. Repeated until the server is available.
 */
const check = async () => {
	await navigationSt.getInitialization(towerAxios);

	if (navigationSt.available && !navigationSt.initialized) {
		try {
			const response = await towerAxios.get(
				'configurations/initializationAllowed',
			);
			canInitialize.value = response.data === true;
		} catch (e) {
			canInitialize.value = false;
		}
	}

	if (!active) {
		return;
	}

	checked.value = true;

	if (navigationSt.initialized) {
		const redirect = router.currentRoute.value.query.redirect;
		await router.replace(typeof redirect === 'string' ? redirect : '/');
	} else if (!navigationSt.available) {
		timer = setTimeout(check, 3000);
	}
};

/**
 * Asynchronously initializes the tower configuration based on the provided secret token.
 *
 * This function verifies the correctness of the `token` by ensuring it is 32 characters long
 * before proceeding with the initialization process. It makes a POST request to
 * initialize the tower configuration using the provided secret token. If the initialization
 * is successful, the application navigates to the login page and updates the state to mark
 * the initialization as complete. If the tower is already initialized, it handles the scenario
 * and navigates to the login page. In case of errors, a notification is displayed to the user.
 *
 * The initialization process involves:
 * - Validating the `token`.
 * - Attempting to initialize tower configurations via an API call.
 * - Handling specific error responses from the server.
 * - Navigation control based on initialization status.
 *
 * @async
 * @function
 * @throws Will notify the user of an error message if initialization fails or an unexpected error occurs.
 * @note This function relies on several external modules and functions, including `towerAxios`, `router`,
 * `navigationSt` state management, and the Quasar Framework notification service `$q.notify`.
 */
const initialize = async () => {
	if (token.value?.length === 32) {
		try {
			loading.value = true;

			await towerAxios.post(`/configurations/initialize?secret=${token.value}`);

			navigationSt.setInitialized(true);
			await router.push('/login');
		} catch (e) {
			const message = (e as AxiosError<{ message: string }>).response?.data
				?.message;

			if (message === 'Tower has already been initialized') {
				navigationSt.setInitialized(true);
				await router.push('/login');
			} else {
				$q.notify({
					color: 'negative',
					position: 'top',
					icon: 'sym_o_error',
					message:
						(e as AxiosError<{ message: string }>).response?.data?.message ??
						'Unknown error',
				});
			}
		}

		loading.value = false;
	}
};
</script>
