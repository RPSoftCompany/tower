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
	<auth-panel title="Log in">
		<q-form autofocus class="tw:flex tw:flex-col" greedy @submit="loginMethod">
			<q-input
				aria-required="true"
				v-model="login"
				:rules="[
					(val) => (val && val.length > 0) || 'Please type your username',
				]"
				autocomplete="username"
				label="Username"
				lazy-rules
			/>
			<q-input
				aria-required="true"
				v-model="password"
				:rules="[
					(val) => (val && val.length > 0) || 'Please type your password',
				]"
				autocomplete="current-password"
				label="Password"
				lazy-rules
				type="password"
			/>
			<q-btn
				:disable="!login || !password"
				:loading="loading"
				class="tw:bg-action tw:mt-2 tower-btn-large"
				flat
				label="Login"
				type="submit"
			/>
			<template v-if="providers.length > 0">
				<div
					class="tw:flex tw:items-center tw:gap-3 tw:my-5 tw:text-xs tw:text-muted"
				>
					<q-separator class="tw:flex-1" />
					or
					<q-separator class="tw:flex-1" />
				</div>
				<q-btn
					v-for="provider of providers"
					:key="provider"
					:icon="providerDetails[provider].icon"
					:label="providerDetails[provider].label"
					class="tower-btn-secondary tower-btn-large tw:mb-2"
					flat
					@click="redirectToSSO(provider)"
				/>
			</template>
		</q-form>
	</auth-panel>
</template>

<script lang="ts" setup>
import { onMounted, Ref, ref, watch } from 'vue';
import { towerAxios, towerAxios as axios } from 'boot/axios';
import { useQuasar } from 'quasar';
import { ionLogoGithub, ionLogoGoogle } from '@quasar/extras/ionicons-v6';
import { userStore } from 'stores/user';
import { useRouter } from 'vue-router';
import { AxiosError } from 'axios';
import { navigationStore } from 'stores/navigation';
import AuthPanel from 'components/basic/authPanel.vue';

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
			icon: 'sym_o_warning',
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
			icon: 'sym_o_warning',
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
