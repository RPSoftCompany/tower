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
	<q-page class="row items-center justify-center">
		<div
			class="tw-grid tw-grid-cols-2 tw-gap-1 tw-justify-items-center animate__animated animate__bounce"
		>
			<q-img
				alt="Tower configuration server logo"
				class="tw-h-80 tw-w-80 tw-mr-20 tw-min-w-[10rem]"
				spinner-color="secondary"
				src="img/tower.png"
			/>
			<q-form
				autofocus
				class="tw-w-full tw-grid tw-grid-cols-1 tw-gap-1 tw-justify-items-center tw-items-center"
				greedy
				@submit="loginMethod"
			>
				<div class="tw-w-full tw-grid tw-justify-items-center">
					<q-input
						v-model="login"
						:rules="[
							(val) => (val && val.length > 0) || 'Please type your username',
						]"
						class="tw-w-full tw-min-w-[10rem] tw-max-w-[25rem]"
						color="secondary"
						label="Username"
						autocomplete="towerUsername"
						lazy-rules
					/>
					<q-input
						v-model="password"
						:rules="[
							(val) => (val && val.length > 0) || 'Please type your password',
						]"
						class="tw-w-full tw-min-w-[10rem] tw-max-w-[25rem]"
						color="secondary"
						label="Password"
						lazy-rules
						type="password"
						autocomplete="towerPassword"
					/>
					<q-btn
						:disable="!login || !password"
						:loading="loading"
						class="tw-mt-5 tw-bg-secondary"
						flat
						text-color="primary"
						type="submit"
					>
						<q-icon class="tw-mr-3" color="dark" name="sym_o_login"></q-icon>
						<div>Login</div>
					</q-btn>
				</div>
				<template v-if="providers.length > 0">
					<q-separator class="tw-bg-secondary tw-w-full"></q-separator>
					<q-btn
						v-for="provider of providers"
						:key="provider"
						:icon="providerDetails[provider].icon"
						:label="providerDetails[provider].label"
						class="tw-w-full tw-max-w-[15rem] tw-mt-2"
						outline
						@click="redirectToSSO(provider)"
					/>
				</template>
			</q-form>
		</div>
	</q-page>
</template>

<script lang="ts" setup>
import { onMounted, Ref, ref, watch } from 'vue';
import { towerAxios, towerAxios as axios } from 'boot/axios';
import { useQuasar } from 'quasar';
import {
	ionLogoGithub,
	ionLogoGoogle,
	ionWarning,
} from '@quasar/extras/ionicons-v6';
import { userStore } from 'stores/user';
import { useRouter } from 'vue-router';
import { AxiosError } from 'axios';
import { navigationStore } from 'stores/navigation';

const $q = useQuasar();
const router = useRouter();

//====================================================
// Const
//====================================================
const providerDetails: Record<
	string,
	{ label: string; path: string; icon?: string }
> = {
	sso: { label: 'SSO Login', path: '/sso/login' },
	google: {
		label: 'Login with Google',
		path: '/sso/google/login',
		icon: ionLogoGoogle,
	},
	github: {
		label: 'Login with GitHub',
		path: '/sso/github/login',
		icon: ionLogoGithub,
	},
};

const ssoErrors: Record<string, string> = {
	cancelled: 'Login was cancelled',
	notAllowed: 'This account is not allowed to log in to Tower',
	failed: 'Login failed, please try again or contact your administrator',
};

//====================================================
// Data
//====================================================
const login: Ref<null | string> = ref(null);
const password: Ref<null | string> = ref(null);
const loading = ref(false);
const userSt = userStore();
const navigationSt = navigationStore();
const providers: Ref<string[]> = ref([]);

//====================================================
// Mounted
//====================================================
onMounted(async () => {
	await mounted();
	await showSsoError();
});

//====================================================
// Methods
//====================================================

/**
 * Initializes the login page by resetting user state
 * and checking which SSO providers are available. This method is called when the component is mounted
 * and when the route changes.
 */
const mounted = async () => {
	if (userSt) {
		userSt.$reset();
	}

	try {
		const response = await towerAxios.get('/sso/providers');
		if (response.status === 200) {
			providers.value = response.data.filter(
				(name: string) => providerDetails[name],
			);
		}
	} catch (e) {
		// IGNORE
	}
};

/**
 * Displays why the login with an external provider did not succeed.
 */
const showSsoError = async () => {
	const error = router.currentRoute.value.query.ssoError;

	if (error) {
		$q.notify({
			color: 'negative',
			position: 'top',
			textColor: 'secondary',
			icon: ionWarning,
			message: ssoErrors[error as string] ?? ssoErrors.failed,
		});
		await router.replace('/login');
	}
};

/**
 * Handles user authentication by sending login credentials to the server.
 * If successful, it sets user details and roles in the store.
 * For new users, redirects to the password change page.
 * For existing users, redirects to either stored destination or configuration page.
 * Displays error notification for invalid credentials or blocked users.
 */
const loginMethod = async () => {
	try {
		loading.value = true;
		const response = await axios.post('/members/login?include=user', {
			username: login.value,
			password: password.value,
		});

		if (response.status === 200 && response.data) {
			if (response.data.user.newUser) {
				userSt.setUserDetails(
					response.data.user.display
						? response.data.user.display
						: response.data.user.username,
					[],
					response.data.user.type === 'ldap',
				);
				navigationSt.allowNavigation();
				await router.push({ name: 'ChangePassword' });
				return;
			}
		}

		if (response.status === 200 && response.data) {
			const responseUserRoles = await axios.get('/members/getUserRoles');
			if (responseUserRoles.status === 200 && responseUserRoles.data) {
				userSt.setUserDetails(
					response.data.user.display
						? response.data.user.display
						: response.data.user.username,
					responseUserRoles.data,
					response.data.user.type === 'ldap',
				);
			}
		}
	} catch (e) {
		let message = 'Invalid username or password';

		if (e instanceof AxiosError) {
			if (e.response && e.response.status) {
				message = e.response.data.message;
			}
		}
		$q.notify({
			color: 'negative',
			position: 'top',
			textColor: 'secondary',
			icon: ionWarning,
			message: message,
		});

		loading.value = false;

		return;
	}

	navigationSt.allowNavigation();
	if (!navigationSt.getDestination) {
		await router.push({ name: 'Configuration' });
	} else {
		await router.push(navigationSt.getDestination);
	}

	loading.value = false;
};

/**
 * Redirects user to SSO login page.
 * Uses different URLs based on development or production environment.
 */
const redirectToSSO = (provider: string) => {
	const path = providerDetails[provider].path;

	if (process.env.NODE_ENV === 'development') {
		location.href = `http://localhost:3000${path}`;
	} else {
		location.href = path;
	}
};

/**
 * Watches for route changes and reinitializes the login page
 * by calling the mounted method when the route changes
 */
watch(
	() => router.currentRoute,
	async () => {
		await mounted();
	},
	{
		immediate: true,
	},
);
</script>
