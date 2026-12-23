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
	<auth-panel description="Sign in to your Tower account." title="Sign in">
		<!-- What happened: kept until the next attempt, read when it appears -->
		<auth-message v-if="message" v-bind="message" />

		<form
			class="tower-auth__form"
			method="post"
			novalidate
			@submit.prevent="signIn"
		>
			<q-input
				ref="usernameField"
				v-model="username"
				:error="!!usernameError"
				:error-message="usernameError"
				aria-required="true"
				autocapitalize="off"
				autocomplete="username"
				autocorrect="off"
				autofocus
				label="Username"
				name="username"
				outlined
				spellcheck="false"
			/>
			<password-field
				ref="passwordField"
				v-model="password"
				:error="!!passwordError"
				:error-message="passwordError"
				aria-required="true"
				autocomplete="current-password"
				label="Password"
				name="password"
			/>
			<q-btn
				:aria-disabled="signingIn"
				class="tw:bg-action tower-btn-large tower-auth__submit"
				flat
				no-caps
				type="submit"
			>
				<q-spinner v-if="signingIn" aria-hidden="true" class="tw:mr-2" />
				{{ signingIn ? 'Signing in…' : 'Sign in' }}
			</q-btn>
			<span aria-live="polite" class="tw:sr-only">{{
				signingIn ? 'Signing in…' : ''
			}}</span>
		</form>

		<template v-if="providers.length > 0">
			<div aria-hidden="true" class="tower-auth__divider">or</div>
			<div class="tower-auth__providers">
				<q-btn
					v-for="provider of providers"
					:key="provider.id"
					:icon="providerTypes[provider.type].icon"
					:label="`Sign in with ${provider.name}`"
					class="tower-btn-secondary tower-btn-large"
					flat
					no-caps
					@click="redirectToSSO(provider)"
				/>
			</div>
		</template>
	</auth-panel>
</template>

<script lang="ts" setup>
import { nextTick, onMounted, ref, watch } from 'vue';
import { QInput } from 'quasar';
import { providerTypes, type Method } from 'components/settings/providers';
import { AxiosError } from 'axios';
import { useRoute, useRouter } from 'vue-router';
import { towerAxios } from 'boot/axios';
import { userStore } from 'stores/user';
import { internalPath, navigationStore } from 'stores/navigation';
import AuthPanel from 'components/basic/authPanel.vue';
import AuthMessage from 'components/basic/authMessage.vue';
import PasswordField from 'components/basic/passwordField.vue';
import {
	AuthMessage as Message,
	connectionFailureOf,
} from 'components/basic/authMessage';

/**
 * Sign in (DESIGN.md, Pre-login pages). The password stays in the field
 * only: it is sent in the body of the request and cleared after a failure.
 */

const MESSAGES: Record<string, Message> = {
	invalid: {
		tone: 'error',
		title: 'Sign-in failed',
		text: 'Invalid username or password.',
	},
	limited: {
		tone: 'error',
		title: 'Too many sign-in attempts',
		text: 'Please try again later.',
	},
	passwordChanged: {
		tone: 'success',
		title: 'Your password was changed',
		text: 'Sign in with your new password.',
	},
	expired: {
		tone: 'info',
		title: 'Your session has expired',
		text: 'Sign in again to continue using Tower.',
	},
	cancelled: {
		tone: 'info',
		title: 'Sign-in was cancelled',
		text: 'Choose a way to sign in to continue.',
	},
	notAllowed: {
		tone: 'error',
		title: 'Single sign-on failed',
		text: 'This account is not allowed to sign in to Tower.',
	},
	usernameTaken: {
		tone: 'error',
		title: 'Single sign-on failed',
		text: 'This username already belongs to another Tower account. Use the sign-in method you used before, or ask an administrator.',
	},
	failed: {
		tone: 'error',
		title: 'Single sign-on failed',
		text: 'Please try again, or contact your administrator.',
	},
};

const router = useRouter();
const route = useRoute();
const userSt = userStore();
const navigationSt = navigationStore();

const username = ref('');
const password = ref('');
const usernameError = ref('');
const passwordError = ref('');
const signingIn = ref(false);
const message = ref<Message | null>(null);
const providers = ref<Method[]>([]);
const usernameField = ref<QInput | null>(null);
const passwordField = ref<InstanceType<typeof PasswordField> | null>(null);

watch(username, () => (usernameError.value = ''));
watch(password, () => (passwordError.value = ''));

/**
 * Why the page was opened (?reason=expired, ?ssoError=...), shown once:
 * the parameters are taken out of the address
 */
const readReason = async () => {
	const reason = route.query.reason;
	const ssoError = route.query.ssoError;
	if (typeof ssoError === 'string') {
		message.value = MESSAGES[ssoError] ?? MESSAGES.failed ?? null;
	} else if (reason === 'expired') {
		message.value = MESSAGES.expired ?? null;
	} else if (reason === 'passwordChanged') {
		message.value = MESSAGES.passwordChanged ?? null;
	}
	if (reason !== undefined || ssoError !== undefined) {
		await router.replace({ name: 'Login' });
	}
};

const loadProviders = async () => {
	try {
		const response = await towerAxios.get('/sso/methods');
		providers.value = (response.data as Method[]).filter(
			(method) =>
				Object.hasOwn(providerTypes, method.type) &&
				/^\/sso\/(?:[a-z0-9-]+\/)?login$/.test(method.loginPath),
		);
	} catch {
		// Signing in with a password still works
		providers.value = [];
	}
};

onMounted(async () => {
	userSt.$reset();
	await Promise.all([readReason(), loadProviders()]);
});

const failureOf = (error: unknown): Message => {
	const connection = connectionFailureOf(error);
	if (connection) {
		return connection;
	}
	if ((error as AxiosError).response?.status === 429) {
		return MESSAGES.limited as Message;
	}
	// 401, and 400 for what cannot be a password: never more than that
	return MESSAGES.invalid as Message;
};

// Back where the user was going, when it is a page of Tower
const proceed = async () => {
	navigationSt.allowNavigation();
	const destination = internalPath(navigationSt.getDestination);
	navigationSt.setDestination('');
	await router.push(destination ?? { name: 'Configuration' });
};

const signIn = async () => {
	if (signingIn.value) {
		return;
	}
	usernameError.value = username.value === '' ? 'Enter your username' : '';
	passwordError.value = password.value === '' ? 'Enter your password' : '';
	if (usernameError.value) {
		usernameField.value?.focus();
		return;
	}
	if (passwordError.value) {
		passwordField.value?.focus();
		return;
	}

	signingIn.value = true;
	message.value = null;
	try {
		// Sent as typed: neither name nor password is trimmed
		const response = await towerAxios.post('/members/login?include=user', {
			username: username.value,
			password: password.value,
		});
		const user = response.data.user;
		const name = user.display ? user.display : user.username;

		if (user.newUser) {
			userSt.setUserDetails(user.username, name, [], user.type === 'ldap');
			navigationSt.allowNavigation();
			await router.push({ name: 'ChangePassword' });
			return;
		}

		const roles = await towerAxios.get('/members/getUserRoles');
		userSt.setUserDetails(
			user.username,
			name,
			roles.data,
			user.type === 'ldap',
		);
		await proceed();
	} catch (error) {
		// Compared before it is stored: the ref holds a reactive copy
		const failure = failureOf(error);
		message.value = failure;
		if (failure === MESSAGES.invalid || failure === MESSAGES.limited) {
			password.value = '';
			passwordField.value?.hide();
			await nextTick();
			passwordField.value?.focus();
		}
	} finally {
		signingIn.value = false;
	}
};

/**
 * Signing in with a provider leaves Tower for it
 */
const redirectToSSO = ({ loginPath: path }: Method) => {
	location.href =
		process.env.NODE_ENV === 'development'
			? `http://localhost:3000${path}`
			: path;
};
</script>

<style scoped>
.tower-auth__providers :deep(.q-btn__content) {
	overflow-wrap: anywhere;
	flex-wrap: nowrap;
}
</style>
