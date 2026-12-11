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
	<q-page class="row items-center justify-evenly">
		<div
			class="tw-grid tw-grid-cols-1 tw-gap-1 tw-w-1/5 tw-justify-items-center animate__animated animate__bounce"
		>
			<q-img
				alt="Tower configuration server logo"
				class="tw-h-40 tw-w-40 tw-mb-10 tw-min-w-[10rem]"
				spinner-color="secondary"
				src="img/tower.png"
			/>
			<div v-if="!checked" class="tw-text-center">Connecting to Tower...</div>
			<div
				v-else-if="!navigationSt.available"
				class="tw-text-center tw-w-[25rem]"
			>
				<div class="tw-text-xl">Cannot connect to Tower</div>
				<div class="tw-text-gray-500 tw-mt-3">
					The server is starting or is not available. This page will open Tower
					as soon as it is ready.
				</div>
			</div>
			<div v-else-if="!canInitialize" class="tw-text-center tw-w-[25rem]">
				<div class="tw-text-xl">Tower is not configured</div>
				<div class="tw-text-gray-500 tw-mt-3">
					Set the SECRET environment variable of the server to the 32-character
					encryption key and restart Tower. If it is already set, it is
					different than the key of the database.
				</div>
				<q-btn
					class="tw-mt-5 tw-bg-secondary"
					flat
					label="Try again"
					text-color="primary"
					@click="check"
				/>
			</div>
			<q-form
				v-else
				autofocus
				class="tw-w-full tw-grid tw-grid-cols-1 tw-gap-1 tw-justify-items-center"
				greedy
				@submit="initialize"
			>
				<q-input
					v-model="token"
					class="tw-w-full tw-min-w-[10rem] tw-max-w-[25rem]"
					color="secondary"
					label="Encryption key"
					lazy-rules
					bottom-slots
				>
					<template #counter>
						<div :class="{ 'tw-text-negative': token.length !== 32 }">
							{{ token.length }}/32
						</div>
					</template>
				</q-input>
				<q-btn
					:loading="loading"
					class="tw-mt-5 tw-bg-secondary"
					:disable="token?.length !== 32"
					flat
					text-color="primary"
					type="submit"
				>
					<q-icon class="tw-mr-3" color="dark" name="sym_o_key"></q-icon>
					<div>Set encryption key</div>
				</q-btn>
			</q-form>
		</div>
	</q-page>
</template>

<script lang="ts" setup>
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
					textColor: 'secondary',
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
