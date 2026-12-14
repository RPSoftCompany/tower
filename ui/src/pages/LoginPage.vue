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
		<div
			v-if="message"
			:class="`tower-auth__message--${message.tone}`"
			:role="message.tone === 'error' ? 'alert' : 'status'"
			class="tower-auth__message"
		>
			<q-icon
				:name="message.tone === 'error' ? 'sym_o_error' : 'sym_o_info'"
				aria-hidden="true"
				size="1rem"
			/>
			<div>
				<div class="tower-auth__message-title">{{ message.title }}</div>
				<div>{{ message.text }}</div>
			</div>
		</div>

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
			<q-input
				ref="passwordField"
				v-model="password"
				:error="!!passwordError"
				:error-message="passwordError"
				:type="passwordShown ? 'text' : 'password'"
				aria-required="true"
				autocapitalize="off"
				autocomplete="current-password"
				autocorrect="off"
				label="Password"
				name="password"
				outlined
				spellcheck="false"
			>
				<template #append>
					<!-- Keeps the focus and the caret in the field when clicked -->
					<q-btn
						:aria-label="passwordShown ? 'Hide password' : 'Show password'"
						:icon="passwordShown ? 'sym_o_visibility_off' : 'sym_o_visibility'"
						class="tower-auth__reveal"
						flat
						round
						size="sm"
						@click="passwordShown = !passwordShown"
						@mousedown.prevent
					/>
				</template>
			</q-input>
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
					:key="provider"
					:icon="providerDetails[provider]?.icon"
					:label="providerDetails[provider]?.label"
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
import { ionLogoGithub, ionLogoGoogle } from '@quasar/extras/ionicons-v6';
import { AxiosError } from 'axios';
import { useRoute, useRouter } from 'vue-router';
import { towerAxios } from 'boot/axios';
import { userStore } from 'stores/user';
import { internalPath, navigationStore } from 'stores/navigation';
import AuthPanel from 'components/basic/authPanel.vue';

/**
 * Sign in (DESIGN.md, Pre-login pages). The password stays in the field
 * only: it is sent in the body of the request and cleared after a failure.
 */

const providerDetails: Record<
	string,
	{ label: string; path: string; icon?: string }
> = {
	sso: { label: 'Sign in with SSO', path: '/sso/login', icon: 'sym_o_badge' },
	google: {
		label: 'Sign in with Google',
		path: '/sso/google/login',
		icon: ionLogoGoogle,
	},
	github: {
		label: 'Sign in with GitHub',
		path: '/sso/github/login',
		icon: ionLogoGithub,
	},
};

interface Message {
	tone: 'error' | 'info';
	title: string;
	text: string;
}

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
	network: {
		tone: 'error',
		title: 'Tower cannot be reached',
		text: 'Check your connection and try again.',
	},
	unavailable: {
		tone: 'error',
		title: 'Tower is unavailable',
		text: 'The server is currently unable to process sign-in requests. Please try again later.',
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
const passwordShown = ref(false);
const usernameError = ref('');
const passwordError = ref('');
const signingIn = ref(false);
const message = ref<Message | null>(null);
const providers = ref<Array<string>>([]);
const usernameField = ref<QInput | null>(null);
const passwordField = ref<QInput | null>(null);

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
	}
	if (reason !== undefined || ssoError !== undefined) {
		await router.replace({ name: 'Login' });
	}
};

const loadProviders = async () => {
	try {
		const response = await towerAxios.get('/sso/providers');
		providers.value = (response.data as Array<string>).filter(
			(name) => providerDetails[name],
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
	const status = (error as AxiosError).response?.status;
	if (status === undefined) {
		return MESSAGES.network as Message;
	}
	if (status === 429) {
		return MESSAGES.limited as Message;
	}
	if (status >= 500) {
		return MESSAGES.unavailable as Message;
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
			userSt.setUserDetails(name, [], user.type === 'ldap');
			navigationSt.allowNavigation();
			await router.push({ name: 'ChangePassword' });
			return;
		}

		const roles = await towerAxios.get('/members/getUserRoles');
		userSt.setUserDetails(name, roles.data, user.type === 'ldap');
		await proceed();
	} catch (error) {
		// Compared before it is stored: the ref holds a reactive copy
		const failure = failureOf(error);
		message.value = failure;
		if (failure === MESSAGES.invalid || failure === MESSAGES.limited) {
			password.value = '';
			passwordShown.value = false;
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
const redirectToSSO = (provider: string) => {
	const path = providerDetails[provider]?.path ?? '';
	location.href =
		process.env.NODE_ENV === 'development'
			? `http://localhost:3000${path}`
			: path;
};
</script>
